// The wording of every email the site sends to guests and Pairs, in one place.
// Each is written as simple content and given the site's look (beige, cream,
// the monogram, the green button) by email-layout.ts, with a plain-text
// version from the same words.

import { EMAIL_WORDING, type EmailWording } from "../email-wording";
import { fill } from "../rsvp-wording";
import { dayOf, describeLocal, localDate } from "../time";
import { paragraphs, render, type Block } from "./email-layout";
import { firstName } from "../text";

type Values = Partial<Record<string, string>>;

/** An editable message (email-wording.ts) as paragraphs, filled in. */
const message = (template: string, values: Values): Block[] =>
  paragraphs(fill(template, values));

/** The values every guest email can use, from its gathering. */
const valuesFor = (d: {
  name: string;
  startsAt: string;
  timeZone: string;
  circleName?: string;
  pairNames?: string;
}): Values => {
  const when = describeLocal(d.startsAt, d.timeZone);
  return {
    name: firstName(d.name),
    when,
    date: dayOf(when),
    weekday: dayOf(when).split(" ")[0]!,
    ...(d.circleName && { circle: d.circleName }),
    ...(d.pairNames && { pairNames: d.pairNames }),
  };
};

type AddressEmailData = {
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

/** The details every guest email about a gathering shares. */
export type PlaceEmailData = {
  name: string;
  startsAt: string;
  timeZone: string;
  circleName: string;
  pairNames: string;
  cancelUrl: string;
  friendUrl: string;
  /** "Add to calendar" links: Google, Outlook, and a file for the rest. */
  calendar: { google: string; outlook: string; other: string };
  /** For someone who ticked "send me updates": the link to say yes. */
  updatesUrl?: string | undefined;
  concernEmail: string;
};

/** The "add to calendar" line: the date and area, never the address. */
const calendarLink = (
  d: PlaceEmailData,
  intro = "Add it to your calendar:",
): Block => ({
  intro,
  links: [
    { label: "Google", url: d.calendar.google },
    { label: "Outlook", url: d.calendar.outlook },
    { label: "Apple and others", url: d.calendar.other },
  ],
});

/** The close of every guest email. */
/** "Yes, send me updates", for someone who ticked the box on the homepage. */
const updatesLink = (url: string | undefined): Block[] =>
  url
    ? [
        {
          p: "One more thing: you asked to hear from us now and then. Tap below and we'll keep you posted with news from the community. We'll only add you once you do.",
        },
        { link: "Yes, keep me posted", url },
      ]
    : [];

const signOff = (
  concernEmail: string,
  closing = "With love,",
  by: string = EMAIL_WORDING.signature,
): Block[] => [
  { signOff: closing, by },
  { small: `Something worrying you? Email ${concernEmail}.` },
];

const day = dayOf;

/** Sent when someone is given a seat. */
export function seatedEmail(
  d: PlaceEmailData,
  w: EmailWording = EMAIL_WORDING,
) {
  const v = valuesFor(d);
  return render({
    subject: fill(w.seatedSubject, v),
    preheader: `${v["when"]}. The location follows two days before.`,
    heading: fill(w.seatedHeading, v),
    blocks: [
      { p: `Hi ${v["name"]},` },
      ...message(w.seatedMessage, v),
      calendarLink(d),
      { p: "Bringing a friend? They can have their own seat with this link." },
      { button: "Bring a friend", url: d.friendUrl },
      {
        link: "Can't come any more? Let us know, so someone else can have your chair.",
        url: d.cancelUrl,
      },
      ...updatesLink(d.updatesUrl),
      ...signOff(d.concernEmail, undefined, w.signature),
    ],
  });
}

/** Sent when the room is full and someone joins the waitlist. */
export function waitlistedEmail(
  d: PlaceEmailData,
  w: EmailWording = EMAIL_WORDING,
) {
  const v = valuesFor(d);
  return render({
    subject: fill(w.waitlistedSubject, v),
    preheader: "If a chair opens up, it's yours.",
    heading: fill(w.waitlistedHeading, v),
    blocks: [
      { p: `Hi ${v["name"]},` },
      ...message(w.waitlistedMessage, v),
      {
        link: "Changed your mind? You can leave the waitlist here.",
        url: d.cancelUrl,
      },
      ...updatesLink(d.updatesUrl),
      ...signOff(d.concernEmail, undefined, w.signature),
    ],
  });
}

/** Sent when the Circle approves first-timers and someone new asks to come. */
export function pendingEmail(
  d: PlaceEmailData,
  w: EmailWording = EMAIL_WORDING,
) {
  const v = valuesFor(d);
  return render({
    subject: fill(w.pendingSubject, v),
    preheader: `${d.pairNames} will be in touch.`,
    heading: fill(w.pendingHeading, v),
    blocks: [
      { p: `Hi ${v["name"]},` },
      ...message(w.pendingMessage, v),
      { link: "Changed your mind? You can withdraw here.", url: d.cancelUrl },
      ...updatesLink(d.updatesUrl),
      ...signOff(d.concernEmail, undefined, w.signature),
    ],
  });
}

/** Sent when someone is moved off the waitlist (or approved by the Pair). */
export function promotedEmail(
  d: PlaceEmailData & { addressFollows: boolean },
  w: EmailWording = EMAIL_WORDING,
) {
  const v = valuesFor(d);
  return render({
    subject: fill(w.promotedSubject, v),
    preheader: `Good news: there's a chair for you on ${v["date"]}.`,
    heading: fill(w.promotedHeading, v),
    blocks: [
      { p: `Hi ${v["name"]},` },
      ...message(w.promotedMessage, v),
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
      ...signOff(d.concernEmail, undefined, w.signature),
    ],
  });
}

/**
 * A week before, to someone who booked more than three weeks ahead: one tap
 * to give up their chair if they can't come (still-coming.ts).
 */
export function stillComingEmail(
  d: PlaceEmailData,
  w: EmailWording = EMAIL_WORDING,
) {
  const v = valuesFor(d);
  return render({
    subject: fill(w.stillComingSubject, v),
    preheader: `${v["when"]}. Can't come? One tap gives your chair to someone else.`,
    heading: fill(w.stillComingHeading, v),
    blocks: [
      { p: `Hi ${v["name"]},` },
      ...message(w.stillComingMessage, v),
      { button: "I can't come any more", url: d.cancelUrl },
      calendarLink(d),
      ...signOff(d.concernEmail, undefined, w.signature),
    ],
  });
}

/** Sent when someone's city has no Circle yet. */
export function interestEmail(
  d: {
    name: string;
    city: string;
    concernEmail: string;
    updatesUrl?: string | undefined;
  },
  w: EmailWording = EMAIL_WORDING,
) {
  const v: Values = { name: firstName(d.name), city: d.city };
  return render({
    subject: fill(w.interestSubject, v),
    preheader: `We've noted you'd like a gathering in ${d.city}.`,
    heading: fill(w.interestHeading, v),
    blocks: [
      { p: `Hi ${v["name"]},` },
      ...message(w.interestMessage, v),
      {
        small:
          "If you'd rather we didn't keep your details, reply and say so, and we'll remove them.",
      },
      ...updatesLink(d.updatesUrl),
      ...signOff(d.concernEmail, undefined, w.signature),
    ],
  });
}

/**
 * Only the mailing list: for someone who ticked "updates" but got no other
 * email (they already had a place, or held their two dates).
 */
export function updatesEmail(
  d: { name: string; updatesUrl: string; concernEmail: string },
  w: EmailWording = EMAIL_WORDING,
) {
  const v: Values = { name: firstName(d.name) };
  return render({
    subject: fill(w.updatesSubject, v),
    preheader: "You asked to hear from us. One tap and it's done.",
    heading: fill(w.updatesHeading, v),
    blocks: [
      { p: `Hi ${v["name"]},` },
      ...message(w.updatesMessage, v),
      { button: "Yes, keep me posted", url: d.updatesUrl },
      {
        small:
          "Didn't ask for this? Just ignore it and you won't hear from us.",
      },
      ...signOff(d.concernEmail, undefined, w.signature),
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
export function addressEmail(
  data: AddressEmailData,
  w: EmailWording = EMAIL_WORDING,
  /** They had the address already, and the place has changed since. */
  changed = false,
) {
  const v = valuesFor(data);
  const [subject, heading, body] = changed
    ? [
        w.addressChangedSubject,
        w.addressChangedHeading,
        w.addressChangedMessage,
      ]
    : [w.addressSubject, w.addressHeading, w.addressMessage];
  return render({
    subject: fill(subject, v),
    preheader: changed
      ? `A new location for ${v["when"]}.`
      : `The location for ${v["when"]}.`,
    heading: fill(heading, v),
    blocks: [
      { p: `Hi ${v["name"]},` },
      ...message(body, v),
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
      ...signOff(data.concernEmail, "See you there,", w.signature),
    ],
  });
}

/** "last night" if it's the day after the evening (where it was), else "on Friday". */
function eveningSince(d: { startsAt: string; timeZone: string; sentAt: Date }) {
  const day = (at: Date) => Date.parse(localDate(at, d.timeZone));
  const days = (day(d.sentAt) - day(new Date(d.startsAt))) / 86_400_000;
  if (days === 1) return "last night";
  return `on ${dayOf(describeLocal(d.startsAt, d.timeZone)).split(" ")[0]}`;
}

/**
 * The morning after, to someone who came: thank you, the evening's photos if
 * the Pair has added a link, and a way to come again (thanks-emails.ts).
 */
export function thanksEmail(
  d: {
    name: string;
    startsAt: string;
    timeZone: string;
    circleName: string;
    pairNames: string;
    photosUrl: string | null;
    againUrl: string;
    concernEmail: string;
    /** When it's sent: "last night" the morning after, else "on Friday". */
    sentAt: Date;
  },
  w: EmailWording = EMAIL_WORDING,
) {
  const v: Values = { ...valuesFor(d), evening: eveningSince(d) };
  return render({
    subject: fill(w.thanksSubject, v),
    preheader: d.photosUrl
      ? "Thank you, with some photos from the evening."
      : `Thank you for coming to ${d.circleName}.`,
    heading: fill(w.thanksHeading, v),
    blocks: [
      { p: `Hi ${v["name"]},` },
      ...message(w.thanksMessage, v),
      ...(d.photosUrl
        ? [
            ...message(w.thanksPhotos, v),
            { button: "See the photos", url: d.photosUrl },
          ]
        : []),
      {
        link: "Choose your next evening",
        url: d.againUrl,
      },
      ...signOff(
        d.concernEmail,
        "With love,",
        `${d.pairNames}, and ${w.signature.replace(/^The team/, "the team")}`,
      ),
    ],
  });
}

/** When the Pair says "not this time" to a first-timer. */
export function declinedEmail(
  d: {
    name: string;
    startsAt: string;
    timeZone: string;
    circleName: string;
    siteUrl: string;
    concernEmail: string;
  },
  w: EmailWording = EMAIL_WORDING,
) {
  const v = valuesFor(d);
  return render({
    subject: fill(w.declinedSubject, v),
    heading: fill(w.declinedHeading, v),
    blocks: [
      { p: `Hi ${v["name"]},` },
      ...message(w.declinedMessage, v),
      { button: "Sign up for another date", url: d.siteUrl },
      ...signOff(d.concernEmail, undefined, w.signature),
    ],
  });
}

/** When the Pair moves a gathering to another date or time. */
export function movedEmail(
  d: PlaceEmailData & { oldStartsAt: string },
  w: EmailWording = EMAIL_WORDING,
) {
  const v: Values = {
    ...valuesFor(d),
    was: describeLocal(d.oldStartsAt, d.timeZone),
  };
  return render({
    subject: fill(w.movedSubject, v),
    heading: fill(w.movedHeading, v),
    blocks: [
      { p: `Hi ${v["name"]},` },
      ...message(w.movedMessage, v),
      calendarLink(d, "Update your calendar:"),
      {
        link: "Can't make the new time? Let us know, so someone else can have your chair.",
        url: d.cancelUrl,
      },
      ...signOff(d.concernEmail, undefined, w.signature),
    ],
  });
}

/** When the Pair skips a date that people had signed up for. */
export function skippedEmail(
  d: {
    name: string;
    startsAt: string;
    timeZone: string;
    circleName: string;
    siteUrl: string;
    concernEmail: string;
  },
  w: EmailWording = EMAIL_WORDING,
) {
  const v = valuesFor(d);
  return render({
    subject: fill(w.skippedSubject, v),
    heading: fill(w.skippedHeading, v),
    blocks: [
      { p: `Hi ${v["name"]},` },
      ...message(w.skippedMessage, v),
      { button: "See the next gathering", url: d.siteUrl },
      ...signOff(d.concernEmail, undefined, w.signature),
    ],
  });
}

type DigestGuest = {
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
