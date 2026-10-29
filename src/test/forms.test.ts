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

describe("kitSubmission", () => {
  it("sends sign-ups to the mailing list form with first name and city", () => {
    expect(
      kitSubmission(
        "signup",
        formData({
          first_name: " Ada ",
          email: "ada@example.com",
          city: "Leeds",
        }),
        { source: "Homepage" },
      ),
    ).toEqual({
      form: "mailingList",
      fields: {
        email: "ada@example.com",
        first_name: "Ada",
        city: "Leeds",
        signup_source: "Homepage",
      },
    });
  });

  it("also sends sign-ups who are open to hosting to the hosting form", () => {
    const [signup, host] = kitSubmissions(
      "signup",
      formData({
        first_name: "Ada",
        email: "ada@example.com",
        city: "Leeds",
        openToHosting: "on",
      }),
    );
    expect(signup?.form).toBe("mailingList");
    expect(host).toEqual({
      form: "gatherings",
      fields: {
        email: "ada@example.com",
        first_name: "Ada",
        city: "Leeds",
        form_type: "Open to hosting",
      },
    });
    expect(
      kitSubmissions("signup", formData({ email: "ada@example.com" })),
    ).toHaveLength(1);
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

describe("submitForm", () => {
  beforeEach(() => {
    KIT_FORMS.mailingList = LIST_URL;
    KIT_FORMS.gatherings = GATHERINGS_URL;
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    KIT_FORMS.mailingList = "";
    KIT_FORMS.gatherings = "";
  });

  it("posts fields in Kit's HTML form format, skipping empty ones", async () => {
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

  it("still counts a sign-up as sent if only the hosting note fails", async () => {
    mockKit(
      { status: 200, body: { status: "success" } },
      { status: 500, body: {} },
    );
    vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(
      submitForm(
        "signup",
        formData({ email: "ada@example.com", openToHosting: "on" }),
      ),
    ).resolves.toBeUndefined();
  });

  it("fails when Kit rejects the submission (it answers 200 with status failed)", async () => {
    mockKit({ status: 200, body: { status: "failed", errors: {} } });
    await expect(
      submitForm("signup", formData({ email: "x", city: "y" })),
    ).rejects.toThrow();
  });

  it("fails clearly when a form isn't connected yet", async () => {
    KIT_FORMS.mailingList = "";
    await expect(
      submitForm("signup", formData({ email: "a@b.co", city: "y" })),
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
    expect(link.searchParams.get("subject")).toBe("Mailing list sign-up");
    expect(link.searchParams.get("body")).toBe(
      "Name: Ada\nEmail: ada@example.com\nCity: Leeds",
    );
  });
});
