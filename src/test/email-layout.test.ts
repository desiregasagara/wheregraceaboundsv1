import { describe, expect, it } from "vitest";

import { BRAND, render } from "../lib/server/email-layout";
import { addressEmail, seatedEmail } from "../lib/server/guest-emails";

const place = {
  name: "Priya Shah",
  startsAt: "2026-12-11T19:00:00Z",
  timeZone: "Europe/London",
  circleName: "Cambridge",
  pairNames: "Désiré & Yolanda",
  cancelUrl: "https://www.example.com/cancel?t=1-1-abc",
  friendUrl: "https://www.example.com/g/cambridge-2026-12-11?from=2-def",
  calendar: {
    google: `https://www.example.com/calendar/add/google/example`,
    outlook: `https://www.example.com/calendar/add/outlook/example`,
    other: `https://www.example.com/calendar/example.ics`,
  },
  concernEmail: "hello@example.com",
};

describe("the email layout", () => {
  it("writes the same words in the HTML and the plain text", () => {
    const email = seatedEmail(place);
    expect(email.subject).toBe("Your seat for Friday 11 December");
    for (const words of [
      "Hi Priya,",
      "There's a chair for you at a secret cosy location on Friday 11 December, 7pm.",
      "We'll email you the location two days before.",
    ]) {
      expect(email.text).toContain(words);
      expect(email.html).toContain(words);
    }
    // Calendar links for Google, Outlook and the rest.
    expect(email.text).toContain(
      "Add it to your calendar:\nGoogle: https://www.example.com/calendar/add/google/example",
    );
    expect(email.html).toContain("Apple and others</a>");
    // Signed by the team, and never naming the Circle.
    expect(email.text).toContain("With love,\nThe team at Where Grace Abounds");
    expect(email.text).not.toContain("Cambridge");
    // The friend link is the button; cancelling is a quieter link.
    expect(email.text).toContain(`Bring a friend:\n${place.friendUrl}`);
    expect(email.html).toContain(`href="${place.friendUrl}"`);
    expect(email.html).toContain(`href="${place.cancelUrl}"`);
  });

  it("uses the site's colours and monogram", () => {
    const { html } = seatedEmail(place);
    expect(html).toContain(BRAND.background);
    expect(html).toContain(BRAND.card);
    expect(html).toContain(`background:${BRAND.green}`);
    expect(html).toContain(BRAND.logo);
    expect(html).toContain("Georgia");
  });

  it("escapes anything typed by people, such as names", () => {
    const { html } = render({
      subject: "Hello",
      blocks: [{ p: `Hi <script>alert("x")</script> & co` }],
    });
    expect(html).toContain(
      "Hi &lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; co",
    );
    expect(html).not.toContain("<script>");
  });

  it("keeps an address on its own lines", () => {
    const email = addressEmail({
      ...place,
      address: "1 Example Street\nCambridge CB1 1AA",
      arrivalNotes: "Ring the top bell.",
      pairPhone: "07700 900123",
    });
    expect(email.text).toContain("1 Example Street\nCambridge CB1 1AA");
    expect(email.html).toContain("1 Example Street<br>Cambridge CB1 1AA");
  });

  it("signs off after the main text, with small notes below as footnotes", () => {
    const email = render({
      subject: "Sign in",
      blocks: [
        { p: "Here's your link." },
        { button: "Sign in", url: "https://www.example.com/s" },
        { small: "It works once." },
      ],
    });
    expect(email.text.indexOf("With love,")).toBeLessThan(
      email.text.indexOf("It works once."),
    );
    expect(email.html.indexOf("With love,")).toBeLessThan(
      email.html.indexOf("It works once."),
    );
  });
});
