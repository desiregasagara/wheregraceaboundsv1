// The wording guests see around RSVPs: after the homepage form, on share and
// friend links, and when cancelling. Editors can change any of it in Sanity
// (Studio → RSVP wording); an empty field there uses the standard wording here,
// so a blank field never breaks the site. The Studio shows these as hints.
//
// {name}, {date} (e.g. "Friday 11 December"), {when} (the date and time),
// {where} (the Circle's area, e.g. "Romsey", or else the city), {circle},
// {city}, {pairNames}, {inviter} and {dates} (the dates someone already holds)
// are filled in.

export const RSVP_WORDING = {
  // The homepage form.
  // Choosing between the next two evenings, on the homepage and share links.
  // Labels say how full an evening is without numbers.
  nightLabel: "Which evening?",
  // What that space says before there's a choice: before a city is typed,
  // when it has one evening coming up, and when it has none yet.
  nightPrompt: "Type your city to see the next evenings.",
  // Beside a suggested city that has a Circle.
  cityHere: "Gathering here",
  nightOnly: "{date}, the next one in {city}.",
  nightNone:
    "There's no gathering in {city} yet. Sign up and we'll let you know when there is.",
  fillingUp: "Filling up",
  fullWaitlist: "Full: join the waitlist",
  keepPostedLabel:
    "Send me the occasional update from the community. You can step away anytime.",

  // What people see once they've asked for a place. Short: the date and time
  // are already on the page, and the email has the details.
  seatedHeading: "There's a chair for you, {name}.",
  seatedText:
    "See you on {date} in {where}. The location stays a secret until two days before, when we'll email it to you.",
  waitlistedHeading: "You're on the waitlist, {name}.",
  waitlistedText:
    "{date} in {where} is full. If a chair opens up, it's yours, and we'll email you straight away.",
  pendingHeading: "Thank you, {name}.",
  pendingText:
    "{pairNames}, your hosts for the evening, like to welcome each new guest themselves. They'll confirm your place for {date}, and we'll email you when they have.",
  interestHeading: "Thank you, {name}.",
  interestText:
    "There's no gathering in {city} yet. We'll email you when there's a seat near you.",
  alreadyHeading: "You already have a chair, {name}.",
  alreadyText:
    "See you on {date} in {where}. Your confirmation email has the details.",
  limitHeading: "You already have two chairs, {name}.",
  limitText:
    "You have places on {dates}. To keep chairs free for others, you can hold two dates at a time. Once one has passed, or if you give one up, you can book another.",
  closedHeading: "Sign-ups have closed.",
  closedText:
    "This gathering isn't taking sign-ups any more. The homepage has the next one.",
  invalidLinkText:
    "This link doesn't work any more. Ask whoever sent it for a new one, or sign up on the homepage.",
  checkFailedText:
    "We couldn't check you're not a robot. Please try again in a moment.",
  checkDetailsText: "Please check your name and email address.",

  // A Circle's share link (/c/<slug>).
  shareHeading: "Join {circle}",
  shareIntro: "{pairNames} would love you to join.",
  shareNoDate:
    "No date is open just now. Leave your details and we'll email you when the next one is.",
  // A friend's link (/g/<gathering>).
  friendHeading: "{inviter} has saved you a chair",
  friendIntro: "Join them at {circle} on {when}.",
  friendLaterIntro:
    "That evening has passed, but there's a chair for you at {circle}'s next one, on {when}.",
  formButton: "Pull up a chair",

  // Cancelling (/cancel).
  cancelHeading: "Can't make it?",
  cancelText:
    "This gives up your place at {circle} on {when}, so someone else can have your chair.",
  cancelButton: "Give up my chair",
  cancelDoneHeading: "Thank you for letting us know.",
  cancelDoneText: "We'll pass your chair on. We hope to see you another time.",
  cancelExpired:
    "This link has been used already, or the place was cancelled. If you need help, reply to any of our emails.",
} as const;

export type RsvpWordingKey = keyof typeof RSVP_WORDING;
export type RsvpWording = Record<RsvpWordingKey, string>;

/** The standard wording with any non-empty Sanity fields on top. */
export function rsvpWording(
  overrides: Partial<Record<string, string | null | undefined>> = {},
): RsvpWording {
  const wording = { ...RSVP_WORDING } as RsvpWording;
  for (const key of Object.keys(RSVP_WORDING) as RsvpWordingKey[]) {
    const value = overrides[key]?.trim();
    if (value) wording[key] = value;
  }
  return wording;
}

/**
 * Fills {placeholders}. Without a name, "{name}" and the comma or space before
 * it are dropped: "Thank you, {name}." becomes "Thank you."
 */
export function fill(
  template: string,
  values: Partial<Record<string, string>>,
): string {
  return template.replace(
    /(,?\s*)\{(\w+)\}/g,
    (match, before: string, key: string) => {
      const value = values[key];
      if (value) return `${before}${value}`;
      return key === "name" ? "" : match.replace(`{${key}}`, "");
    },
  );
}
