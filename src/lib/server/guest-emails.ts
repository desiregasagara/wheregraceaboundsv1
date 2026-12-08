// The wording of every email the site sends to guests and Pairs, in one place.
// Plain text: it reads well everywhere and rarely lands in spam.

import { describeLocal } from "../time";

export type AddressEmailData = {
  name: string;
  startsAt: string;
  timeZone: string;
  address: string;
  arrivalNotes: string | null;
  hostName: string | null;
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
      `There's a chair for you at ${d.circleName} on ${when}. ${d.pairNames} are looking forward to meeting you.`,
      "",
      "The gathering is in someone's home, so we'll email you the address 48 hours before.",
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
      `Thank you for asking to join ${d.circleName} on ${when}. It meets in a home, so ${d.pairNames} like to say yes to each new face themselves. We'll email you as soon as they have.`,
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
      d.addressFollows
        ? "The address follows in a separate email shortly."
        : "The gathering is in someone's home, so we'll email you the address 48 hours before.",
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

/** The email 48 hours before a gathering, with the address. */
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
    data.hostName
      ? `${data.hostName} is hosting, with ${data.pairNames}.`
      : `Your hosts are ${data.pairNames}.`,
    ...(data.pairPhone
      ? [`If you need anything on the night, call or text ${data.pairPhone}.`]
      : []),
    "Please keep the address to yourself: it's someone's home.",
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
    subject: `The address for ${weekday}'s gathering`,
    text: lines.join("\n"),
  };
}
