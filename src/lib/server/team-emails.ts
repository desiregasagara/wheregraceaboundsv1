// The emails to Pairs and their teams, whose words HQ can change in Sanity
// (Studio → Email wording, src/lib/email-wording.ts): inviting a new Pair, an
// apprentice, a host or someone added to a team; an invitation bouncing; and
// walking with a new Circle (reminders, notes and release). Each is built from
// its data and the wording, with no database, so the senders and HQ's
// previews (email-previews.ts) are the same. Buttons, links, safety contacts
// and sign-offs stay here, so an email can't lose them.

import { EMAIL_WORDING, type EmailWording } from "../email-wording";
import { fill } from "../rsvp-wording";
import { render, TEAM, type Block, type RenderedEmail } from "./email-layout";

type Values = Partial<Record<string, string>>;

/** An editable message as paragraphs, filled in. */
const message = (template: string, values: Values): Block[] =>
  fill(template, values)
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => ({ p }));

const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;

/** How getting in works, for the foot of an invitation: no password. */
export const noPassword = (email: string) =>
  `To get in, we'll email a link to ${email}: there's no password to remember.`;

/** A Circle's Pair signing an email themselves. */
const pairSignOff = (circle: { pairNames: string; name: string }): Block => ({
  p: `${circle.pairNames}\n${circle.name}, Where Grace Abounds`,
});

const teamName = TEAM.replace(/^The team/, "the team");

/**
 * To a new Pair: sent out by a Pair (mentor), or started by HQ (no mentor).
 * Reads as a simple invitation to a good thing, from people they know.
 */
export function newPairEmail(
  d: {
    to: string;
    circle: string;
    pairNames: string;
    city: string;
    mentor: string | null;
    url: string;
  },
  w: EmailWording = EMAIL_WORDING,
): RenderedEmail {
  const [subject, heading, body, after] = d.mentor
    ? [w.newPairSubject, w.newPairHeading, w.newPairMessage, w.newPairAfter]
    : [
        w.startedByHqSubject,
        w.startedByHqHeading,
        w.startedByHqMessage,
        w.startedByHqAfter,
      ];
  const v = {
    circle: d.circle,
    pairNames: d.pairNames,
    city: d.city,
    mentor: d.mentor ?? "We",
  };
  return render({
    personal: true,
    subject: fill(subject, v),
    preheader: d.mentor
      ? `${d.mentor} are sending you out to lead a new Circle in ${d.city}.`
      : `A new Circle in ${d.city}, for you to lead.`,
    heading: fill(heading, v),
    blocks: [
      { p: `Dear ${d.pairNames},` },
      ...message(body, v),
      { button: `Open ${d.circle}`, url: d.url },
      ...message(after, v),
      { small: noPassword(d.to) },
      {
        signOff: "With love,",
        by: d.mentor ? `${d.mentor}, and ${teamName}` : TEAM,
      },
    ],
  });
}

/** To a regular, from the Circle's Pair: would they apprentice with them? */
export function apprenticeEmail(
  d: {
    to: string;
    name: string;
    circle: { name: string; pairNames: string };
    url: string;
  },
  w: EmailWording = EMAIL_WORDING,
): RenderedEmail {
  const v = { name: firstName(d.name), circle: d.circle.name };
  return render({
    personal: true,
    subject: fill(w.apprenticeSubject, v),
    preheader: "We'd love you to be an apprentice with us.",
    heading: fill(w.apprenticeHeading, v),
    blocks: [
      { p: `Hi ${firstName(d.name)},` },
      ...message(w.apprenticeMessage, v),
      { button: `Open ${d.circle.name}`, url: d.url },
      ...message(w.apprenticeAfter, v),
      { small: noPassword(d.to) },
      pairSignOff(d.circle),
    ],
  });
}

/** To a regular, from the Circle's Pair: would they host a gathering? */
export function hostInviteEmail(
  d: { name: string; circle: { name: string; pairNames: string } },
  w: EmailWording = EMAIL_WORDING,
): RenderedEmail {
  const v = { name: firstName(d.name), circle: d.circle.name };
  return render({
    personal: true,
    subject: fill(w.hostInviteSubject, v),
    heading: fill(w.hostInviteHeading, v),
    blocks: [
      { p: `Hi ${firstName(d.name)},` },
      ...message(w.hostInviteMessage, v),
      pairSignOff(d.circle),
    ],
  });
}

