import { describe, expect, it } from "vitest";

import { rsvpResult } from "../lib/rsvp-result";
import { RSVP_WORDING, fill, rsvpWording } from "../lib/rsvp-wording";

describe("RSVP wording", () => {
  it("uses Sanity's wording where it's filled in, and the standard wording elsewhere", () => {
    const wording = rsvpWording({
      seatedHeading: "Welcome, {name}!",
      seatedText: "  ",
      cancelButton: null,
    });
    expect(wording.seatedHeading).toBe("Welcome, {name}!");
    expect(wording.seatedText).toBe(RSVP_WORDING.seatedText);
    expect(wording.cancelButton).toBe(RSVP_WORDING.cancelButton);
  });

  it("fills in the details, and drops a missing name gracefully", () => {
    expect(fill("There's a chair for you, {name}.", { name: "Priya" })).toBe(
      "There's a chair for you, Priya.",
    );
    expect(fill("There's a chair for you, {name}.", {})).toBe(
      "There's a chair for you.",
    );
    expect(
      fill("See you at {circle} on {when}.", {
        circle: "Cambridge",
        when: "Friday 11 December, 7pm",
      }),
    ).toBe("See you at Cambridge on Friday 11 December, 7pm.");
  });

  it("asks people to check their details, or explains a dead link", () => {
    const wording = rsvpWording();
    expect(
      rsvpResult({ outcome: "invalid", problem: "email" }, wording, "Al").text,
    ).toBe(RSVP_WORDING.checkDetailsText);
    expect(
      rsvpResult({ outcome: "invalid", problem: "link" }, wording, "Al").text,
    ).toBe(RSVP_WORDING.invalidLinkText);
  });
});
