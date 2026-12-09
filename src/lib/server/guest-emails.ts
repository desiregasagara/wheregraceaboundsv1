// The wording of every email the site sends to guests and Pairs, in one place.
// Each is written as simple content and given the site's look (beige, cream,
// the monogram, the green button) by email-layout.ts, with a plain-text
// version from the same words.

import { describeLocal } from "../time";
import { render, type Block } from "./email-layout";

export type AddressEmailData = {
  name: string;
  startsAt: string;
  timeZone: string;
  address: string;
  arrivalNotes: string | null;
  pairNames: string;
  pairPhone: string | null;
  cancelUrl: string;
  friendUrl: string;
  concernEmail: string;
};

const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;

/** The details every guest email about a gathering shares. */
export type PlaceEmailData = {
  name: string;
  startsAt: string;
  timeZone: string;
  circleName: string;
  pairNames: string;
  cancelUrl: string;
  friendUrl: string;
  /** The "add to calendar" file (/calendar/<gathering>.ics). */
  calendarUrl: string;
  concernEmail: string;
};

/** The "add to calendar" line: the date and area, never the address. */
const calendarLink = (d: PlaceEmailData): Block => ({
  link: "Add it to your calendar",
  url: d.calendarUrl,
});

/** The close of every guest email. */
const signOff = (concernEmail: string, closing = "With love,"): Block[] => [
  { p: `${closing}\nWhere Grace Abounds` },
  { small: `Something worrying you? Email ${concernEmail}.` },
];

const day = (when: string) => when.split(",")[0]!;

/** Sent when someone is given a seat. */
export function seatedEmail(d: PlaceEmailData) {
  const when = describeLocal(d.startsAt, d.timeZone);
  return render({
    subject: `Your seat for ${day(when)}`,
    preheader: `${when}. The location follows two days before.`,
    heading: "There's a chair for you",
    blocks: [
      { p: `Hi ${firstName(d.name)},` },
      {
        p: `There's a chair for you at ${d.circleName} on ${when}. Your hosts for the evening are ${d.pairNames}, and they're looking forward to meeting you.`,
      },
      {
        p: "The location stays a secret until two days before, when we'll email it to you.",
      },
      calendarLink(d),
      { p: "Bringing a friend? They can have their own seat with this link." },
      { button: "Bring a friend", url: d.friendUrl },
      {
        link: "Can't come any more? Let us know, so someone else can have your chair.",
        url: d.cancelUrl,
      },
      ...signOff(d.concernEmail),
    ],
  });
}

/** Sent when the room is full and someone joins the waitlist. */
export function waitlistedEmail(d: PlaceEmailData) {
  const when = describeLocal(d.startsAt, d.timeZone);
  return render({
    subject: `You're on the waitlist for ${day(when)}`,
    preheader: "If a chair opens up, it's yours.",
    heading: "You're on the waitlist",
    blocks: [
      { p: `Hi ${firstName(d.name)},` },
      {
        p: `${d.circleName} is full for ${when}, so you're on the waitlist. If a chair opens up, it's yours, and we'll email you straight away.`,
      },
      {
        link: "Changed your mind? You can leave the waitlist here.",
        url: d.cancelUrl,
      },
      ...signOff(d.concernEmail),
    ],
  });
}

/** Sent when the Circle approves first-timers and someone new asks to come. */
export function pendingEmail(d: PlaceEmailData) {
  const when = describeLocal(d.startsAt, d.timeZone);
  return render({
    subject: `Thank you for asking to come on ${day(when)}`,
    preheader: `${d.pairNames} will be in touch.`,
    heading: "Thank you for asking",
    blocks: [
      { p: `Hi ${firstName(d.name)},` },
      {
        p: `Thank you for asking to join ${d.circleName} on ${when}. ${d.pairNames}, your hosts for the evening, like to welcome each new guest themselves. We'll email you as soon as they have.`,
      },
      { link: "Changed your mind? You can withdraw here.", url: d.cancelUrl },
      ...signOff(d.concernEmail),
    ],
  });
}