/** To someone added to a Circle's team (not a new Pair: newPairEmail). */
export function teamAddedEmail(
  d: {
    to: string;
    name: string | null;
    circle: string;
    city: string;
    role: "pair" | "apprentice";
    url: string;
  },
  w: EmailWording = EMAIL_WORDING,
): RenderedEmail {
  const v = {
    circle: d.circle,
    city: d.city,
    role: d.role === "pair" ? "one of its Pair" : "an apprentice",
    ...(d.name && { name: firstName(d.name) }),
  };
  return render({
    subject: fill(w.teamAddedSubject, v),
    preheader: `You're now ${v.role} at ${d.circle}, in ${d.city}.`,
    heading: fill(w.teamAddedHeading, v),
    blocks: [
      { p: d.name ? `Hi ${firstName(d.name)},` : "Hello," },
      ...message(w.teamAddedMessage, v),
      { button: `Open ${d.circle}`, url: d.url },
      ...message(w.teamAddedAfter, v),
      { small: noPassword(d.to) },
    ],
  });
}

/** To whoever sent an invitation that bounced, with the Team page. */
export function inviteBounceEmail(
  d: { invited: string; circle: string; teamUrl: string },
  w: EmailWording = EMAIL_WORDING,
): RenderedEmail {
  const v = { invited: d.invited, circle: d.circle };
  return render({
    subject: fill(w.inviteBounceSubject, v),
    heading: fill(w.inviteBounceHeading, v),
    blocks: [
      ...message(w.inviteBounceMessage, v),
      { button: "Open its Team page", url: d.teamUrl },
    ],
  });
}

/** To a released Circle's Pair: they lead on their own now. */
export function releasedEmail(
  d: {
    circle: string;
    why: string;
    mentor: { pairNames: string; emails: string[] } | null;
    teamUrl: string;
    concernEmail: string;
  },
  w: EmailWording = EMAIL_WORDING,
): RenderedEmail {
  const v = {
    circle: d.circle,
    why: d.why,
    mentor: d.mentor?.pairNames ?? "we at HQ",
    mentorEmails: d.mentor?.emails.join(", ") ?? d.concernEmail,
  };
  return render({
    subject: fill(w.releasedSubject, v),
    heading: fill(w.releasedHeading, v),
    blocks: [
      ...message(w.releasedMessage, v),
      { button: "Open your Team page", url: d.teamUrl },
      ...(d.mentor
        ? message(w.releasedAfter, v)
        : [
            {
              small: `If you're ever worried about someone's safety, tell HQ straight away: ${d.concernEmail}.`,
            },
          ]),
    ],
  });
}

/** To the Mentor Pair of a Circle that's been released. */
export function releasedMentorEmail(
  d: { circle: string; pairNames: string; why: string; growUrl: string },
  w: EmailWording = EMAIL_WORDING,
): RenderedEmail {
  const v = { circle: d.circle, pairNames: d.pairNames, why: d.why };
  return render({
    subject: fill(w.releasedMentorSubject, v),
    heading: fill(w.releasedMentorHeading, v),
    blocks: [
      ...message(w.releasedMentorMessage, v),
      { button: "Open Making disciples", url: d.growUrl },
    ],
  });
}

/** To a Mentor Pair, before the Circle they walk with is released. */
export function walkEndingEmail(
  d: {
    circle: string;
    pairNames: string;
    ending: string;
    months: number;
    teamUrl: string;
  },
  w: EmailWording = EMAIL_WORDING,
): RenderedEmail {
  const v = {
    circle: d.circle,
    pairNames: d.pairNames,
    ending: d.ending,
    months: String(d.months),
  };
  return render({
    subject: fill(w.walkEndingSubject, v),
    heading: fill(w.walkEndingHeading, v),
    blocks: [
      ...message(w.walkEndingMessage, v),
      { button: "Open its Team page", url: d.teamUrl },
    ],
  });
}

export type SignKey = "not-signed-in" | "no-date" | "quiet" | "filling";

/** A warning sign, in words. */
export const signText = (
  key: SignKey,
  v: { circle: string; pairNames: string },
  w: EmailWording = EMAIL_WORDING,
) =>
  fill(
    {
      "not-signed-in": w.walkSignNotSignedIn,
      "no-date": w.walkSignNoDate,
      quiet: w.walkSignQuiet,
      filling: w.walkSignFilling,
    }[key],
    v,
  );

/** To a Mentor Pair: new warning signs at a Circle they walk with. */
export function walkSignEmail(
  d: {
    circle: string;
    pairNames: string;
    signs: SignKey[];
    circleUrl: string;
    concernEmail: string;
  },
  w: EmailWording = EMAIL_WORDING,
): RenderedEmail {
  const v = { circle: d.circle, pairNames: d.pairNames };
  return render({
    subject: fill(w.walkSignSubject, v),
    heading: fill(w.walkSignHeading, v),
    blocks: [
      ...d.signs.flatMap((s) => message(signText(s, v, w), v)),
      { button: `Open ${d.circle}`, url: d.circleUrl },
      {
        small: `You're told as ${d.circle}'s Mentor Pair. If it's ever about someone's safety, bring HQ in too: ${d.concernEmail}.`,
      },
    ],
  });
}
