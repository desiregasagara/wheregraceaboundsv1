// The wording of every email the site sends to guests and Pairs, in one place.
// Plain text: it reads well everywhere and rarely lands in spam.

import { describeLocal } from "../time";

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
  concernEmail: string;
};

const signOff = (concernEmail: string) => [
  "",
  "With love,",
  "Where Grace Abounds",
  "",
  `Something worrying you? Email ${concernEmail}.`,
];

/** Sent when someone is given a seat. */
export function seatedEmail(d: PlaceEmailData) {
  const when = describeLocal(d.startsAt, d.timeZone);
  return {
    subject: `Your seat for ${when.split(",")[0]}`,
    text: [
      `Hi ${firstName(d.name)},`,
      "",
      `There's a chair for you at ${d.circleName} on ${when}. Your hosts for the evening are ${d.pairNames}, and they're looking forward to meeting you.`,
      "",
      "The location stays a secret until two days before, when we'll email it to you.",
      "",
      "Bringing a friend? They can have their own seat with this link:",
      d.friendUrl,
      "",
      "Can't come any more? Let us know, so someone else can have your chair:",
      d.cancelUrl,
      ...signOff(d.concernEmail),
    ].join("\n"),
  };
}

/** Sent when the room is full and someone joins the waitlist. */
export function waitlistedEmail(d: PlaceEmailData) {
  const when = describeLocal(d.startsAt, d.timeZone);
  return {
    subject: `You're on the waitlist for ${when.split(",")[0]}`,
    text: [
      `Hi ${firstName(d.name)},`,
      "",
      `${d.circleName} is full for ${when}, so you're on the waitlist. If a chair opens up, it's yours, and we'll email you straight away.`,
      "",
      "Changed your mind? You can leave the waitlist here:",
      d.cancelUrl,
      ...signOff(d.concernEmail),
    ].join("\n"),
  };
}

/** Sent when the Circle approves first-timers and someone new asks to come. */
export function pendingEmail(d: PlaceEmailData) {
  const when = describeLocal(d.startsAt, d.timeZone);
  return {
    subject: `Thank you for asking to come on ${when.split(",")[0]}`,
    text: [
      `Hi ${firstName(d.name)},`,
      "",
      `Thank you for asking to join ${d.circleName} on ${when}. ${d.pairNames}, your hosts for the evening, like to welcome each new guest themselves. We'll email you as soon as they have.`,
      "",
      "Changed your mind? You can withdraw here:",
      d.cancelUrl,
      ...signOff(d.concernEmail),
    ].join("\n"),
  };
}

/** Sent when someone is moved off the waitlist (or approved by the Pair). */
export function promotedEmail(d: PlaceEmailData & { addressFollows: boolean }) {
  const when = describeLocal(d.startsAt, d.timeZone);
  return {
    subject: `A chair is yours for ${when.split(",")[0]}`,
    text: [
      `Hi ${firstName(d.name)},`,
      "",
      `Good news: there's now a chair for you at ${d.circleName} on ${when}.`,
      "",
      `Your hosts for the evening are ${d.pairNames}.`,
      "",
      d.addressFollows
        ? "The location follows in a separate email shortly."
        : "The location stays a secret until two days before, when we'll email it to you.",
      "",
      "Can't come after all? Let us know, so someone else can have your chair:",
      d.cancelUrl,
      ...signOff(d.concernEmail),
    ].join("\n"),
  };
}

/** Sent when someone's city has no Circle yet. */
export function interestEmail(d: {
  name: string;
  city: string;
  concernEmail: string;
}) {
  return {
    subject: "We'll let you know when there's a seat near you",
    text: [
      `Hi ${firstName(d.name)},`,
      "",
      `There isn't a Where Grace Abounds gathering in ${d.city} yet. We've noted you'd like one, and we'll email you when a Circle starts near you.`,
      "",
      "If you'd like to start one yourself, reply to this email and we'll be in touch.",
      "",
      "If you'd rather we didn't keep your details, reply and say so, and we'll remove them.",
      ...signOff(d.concernEmail),
    ].join("\n"),
  };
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
  return {
    subject: `${d.guestName} can't come on ${when.split(",")[0]}`,
    text: [
      `${d.guestName} has cancelled their place on ${when}.`,
      "",
      d.promotedName
        ? `${d.promotedName} was next on the waitlist and has been given the chair.`
        : "Nobody was waiting, so the chair is free for anyone who asks.",
      "",
      `Your roster: ${d.circleUrl}`,
    ].join("\n"),
  };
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
  return {
    subject: `${d.guestName} would like to come on ${when.split(",")[0]}`,
    text: [
      `${d.guestName}${d.guestCity ? `, from ${d.guestCity},` : ""} found you through the website and would like to come on ${when}. They're new, so they'll get the address only once you say yes.`,
      "",
      `Say yes (or not this time) here: ${d.circleUrl}`,
    ].join("\n"),
  };
}