/** Sent when someone is moved off the waitlist (or approved by the Pair). */
export function promotedEmail(d: PlaceEmailData & { addressFollows: boolean }) {
  const when = describeLocal(d.startsAt, d.timeZone);
  return render({
    subject: `A chair is yours for ${day(when)}`,
    preheader: `Good news: there's a chair for you on ${day(when)}.`,
    heading: "A chair is yours",
    blocks: [
      { p: `Hi ${firstName(d.name)},` },
      {
        p: `Good news: there's now a chair for you at ${d.circleName} on ${when}.`,
      },
      { p: `Your hosts for the evening are ${d.pairNames}.` },
      {
        p: d.addressFollows
          ? "The location follows in a separate email shortly."
          : "The location stays a secret until two days before, when we'll email it to you.",
      },
      calendarLink(d),
      {
        link: "Can't come after all? Let us know, so someone else can have your chair.",
        url: d.cancelUrl,
      },
      ...signOff(d.concernEmail),
    ],
  });
}

/** Sent when someone's city has no Circle yet. */
export function interestEmail(d: {
  name: string;
  city: string;
  concernEmail: string;
}) {
  return render({
    subject: "We'll let you know when there's a seat near you",
    preheader: `We've noted you'd like a gathering in ${d.city}.`,
    heading: "We'll let you know",
    blocks: [
      { p: `Hi ${firstName(d.name)},` },
      {
        p: `There isn't a Where Grace Abounds gathering in ${d.city} yet. We've noted you'd like one, and we'll email you when a Circle starts near you.`,
      },
      {
        p: "If you'd like to start one yourself, reply to this email and we'll be in touch.",
      },
      {
        small:
          "If you'd rather we didn't keep your details, reply and say so, and we'll remove them.",
      },
      ...signOff(d.concernEmail),
    ],
  });
}

/** To the Pair, when a guest cancels. */
export function pairCancellationEmail(d: {
  guestName: string;
  startsAt: string;
  timeZone: string;
  promotedName: string | null;
  circleUrl: string;
}) {
  const when = describeLocal(d.startsAt, d.timeZone);
  return render({
    subject: `${d.guestName} can't come on ${day(when)}`,
    heading: `${d.guestName} can't come`,
    blocks: [
      { p: `${d.guestName} has cancelled their place on ${when}.` },
      {
        p: d.promotedName
          ? `${d.promotedName} was next on the waitlist and has been given the chair.`
          : "Nobody was waiting, so the chair is free for anyone who asks.",
      },
      { button: "Open your roster", url: d.circleUrl },
    ],
  });
}

/** To the Pair, when a first-timer from the website asks to come. */
export function pairApprovalEmail(d: {
  guestName: string;
  guestCity: string | null;
  startsAt: string;
  timeZone: string;
  circleUrl: string;
}) {
  const when = describeLocal(d.startsAt, d.timeZone);
  return render({
    subject: `${d.guestName} would like to come on ${day(when)}`,
    heading: `${d.guestName} would like to come`,
    blocks: [
      {
        p: `${d.guestName}${d.guestCity ? `, from ${d.guestCity},` : ""} found you through the website and would like to come on ${when}. They're new, so they'll get the location only once you say yes.`,
      },
      { button: "Say yes, or not this time", url: d.circleUrl },
    ],
  });
}

/** The email two days before a gathering, with its secret location. */
export function addressEmail(data: AddressEmailData) {
  const when = describeLocal(data.startsAt, data.timeZone);
  return render({
    subject: `Where we're meeting on ${day(when).split(" ")[0]}`,
    preheader: `The location for ${when}.`,
    heading: "Here's where we're meeting",
    blocks: [
      { p: `Hi ${firstName(data.name)},` },
      { p: `Here's where we're meeting on ${when}:` },
      {
        lines: data.address
          .trim()
          .split(/\n+/)
          .map((l) => l.trim()),
      },
      ...(data.arrivalNotes ? [{ p: data.arrivalNotes.trim() }] : []),
      {
        p: [
          `Your hosts for the evening are ${data.pairNames}.`,
          ...(data.pairPhone
            ? [
                `If you need anything on the night, call or text ${data.pairPhone}.`,
              ]
            : []),
          "Please keep the location to yourself.",
        ].join("\n"),
      },
      { p: "Bringing a friend? They can have their own seat with this link." },
      { button: "Bring a friend", url: data.friendUrl },
      {
        link: "Can't come any more? Let us know, so someone else can have your chair.",
        url: data.cancelUrl,
      },
      ...signOff(data.concernEmail, "See you there,"),
    ],
  });
}

