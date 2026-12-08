import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { KIT_FORMS } from "../lib/kit";
import {
  buildSubmission,
  kitSubmission,
  kitSubmissions,
  mailtoLink,
  submitForm,
  withName,
} from "../scripts/forms";

const LIST_URL = "https://kit.test/forms/1/subscriptions";
const GATHERINGS_URL = "https://kit.test/forms/2/subscriptions";

function formData(fields: Record<string, string>) {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
}

// Stub fetch so tests never contact Kit, and record what would be posted.
function mockKit(...responses: Array<{ status: number; body: unknown }>) {
  const fetchMock = vi.fn();
  for (const { status, body } of responses) {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify(body), { status }),
    );
  }
  fetchMock.mockResolvedValue(
    new Response(JSON.stringify({ status: "success" }), { status: 200 }),
  );
  vi.stubGlobal("fetch", fetchMock);
  return () =>
    fetchMock.mock.calls.map(([url, init]) => ({
      url,
      fields: Object.fromEntries(
        new URLSearchParams((init as RequestInit).body as URLSearchParams),
      ),
    }));
}

describe("kitSubmissions", () => {
  const ada = { first_name: " Ada ", email: "ada@example.com", city: "Leeds" };

  it("sends a sign-up to Kit only for the boxes they ticked", () => {
    expect(kitSubmissions("signup", formData(ada))).toEqual([]);
    expect(
      kitSubmissions("signup", formData({ ...ada, keepPosted: "on" }), {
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
    expect(
      kitSubmissions("signup", formData({ ...ada, openToHosting: "on" })),
    ).toEqual([
      {
        form: "gatherings",
        fields: {
          email: "ada@example.com",
          first_name: "Ada",
          city: "Leeds",
          form_type: "Open to hosting",
        },
      },
    ]);
  });

  it("sends hosting interest to the gatherings form with the chosen role", () => {
    expect(
      kitSubmission(
        "host",
        formData({ name: "Ada", email: "ada@example.com", role: "The Anchor" }),
      ),
    ).toEqual({
      form: "gatherings",
      fields: {
        email: "ada@example.com",
        first_name: "Ada",
        phone: "",
        form_type: "Hosting interest",
        role: "The Anchor",
      },
    });
  });
});

/** Stubs the site's /api/rsvp and Kit; records what was sent where. */
function mockSite(
  rsvp: { status: number; body: unknown } | "unreachable",
  kit: Array<{ status: number; body: unknown }> = [],
) {
  const calls: string[] = [];
  const fetchMock = vi.fn(async (url: string) => {
    calls.push(String(url));
    if (String(url) === "/api/rsvp") {
      if (rsvp === "unreachable") throw new TypeError("Failed to fetch");
      return new Response(JSON.stringify(rsvp.body), { status: rsvp.status });
    }
    const next = kit.shift() ?? { status: 200, body: { status: "success" } };
    return new Response(JSON.stringify(next.body), { status: next.status });
  });
  vi.stubGlobal("fetch", fetchMock);
  return calls;
}

const seated = {
  outcome: "seated",
  heading: "There's a chair for you, Ada.",
  text: "We'll see you at Cambridge on Friday 11 December, 7pm.",
};

describe("submitForm", () => {
  beforeEach(() => {
    KIT_FORMS.mailingList = LIST_URL;
    KIT_FORMS.gatherings = GATHERINGS_URL;
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    KIT_FORMS.mailingList = "";
    KIT_FORMS.gatherings = "";
  });

  it("asks the site for a place, and only tells Kit about ticked boxes", async () => {
    let calls = mockSite({ status: 200, body: seated });
    await expect(
      submitForm("signup", formData({ email: "ada@example.com" })),
    ).resolves.toEqual(seated);
    expect(calls).toEqual(["/api/rsvp"]);

    calls = mockSite({ status: 200, body: seated });
    await submitForm(
      "signup",
      formData({ email: "ada@example.com", keepPosted: "on" }),
    );
    expect(calls).toEqual(["/api/rsvp", LIST_URL]);
  });

  it("keeps the place if Kit fails", async () => {
    mockSite({ status: 200, body: seated }, [{ status: 500, body: {} }]);
    vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(
      submitForm(
        "signup",
        formData({ email: "ada@example.com", keepPosted: "on" }),
      ),
    ).resolves.toEqual(seated);
  });

  it('returns "try again" replies without telling Kit', async () => {
    const retry = { outcome: "check_failed", heading: "", text: "Try again" };
    const calls = mockSite({ status: 400, body: retry });
    await expect(
      submitForm(
        "signup",
        formData({ email: "ada@example.com", keepPosted: "on" }),
      ),
    ).resolves.toEqual(retry);
    expect(calls).toEqual(["/api/rsvp"]);
  });

  it("fails when the site can't be reached or errors, so the fallback email shows", async () => {
    mockSite("unreachable");
    await expect(
      submitForm("signup", formData({ email: "ada@example.com" })),
    ).rejects.toThrow();
    mockSite({ status: 500, body: { outcome: "error" } });
    await expect(
      submitForm("signup", formData({ email: "ada@example.com" })),
    ).rejects.toThrow(/RSVP failed/);
  });

  it("posts hosting interest in Kit's HTML form format, skipping empty fields", async () => {
    const sent = mockKit();
    await submitForm(
      "host",
      formData({ name: "Ada", email: "ada@example.com", phone: "" }),
    );
    expect(sent()).toEqual([
      {
        url: GATHERINGS_URL,
        fields: {
          email_address: "ada@example.com",
          "fields[first_name]": "Ada",
          "fields[form_type]": "Hosting interest",
        },
      },
    ]);
  });

  it("fails when Kit rejects hosting interest (it answers 200 with status failed)", async () => {
    mockKit({ status: 200, body: { status: "failed", errors: {} } });
    await expect(
      submitForm("host", formData({ name: "Ada", email: "x" })),
    ).rejects.toThrow();
  });

  it("fails clearly when a Kit form isn't connected yet", async () => {
    KIT_FORMS.gatherings = "";
    await expect(
      submitForm("host", formData({ name: "Ada", email: "a@b.co" })),
    ).rejects.toThrow(/isn't connected/);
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
    expect(withName("Thank you for pulling up a chair.", "")).toBe(
      "Thank you for pulling up a chair.",
    );
  });
});

describe("mailtoLink", () => {
  it("fills in the subject and the visitor's details for the fallback email", () => {
    const submission = buildSubmission(
      "signup",
      formData({ first_name: "Ada", email: "ada@example.com", city: "Leeds" }),
    );

    const link = new URL(mailtoLink("inbox@example.com", submission));

    expect(link.pathname).toBe("inbox@example.com");
    expect(link.searchParams.get("subject")).toBe("Pulling up a chair");
    expect(link.searchParams.get("body")).toBe(
      "Name: Ada\nEmail: ada@example.com\nCity: Leeds",
    );
  });
});
