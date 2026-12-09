// The heading and text a guest sees after asking for a place, from the
// outcome (src/lib/server/places.ts) and the RSVP wording.
import type { PlaceOutcome } from "./server/places";
import { fill, type RsvpWording } from "./rsvp-wording";

export type RsvpResult = {
  outcome: PlaceOutcome["outcome"] | "check_failed";
  heading: string;
  text: string;
};

export function rsvpResult(
  outcome: PlaceOutcome | { outcome: "check_failed" },
  wording: RsvpWording,
  name: string,
): RsvpResult {
  const firstName = name.trim().split(/\s+/)[0] ?? "";
  const values = (extra: Record<string, string> = {}) => ({
    name: firstName,
    ...extra,
  });
  switch (outcome.outcome) {
    case "seated":
    case "waitlisted":
    case "pending":
    case "already": {
      const g = outcome.gathering;
      const v = values({
        when: g.when,
        date: g.date,
        where: g.where,
        circle: g.circleName,
        city: g.city,
        pairNames: g.pairNames,
      });
      return {
        outcome: outcome.outcome,
        heading: fill(wording[`${outcome.outcome}Heading`], v),
        text: fill(wording[`${outcome.outcome}Text`], v),
      };
    }
    case "interest":
      return {
        outcome: "interest",
        heading: fill(wording.interestHeading, values()),
        text: fill(wording.interestText, values({ city: outcome.city })),
      };
    case "limit":
      return {
        outcome: "limit",
        heading: fill(wording.limitHeading, values()),
        text: fill(
          wording.limitText,
          values({ dates: outcome.dates.join(" and ") }),
        ),
      };
    case "closed":
      return {
        outcome: "closed",
        heading: wording.closedHeading,
        text: wording.closedText,
      };
    case "invalid":
      return {
        outcome: "invalid",
        heading: "",
        text:
          outcome.problem === "link"
            ? wording.invalidLinkText
            : wording.checkDetailsText,
      };
    case "full":
      // Only the Pair's workspace sees this, with its own warning.
      return { outcome: "full", heading: "", text: "" };
    case "check_failed":
      return {
        outcome: "check_failed",
        heading: "",
        text: wording.checkFailedText,
      };
  }
}
