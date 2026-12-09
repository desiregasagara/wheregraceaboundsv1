import { defineField, defineType } from "sanity";
import { RSVP_WORDING, type RsvpWordingKey } from "../../src/lib/rsvp-wording";

// What guests see around RSVPs. Every field is optional: an empty one uses the
// standard wording shown as its hint (from src/lib/rsvp-wording.ts).
const PLACEHOLDERS =
  "{name}, {date} (e.g. Friday 11 December), {when} (the date and time), {where} (the area, e.g. Romsey, or else the city), {circle}, {city}, {pairNames}, {inviter} and {dates} (the dates someone already holds) are filled in where they make sense.";

const field = (name: RsvpWordingKey, title: string, group: string) =>
  defineField({
    name,
    title,
    group,
    type: RSVP_WORDING[name].length > 70 ? "text" : "string",
    ...(RSVP_WORDING[name].length > 70 && { rows: 3 }),
    placeholder: RSVP_WORDING[name],
    description: `Leave empty for: “${RSVP_WORDING[name]}”`,
  });

export const rsvpWording = defineType({
  name: "rsvpWording",
  title: "RSVP wording",
  type: "document",
  description: PLACEHOLDERS,
  groups: [
    { name: "results", title: "After signing up", default: true },
    { name: "links", title: "Share & friend links" },
    { name: "cancel", title: "Cancelling" },
  ],
  fields: [
    field("keepPostedLabel", "Homepage: “keep me posted” tick box", "results"),
    field("nightLabel", "Choosing an evening: question", "results"),
    field("nightPrompt", "Homepage: before a city is typed", "results"),
    field(
      "cityHere",
      "Homepage: beside a suggested city with a Circle",
      "results",
    ),
    field(
      "nightOnly",
      "Homepage: a city with one evening coming up",
      "results",
    ),
    field("nightNone", "Homepage: a city with no gathering yet", "results"),
    field("fillingUp", "An evening that's filling up", "results"),
    field("fullWaitlist", "An evening that's full", "results"),
    field("seatedHeading", "Seated: heading", "results"),
    field("seatedText", "Seated: text", "results"),
    field("waitlistedHeading", "Waitlisted: heading", "results"),
    field("waitlistedText", "Waitlisted: text", "results"),
    field("pendingHeading", "Waiting for the Pair's yes: heading", "results"),
    field("pendingText", "Waiting for the Pair's yes: text", "results"),
    field("interestHeading", "No Circle in their city: heading", "results"),
    field("interestText", "No Circle in their city: text", "results"),
    field("alreadyHeading", "Already signed up: heading", "results"),
    field("alreadyText", "Already signed up: text", "results"),
    field("limitHeading", "Already holding two dates: heading", "results"),
    field("limitText", "Already holding two dates: text", "results"),
    field("closedHeading", "Sign-ups closed: heading", "results"),
    field("closedText", "Sign-ups closed: text", "results"),
    field("checkFailedText", "Robot check failed", "results"),
    field("checkDetailsText", "Name or email looks wrong", "results"),
    field("shareHeading", "Share link: heading", "links"),
    field("shareIntro", "Share link: intro", "links"),
    field("shareNoDate", "Share link: no date open", "links"),
    field("friendHeading", "Friend link: heading", "links"),
    field("friendIntro", "Friend link: intro", "links"),
    field(
      "friendLaterIntro",
      "Friend link: intro once that evening has passed",
      "links",
    ),
    field("formButton", "Share & friend links: button", "links"),
    field("invalidLinkText", "A link that no longer works", "links"),
    field("cancelHeading", "Heading", "cancel"),
    field("cancelText", "Text", "cancel"),
    field("cancelButton", "Button", "cancel"),
    field("cancelDoneHeading", "Cancelled: heading", "cancel"),
    field("cancelDoneText", "Cancelled: text", "cancel"),
    field("cancelExpired", "Link already used", "cancel"),
  ],
  preview: { prepare: () => ({ title: "RSVP wording" }) },
});
