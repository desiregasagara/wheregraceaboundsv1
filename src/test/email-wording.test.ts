import { describe, expect, it } from "vitest";

import { EDITABLE_EMAILS, emailWording } from "../lib/email-wording";
import { emailPreviews } from "../lib/server/email-previews";
import { seatedEmail } from "../lib/server/guest-emails";

const place = {
  name: "Ada Lovelace",
  startsAt: "2027-01-08T19:00:00Z",
  timeZone: "Europe/London",
  circleName: "Romsey",
  pairNames: "Des & Yolanda",
  cancelUrl: "https://example.com/cancel",
  friendUrl: "https://example.com/g/x",
  calendar: {
    google: `https://example.com/calendar/add/google/example`,
    outlook: `https://example.com/calendar/add/outlook/example`,
    other: `https://example.com/calendar/example.ics`,
  },
  concernEmail: "hello@example.com",
};

describe("email wording", () => {
  it("uses HQ's wording where it's filled in, and the standard wording elsewhere", () => {
    const w = emailWording({
      seatedSubject: "See you on {date}, {name}",
      seatedMessage: "Welcome to {circle}!\n\nIt's on {when}.",
      seatedHeading: "   ",
    });
    const email = seatedEmail(place, w);
    expect(email.subject).toBe("See you on Friday 8 January, Ada");
    // A blank field keeps the standard heading.
    expect(email.html).toContain("There's a chair for you");
    // A blank line starts a new paragraph; the links stay.
    expect(email.text).toContain(
      "Hi Ada,\n\nWelcome to Romsey!\n\nIt's on Friday 8 January, 7pm.",
    );
    expect(email.text).toContain("https://example.com/cancel");
  });

  it("previews every email HQ can reword, with the address kept by the site", () => {
    const previews = emailPreviews(emailWording());
    expect(previews.map((p) => p.key)).toEqual(EDITABLE_EMAILS.map(([k]) => k));
    const address = previews.find((p) => p.key === "address")!;
    expect(address.email.subject).toBe("Where we're meeting on Friday");
    expect(address.email.text).toContain(
      "12 Example Street\nCambridge CB1 1AA",
    );
  });
});
