import { afterEach, describe, expect, it, vi } from "vitest";

import { buildSubmission, mailtoLink, submitForm } from "../scripts/forms";

// Stub fetch so tests never send a real email, and return what would be posted.
function captureSubmissions() {
  const fetchMock = vi
    .fn()
    .mockResolvedValue(
      new Response(JSON.stringify({ success: "true" }), { status: 200 }),
    );
  vi.stubGlobal("fetch", fetchMock);
  return () =>
    fetchMock.mock.calls.map(([, init]) =>
      JSON.parse((init as RequestInit).body as string),
    );
}

function formData(fields: Record<string, string>) {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
}

describe("submitForm", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("sends an RSVP with the gathering in the subject", async () => {
    const sent = captureSubmissions();

    await submitForm(
      "rsvp",
      formData({ name: " Ada ", contact: "ada@example.com" }),
      { gathering: "Friday, October 9, 7:30 PM" },
    );

    expect(sent()).toEqual([
      expect.objectContaining({
        _subject: "RSVP: Friday, October 9, 7:30 PM",
        Name: "Ada",
        Contact: "ada@example.com",
        Waitlist: "No",
        "Keep me posted about new rooms": "No",
      }),
    ]);
  });

  it("marks waitlist sign-ups and the keep-posted opt-in", async () => {
    const sent = captureSubmissions();

    await submitForm(
      "rsvp",
      formData({ name: "Ada", contact: "x", waitlist: "on", keepPosted: "on" }),
      { gathering: "Friday" },
    );

    expect(sent()[0]).toMatchObject({
      _subject: "Waitlist: Friday",
      Waitlist: "Yes",
      "Keep me posted about new rooms": "Yes",
    });
  });

  it("sends hosting interest with the chosen role", async () => {
    const sent = captureSubmissions();

    await submitForm(
      "host",
      formData({ name: "Ada", contact: "x", role: "The Anchor" }),
    );

    expect(sent()[0]).toMatchObject({
      _subject: "Hosting interest",
      Role: "The Anchor",
    });
  });

  it("sends mailing list sign-ups with city and where they signed up", async () => {
    const sent = captureSubmissions();

    await submitForm(
      "signup",
      formData({ email: "ada@example.com", city: "Leeds" }),
      { source: "Footer" },
    );

    expect(sent()[0]).toMatchObject({
      _subject: "Mailing list sign-up",
      Email: "ada@example.com",
      City: "Leeds",
      "Signed up from": "Footer",
    });
  });
});

describe("mailtoLink", () => {
  it("fills in the subject and the visitor's details for the fallback email", () => {
    const submission = buildSubmission(
      "host",
      formData({ name: "Ada", contact: "ada@example.com", role: "The Host" }),
    );

    const link = new URL(mailtoLink("inbox@example.com", submission));

    expect(link.protocol).toBe("mailto:");
    expect(link.pathname).toBe("inbox@example.com");
    expect(link.searchParams.get("subject")).toBe("Hosting interest");
    expect(link.searchParams.get("body")).toBe(
      "Name: Ada\nContact: ada@example.com\nRole: The Host",
    );
  });
});
