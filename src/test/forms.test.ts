import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { KIT_FORMS } from "../lib/kit";
import {
  buildSubmission,
  kitSubmissions,
  nightSlot,
  mailtoLink,
  submitForm,
  withName,
} from "../scripts/forms";

const LIST_URL = "https://kit.test/forms/1/subscriptions";

function formData(fields: Record<string, string>) {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
}

describe("kitSubmissions", () => {
  const ada = { first_name: " Ada ", email: "ada@example.com", city: "Leeds" };

  it('sends a sign-up to Kit only if they ticked "keep me posted"', () => {
    expect(kitSubmissions(formData(ada))).toEqual([]);
    expect(
      kitSubmissions(formData({ ...ada, keepPosted: "on" }), {
        source: "Homepage",
      }),
    ).toEqual([
      {
        form: "mailingList",
        fields: {
          email: "ada@example.com",
          first_name: "Ada",
          city: "Leeds",
          signup_source: "Homepage",
        },
      },
    ]);
  });
});

/** Stubs the site's /api/rsvp and Kit; records what was sent where. */
function mockSite(
  rsvp: { status: number; body: unknown } | "unreachable",
  kit: Array<{ status: number; body: unknown }> = [],
) {
  const calls: Array<{ url: string; fields: Record<string, string> }> = [];
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    const body = init?.body;
    calls.push({
      url: String(url),
      fields: body instanceof URLSearchParams ? Object.fromEntries(body) : {},
    });
    if (String(url) === "/api/rsvp") {
      if (rsvp === "unreachable") throw new TypeError("Failed to fetch");
      return new Response(JSON.stringify(rsvp.body), { status: rsvp.status });
    }
    const next = kit.shift() ?? { status: 200, body: { status: "success" } };
    return new Response(JSON.stringify(next.body), { status: next.status });
  });
  vi.stubGlobal("fetch", fetchMock);
  return () => calls;
}

const seated = {
  outcome: "seated",
  heading: "There's a chair for you, Ada.",
  text: "See you on Friday 11 December.",
};

describe("submitForm", () => {
  beforeEach(() => {
    KIT_FORMS.mailingList = LIST_URL;
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    KIT_FORMS.mailingList = "";
  });

  it('asks the site for a place, and tells Kit only about "keep me posted"', async () => {
    let calls = mockSite({ status: 200, body: seated });
    await expect(
      submitForm(formData({ email: "ada@example.com" })),
    ).resolves.toEqual(seated);
    expect(calls().map((c) => c.url)).toEqual(["/api/rsvp"]);

    calls = mockSite({ status: 200, body: seated });
    await submitForm(
      formData({
        first_name: "Ada",
        email: "ada@example.com",
        keepPosted: "on",
      }),
    );
    expect(calls()).toEqual([
      { url: "/api/rsvp", fields: {} },
      {
        url: LIST_URL,
        // Kit's HTML form format, skipping empty fields.
        fields: {
          email_address: "ada@example.com",
          "fields[first_name]": "Ada",
          "fields[signup_source]": "Website",
        },
      },
    ]);
  });

  it("leaves Kit to our own email when the site says it'll ask them", async () => {
    const calls = mockSite({
      status: 200,
      body: { ...seated, updatesByEmail: true },
    });
    await submitForm(
      formData({
        first_name: "Ada",
        email: "ada@example.com",
        keepPosted: "on",
      }),
    );
    expect(calls().map((c) => c.url)).toEqual(["/api/rsvp"]);
  });

  it("keeps the place if Kit fails", async () => {
    mockSite({ status: 200, body: seated }, [{ status: 500, body: {} }]);
    vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(
      submitForm(formData({ email: "ada@example.com", keepPosted: "on" })),
    ).resolves.toEqual(seated);
  });

  it('returns "try again" replies without telling Kit', async () => {
    const retry = { outcome: "check_failed", heading: "", text: "Try again" };
    const calls = mockSite({ status: 400, body: retry });
    await expect(
      submitForm(formData({ email: "ada@example.com", keepPosted: "on" })),
    ).resolves.toEqual(retry);
    expect(calls().map((c) => c.url)).toEqual(["/api/rsvp"]);
  });

  it("fails when the site can't be reached or errors, so the fallback email shows", async () => {
    mockSite("unreachable");
    await expect(
      submitForm(formData({ email: "ada@example.com" })),
    ).rejects.toThrow();
    mockSite({ status: 500, body: { outcome: "error" } });
    await expect(
      submitForm(formData({ email: "ada@example.com" })),
    ).rejects.toThrow(/RSVP failed/);
  });
});

describe("withName", () => {
  it("fills in the first name", () => {
    expect(withName("Thank you for pulling up a chair, {name}.", "Ada")).toBe(
      "Thank you for pulling up a chair, Ada.",
    );
  });

  it("drops the placeholder cleanly when there's no name", () => {
    expect(withName("Thank you for pulling up a chair, {name}.", "")).toBe(
      "Thank you for pulling up a chair.",
    );
  });
});

describe("mailtoLink", () => {
  it("fills in the subject and the visitor's details for the fallback email", () => {
    const link = new URL(
      mailtoLink(
        "inbox@example.com",
        buildSubmission(
          formData({
            first_name: "Ada",
            email: "ada@example.com",
            city: "Leeds",
          }),
        ),
      ),
    );
    expect(link.pathname).toBe("inbox@example.com");
    expect(link.searchParams.get("subject")).toBe("Pulling up a chair");
    expect(link.searchParams.get("body")).toBe(
      "Name: Ada\nEmail: ada@example.com\nCity: Leeds",
    );
  });
});

describe("choosing an evening", () => {
  const words = {
    prompt: "Type your city.",
    only: "{date}, the next one in {city}.",
    none: "No gathering in {city} yet.",
    filling: "Filling up",
    full: "Full",
  };
  const dec = { night: "2026-12-11", label: "Friday 11 December" };
  const jan = { night: "2027-01-08", label: "Friday 8 January" };

  it("prompts until a city is typed", () => {
    expect(nightSlot("", null, words)).toEqual({
      kind: "text",
      text: "Type your city.",
    });
  });

  it("offers two evenings, marked without numbers, the first with a chair chosen", () => {
    expect(
      nightSlot(
        "Cambridge",
        [
          { ...dec, fullness: "full" },
          { ...jan, fullness: "filling" },
        ],
        words,
      ),
    ).toEqual({
      kind: "choose",
      options: [
        { label: "Friday 11 December", mark: "Full", value: "2026-12-11" },
        { label: "Friday 8 January", mark: "Filling up", value: "2027-01-08" },
      ],
      chosen: "2027-01-08",
    });
  });

  it("says which evening when there's one, and when there's none", () => {
    expect(
      nightSlot("Cambridge", [{ ...dec, fullness: "room" }], words),
    ).toEqual({
      kind: "text",
      text: "Friday 11 December, the next one in Cambridge.",
    });
    expect(nightSlot("Ely", [], words)).toEqual({
      kind: "text",
      text: "No gathering in Ely yet.",
    });
  });
});
