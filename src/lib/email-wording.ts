// The words of the emails guests get, which HQ can change in Sanity (Studio →
// Email wording). An empty field there uses the standard wording here, so a
// blank field never breaks an email. Only the words are editable: the address,
// links, buttons and sign-off stay in code (guest-emails.ts), so an email
// can't lose its cancel link or its address.
//
// A message is paragraphs, split by a blank line. Filled in where they fit:
// {name} (first name), {date} (e.g. Friday 11 December), {when} (with the
// time), {weekday} (e.g. Friday), {circle}, {pairNames}, {city}, {was} (a
// moved date's old time), and in hosts' emails {chairs} and {guests} (e.g.
// "9 people are").

export const EMAIL_WORDING = {
  /** Who guest emails are signed by, under "With love,". */
  signature: "The team at Where Grace Abounds",

  seatedSubject: "Your seat for {date}",
  seatedHeading: "There's a chair for you",
  seatedMessage:
    "There's a chair for you at a secret cosy location on {when}. Your hosts for the evening are {pairNames}, and they're looking forward to meeting you.\n\nWe'll email you the location two days before.",

  waitlistedSubject: "You're on the waitlist for {date}",
  waitlistedHeading: "You're on the waitlist",
  waitlistedMessage:
    "The evening on {when} is full, so you're on the waitlist. If a chair opens up, it's yours, and we'll email you straight away.",

  pendingSubject: "Thank you for asking to come on {date}",
  pendingHeading: "Thank you for asking",
  pendingMessage:
    "Thank you for asking to join us on {when}. {pairNames}, your hosts for the evening, like to welcome each new guest themselves. We'll email you as soon as they have.",

  promotedSubject: "A chair is yours for {date}",
  promotedHeading: "A chair is yours",
  promotedMessage:
    "Good news: there's now a chair for you at a secret cosy location on {when}.\n\nYour hosts for the evening are {pairNames}.",

  stillComingSubject: "Still coming on {date}?",
  stillComingHeading: "Still coming?",
  stillComingMessage:
    "You have a chair on {when}, and we hope you can still come.\n\nIf you can't, please let us know, so someone else can have your chair. If you're coming, there's nothing to do: we'll email you the location two days before.",

  addressSubject: "Where we're meeting on {weekday}",
  addressHeading: "Here's where we're meeting",
  addressMessage: "Here's where we're meeting on {when}:",

  movedSubject: "Your gathering has moved to {date}",
  movedHeading: "A change of date",
  movedMessage:
    "Your gathering has moved from {was} to {when}. Your place is kept.",

  skippedSubject: "The gathering on {date} isn't going ahead",
  skippedHeading: "This one isn't going ahead",
  skippedMessage:
    "We're sorry: the gathering on {when} isn't going ahead. We'd love to see you at the next one.",

  declinedSubject: "About {date}",
  declinedHeading: "Not this time",
  declinedMessage:
    "Thank you for wanting to join us on {when}. There isn't a place this time, but we'd love to see you at a future gathering.",

  hostDateSubject: "An evening at your home on {date}",
  hostDateHeading: "Thank you for opening your home",
  hostDateMessage:
    "{pairNames} have set an evening at your home on {when}, for up to {chairs} guests. Thank you.\n\n{pairNames} lead the evening and look after the room. As host, you look after the door and everyone's physical safety.\n\nAt the door: welcome people in. Our evenings are a sober space, so if someone arrives drunk or under the influence, meet them with one of {pairNames}, explain kindly, and help them get home safely, for example by calling a cab.\n\nIf someone is struggling: you may be asked to step aside with one of {pairNames} and them, somewhere calm like the kitchen, with a glass of water.\n\nIn an emergency, you lead the practical side. Ask one person by name to call 999 and another to wait outside for the ambulance. If anyone becomes aggressive, keep your distance and call 999 straight away. A card by the door with your full address and postcode helps anyone calling.\n\nGuests are sent the address two days before, and we'll email you then with who's coming.",

  hostBriefSubject: "Who's coming on {weekday}",
  hostBriefHeading: "Who's coming",
  hostBriefMessage:
    "{guests} coming on {when}.\n\n{pairNames} will arrive 15 minutes early and bring the evening to a close on time. You're at the door, keeping it a sober space, and you lead the practical side if anyone ever needs 999. If you haven't yet, put a card by the door with your full address and postcode.\n\nIf anything difficult happens, stay with {pairNames} for ten minutes afterwards to talk it through and pray together.",

  hostThanksSubject: "Thank you for last night",
  hostThanksHeading: "Thank you",
  hostThanksMessage:
    "Thank you for opening your home last night. Evenings like this happen because of people like you.\n\nHow are you feeling about hosting again? Resting for a while is just as good an answer.",

  interestSubject: "We'll let you know when there's a seat near you",
  interestHeading: "We'll let you know",
  interestMessage:
    "There isn't a Where Grace Abounds gathering in {city} yet. We've noted you'd like one, and we'll email you when a Circle starts near you.\n\nIf you'd like to start one yourself, reply to this email and we'll be in touch.",
} as const;

export type EmailWordingKey = keyof typeof EMAIL_WORDING;
export type EmailWording = Record<EmailWordingKey, string>;

/** The emails HQ can reword, in the order the Studio and previews show them. */
export const EDITABLE_EMAILS = [
  ["seated", "Seat confirmed"],
  ["waitlisted", "On the waitlist"],
  ["pending", "Waiting for the Pair's yes"],
  ["promoted", "A chair opened up"],
  ["stillComing", "Still coming? A week before"],
  ["address", "The address, two days before"],
  ["moved", "Date moved"],
  ["skipped", "Date skipped"],
  ["declined", "Not this time"],
  ["interest", "No Circle in their city yet"],
  ["hostDate", "To the host: a date at their home"],
  ["hostBrief", "To the host: two days before"],
  ["hostThanks", "To the host: the morning after"],
] as const;

/** The standard wording with any non-empty Sanity fields on top. */
export function emailWording(
  overrides: Partial<Record<string, string | null | undefined>> = {},
): EmailWording {
  const wording = { ...EMAIL_WORDING } as EmailWording;
  for (const key of Object.keys(EMAIL_WORDING) as EmailWordingKey[]) {
    const value = overrides[key]?.trim();
    if (value) wording[key] = value;
  }
  return wording;
}
