import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { MAILERLITE_FORMS } from "../lib/mailerlite";
import {
  buildSubmission,
  mailerLiteSubmissions,
  mailtoLink,
  submitForm,
} from "../scripts/forms";

const LIST_URL = "https://mailerlite.test/forms/list/subscribe";
const GATHERINGS_URL = "https://mailerlite.test/forms/gatherings/subscribe";

function formData(fields: Record<string, string>) {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
}

// Stub fetch so tests never contact MailerLite, and record what would be posted.
function mockMailerLite(
  ...responses: Array<{ status: number; body: unknown }>
) {
  const fetchMock = vi.fn();
  for (const { status, body } of responses) {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify(body), { status }),
    );
  }
  fetchMock.mockResolvedValue(
    new Response(JSON.stringify({ success: true }), { status: 200 }),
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

describe("mailerLiteSubmissions", () => {
  it("sends mailing list sign-ups to the mailing list form", () => {
    expect(
      mailerLiteSubmissions(
        "signup",
        formData({ email: " ada@example.com ", city: "Leeds" }),
        { source: "Footer" },
      ),
    ).toEqual([
      {
        form: "mailingList",
        fields: {
          email: "ada@example.com",
          city: "Leeds",
          signup_source: "Footer",
        },
      },
    ]);
  });

  it("sends RSVPs to the gatherings form, tagged with the gathering", () => {
    expect(
      mailerLiteSubmissions(
        "rsvp",
        formData({ name: "Ada", email: "ada@example.com", phone: "" }),
        { gathering: "Friday, October 9, 7:30 PM" },
      ),
    ).toEqual([
      {
        form: "gatherings",
        fields: {
          email: "ada@example.com",
          name: "Ada",
          phone: "",
          form_type: "RSVP",
          gathering: "Friday, October 9, 7:30 PM",
        },
      },
    ]);
  });

  it("marks waitlist sign-ups, and adds the mailing list only when ticked", () => {
    const [rsvp, list] = mailerLiteSubmissions(
      "rsvp",
      formData({
        name: "Ada",
        email: "ada@example.com",
        waitlist: "on",
        keepPosted: "on",
      }),
      { gathering: "Friday" },
    );

    expect(rsvp?.fields["form_type"]).toBe("Waitlist");
    expect(list).toEqual({
      form: "mailingList",
      fields: {
        email: "ada@example.com",
        name: "Ada",
        signup_source: "RSVP form",
      },
    });
  });

  it("sends hosting interest with the chosen role", () => {
    const [host] = mailerLiteSubmissions(
      "host",
      formData({ name: "Ada", email: "ada@example.com", role: "The Anchor" }),
    );

    expect(host?.form).toBe("gatherings");
    expect(host?.fields).toMatchObject({
      form_type: "Hosting interest",
      role: "The Anchor",
    });
  });
});

describe("submitForm", () => {
  beforeEach(() => {
    MAILERLITE_FORMS.mailingList = LIST_URL;
    MAILERLITE_FORMS.gatherings = GATHERINGS_URL;
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    MAILERLITE_FORMS.mailingList = "";
    MAILERLITE_FORMS.gatherings = "";
  });

  it("posts fields in MailerLite's embedded form format, skipping empty ones", async () => {
    const sent = mockMailerLite();

    await submitForm(
      "rsvp",
      formData({ name: "Ada", email: "ada@example.com", phone: "" }),
      { gathering: "Friday" },
    );

    expect(sent()).toEqual([
      {
        url: GATHERINGS_URL,
        fields: {
          "fields[email]": "ada@example.com",
          "fields[name]": "Ada",
          "fields[form_type]": "RSVP",
          "fields[gathering]": "Friday",
          "ml-submit": "1",
          anticsrf: "true",
        },
      },
    ]);
  });

  it("also joins the mailing list when an RSVP ticks keep me posted", async () => {
    const sent = mockMailerLite();

    await submitForm(
      "rsvp",
      formData({ name: "Ada", email: "ada@example.com", keepPosted: "on" }),
      { gathering: "Friday" },
    );

    expect(sent().map((call) => call.url)).toEqual([GATHERINGS_URL, LIST_URL]);
  });

  it("still counts the RSVP as sent if only the mailing list opt-in fails", async () => {
    mockMailerLite(
      { status: 200, body: { success: true } },
      { status: 500, body: {} },
    );
    vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(
      submitForm(
        "rsvp",
        formData({ name: "Ada", email: "ada@example.com", keepPosted: "on" }),
      ),
    ).resolves.toBeUndefined();
  });

  it("fails when MailerLite rejects the submission", async () => {
    mockMailerLite({ status: 422, body: { success: false } });
    await expect(
      submitForm("signup", formData({ email: "x", city: "y" })),
    ).rejects.toThrow();
  });

  it("fails clearly when a form isn't connected yet", async () => {
    MAILERLITE_FORMS.mailingList = "";
    await expect(
      submitForm("signup", formData({ email: "a@b.co", city: "y" })),
    ).rejects.toThrow(/isn't connected/);
  });
});

describe("mailtoLink", () => {
  it("fills in the subject and the visitor's details for the fallback email", () => {
    const submission = buildSubmission(
      "rsvp",
      formData({ name: "Ada", email: "ada@example.com", phone: "+44 7000" }),
      { gathering: "Friday, October 9, 7:30 PM" },
    );

    const link = new URL(mailtoLink("inbox@example.com", submission));

    expect(link.pathname).toBe("inbox@example.com");
    expect(link.searchParams.get("subject")).toBe(
      "RSVP: Friday, October 9, 7:30 PM",
    );
    expect(link.searchParams.get("body")).toBe(
      [
        "Name: Ada",
        "Email: ada@example.com",
        "Phone: +44 7000",
        "Gathering: Friday, October 9, 7:30 PM",
        "Keep me posted about new rooms: No",
      ].join("\n"),
    );
  });
});