/** When the Pair says "not this time" to a first-timer. */
export function declinedEmail(d: {
  name: string;
  startsAt: string;
  timeZone: string;
  circleName: string;
  siteUrl: string;
  concernEmail: string;
}) {
  const when = describeLocal(d.startsAt, d.timeZone);
  return render({
    subject: `About ${day(when)}`,
    heading: "Not this time",
    blocks: [
      { p: `Hi ${firstName(d.name)},` },
      {
        p: `Thank you for wanting to join ${d.circleName} on ${when}. There isn't a place this time, but we'd love to see you at a future gathering.`,
      },
      { button: "Sign up for another date", url: d.siteUrl },
      ...signOff(d.concernEmail),
    ],
  });
}

/** When the Pair moves a gathering to another date or time. */
export function movedEmail(d: PlaceEmailData & { oldStartsAt: string }) {
  const when = describeLocal(d.startsAt, d.timeZone);
  const was = describeLocal(d.oldStartsAt, d.timeZone);
  return render({
    subject: `${d.circleName} has moved to ${day(when)}`,
    heading: "A change of date",
    blocks: [
      { p: `Hi ${firstName(d.name)},` },
      {
        p: `${d.circleName}'s gathering has moved from ${was} to ${when}. Your place is kept.`,
      },
      { ...calendarLink(d), link: "Update your calendar" },
      {
        link: "Can't make the new time? Let us know, so someone else can have your chair.",
        url: d.cancelUrl,
      },
      ...signOff(d.concernEmail),
    ],
  });
}

/** When the Pair skips a date that people had signed up for. */
export function skippedEmail(d: {
  name: string;
  startsAt: string;
  timeZone: string;
  circleName: string;
  siteUrl: string;
  concernEmail: string;
}) {
  const when = describeLocal(d.startsAt, d.timeZone);
  return render({
    subject: `${d.circleName} isn't meeting on ${day(when)}`,
    heading: "This one isn't going ahead",
    blocks: [
      { p: `Hi ${firstName(d.name)},` },
      {
        p: `We're sorry: ${d.circleName}'s gathering on ${when} isn't going ahead. We'd love to see you at the next one.`,
      },
      { button: "See the next gathering", url: d.siteUrl },
      ...signOff(d.concernEmail),
    ],
  });
}

export type DigestGuest = {
  name: string;
  /** "first time", "returning" or "regular" */
  badge: string;
  broughtBy: string | null;
};

/** To the Pair, two days before: who's coming. */
export function pairDigestEmail(d: {
  circleName: string;
  startsAt: string;
  timeZone: string;
  guests: DigestGuest[];
  waitlist: number;
  pending: number;
  rosterUrl: string;
}) {
  const when = describeLocal(d.startsAt, d.timeZone);
  const firstTimers = d.guests.filter((g) => g.badge === "first time").length;
  const coming = d.guests.map(
    (g) =>
      `- ${g.name} (${g.badge}${g.broughtBy ? `, brought by ${g.broughtBy}` : ""})`,
  );
  return render({
    subject: `${d.guests.length} coming to ${d.circleName} on ${day(when)}`,
    preheader: firstTimers ? `${firstTimers} for the first time.` : `${when}.`,
    heading: "Who's coming",
    blocks: [
      {
        p: `${d.guests.length} ${d.guests.length === 1 ? "person is" : "people are"} coming on ${when}${firstTimers ? `, ${firstTimers} for the first time` : ""}. They've just been sent the location.`,
      },
      { lines: coming.length ? coming : ["Nobody yet."] },
      ...(d.waitlist ? [{ p: `${d.waitlist} on the waitlist.` }] : []),
      ...(d.pending
        ? [
            {
              p: `${d.pending} waiting for your yes. They won't get the location until you approve them.`,
            },
          ]
        : []),
      { button: "Open your roster", url: d.rosterUrl },
    ],
  });
}