/** The email two days before a gathering, with its secret location. */
export function addressEmail(data: AddressEmailData) {
  const when = describeLocal(data.startsAt, data.timeZone);
  const weekday = when.split(" ")[0];
  const lines = [
    `Hi ${firstName(data.name)},`,
    "",
    `Here's where we're meeting on ${when}:`,
    "",
    data.address.trim(),
    ...(data.arrivalNotes ? ["", data.arrivalNotes.trim()] : []),
    "",
    `Your hosts for the evening are ${data.pairNames}.`,
    ...(data.pairPhone
      ? [`If you need anything on the night, call or text ${data.pairPhone}.`]
      : []),
    "Please keep the location to yourself.",
    "",
    "Can't come any more? Let us know, so someone else can have your chair:",
    data.cancelUrl,
    "",
    "Bringing a friend? They can have their own seat with this link:",
    data.friendUrl,
    "",
    "See you there,",
    "Where Grace Abounds",
    "",
    `Something worrying you? Email ${data.concernEmail}.`,
  ];
  return {
    subject: `Where we're meeting on ${weekday}`,
    text: lines.join("\n"),
  };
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
  return {
    subject: `About ${when.split(",")[0]}`,
    text: [
      `Hi ${firstName(d.name)},`,
      "",
      `Thank you for wanting to join ${d.circleName} on ${when}. There isn't a place this time, but we'd love to see you at a future gathering. You can sign up again at ${d.siteUrl}.`,
      ...signOff(d.concernEmail),
    ].join("\n"),
  };
}

/** When the Pair moves a gathering to another date or time. */
export function movedEmail(d: PlaceEmailData & { oldStartsAt: string }) {
  const when = describeLocal(d.startsAt, d.timeZone);
  const was = describeLocal(d.oldStartsAt, d.timeZone);
  return {
    subject: `${d.circleName} has moved to ${when.split(",")[0]}`,
    text: [
      `Hi ${firstName(d.name)},`,
      "",
      `${d.circleName}'s gathering has moved from ${was} to ${when}. Your place is kept.`,
      "",
      "Can't make the new time? Let us know, so someone else can have your chair:",
      d.cancelUrl,
      ...signOff(d.concernEmail),
    ].join("\n"),
  };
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
  return {
    subject: `${d.circleName} isn't meeting on ${when.split(",")[0]}`,
    text: [
      `Hi ${firstName(d.name)},`,
      "",
      `We're sorry: ${d.circleName}'s gathering on ${when} isn't going ahead. We'd love to see you at the next one, which you can sign up for at ${d.siteUrl}.`,
      ...signOff(d.concernEmail),
    ].join("\n"),
  };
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
  const lines = d.guests.map(
    (g) =>
      `- ${g.name} (${g.badge}${g.broughtBy ? `, brought by ${g.broughtBy}` : ""})`,
  );
  const firstTimers = d.guests.filter((g) => g.badge === "first time").length;
  return {
    subject: `${d.guests.length} coming to ${d.circleName} on ${when.split(",")[0]}`,
    text: [
      `${d.guests.length} ${d.guests.length === 1 ? "person is" : "people are"} coming on ${when}${firstTimers ? `, ${firstTimers} for the first time` : ""}. They've just been sent the location.`,
      "",
      ...(lines.length ? lines : ["Nobody yet."]),
      ...(d.waitlist ? ["", `${d.waitlist} on the waitlist.`] : []),
      ...(d.pending
        ? [
            "",
            `${d.pending} waiting for your yes. They won't get the location until you approve them.`,
          ]
        : []),
      "",
      `Your roster: ${d.rosterUrl}`,
    ].join("\n"),
  };
}
