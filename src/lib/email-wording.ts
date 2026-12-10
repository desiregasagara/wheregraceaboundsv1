// The words of the emails the site sends (to guests, hosts, and Pairs and
// their teams), which HQ can change in Sanity (Studio → Email wording). An
// empty field there uses the standard wording here, so a blank field never
// breaks an email. Only the words are editable: the address, links, buttons,
// safety contacts and sign-off stay in code (guest-emails.ts, host-emails.ts,
// team-emails.ts), so an email can't lose its cancel link or its address.
// Sign-in links, email-address changes and HQ's alerts stay in code: they're
// about security, and must say exactly what happened.
//
// A message is paragraphs, split by a blank line. Filled in where they fit:
// {name} (first name), {date} (e.g. Friday 11 December), {when} (with the
// time), {weekday} (e.g. Friday), {circle}, {pairNames}, {city}, {was} (a
// moved date's old time), and in hosts' emails {chairs} and {guests} (e.g.
// "9 people are"). In Pairs' and teams' emails: {mentor} (the Mentor Pair's
// names), {mentorEmails}, {role} ("one of its Pair" or "an apprentice"),
// {why} (why a Circle was released), {ending} (when walking with it ends),
// {months} (how much longer it can be walked with) and {invited} (an email
// address an invitation went to). In the thank-you: {evening} ("last night"
// the morning after, or "on Friday" if it's sent later).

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

  addressChangedSubject: "A change of place for {weekday}",
  addressChangedHeading: "We're meeting somewhere new",
  addressChangedMessage:
    "We're sorry for the late change: because of unforeseen circumstances, we're now meeting somewhere else on {when}. Your seat is kept. Here's the new location:",

  movedSubject: "Your gathering has moved to {date}",
  movedHeading: "A change of date",
  movedMessage:
    "Your gathering has moved from {was} to {when}. Your place is kept.",

  skippedSubject: "The gathering on {date} isn't going ahead",
  skippedHeading: "This one isn't going ahead",
  skippedMessage:
    "We're sorry: the gathering on {when} isn't going ahead. We'd love to see you at the next one.",

  thanksSubject: "Thank you for coming {evening}",
  thanksHeading: "Thank you for coming",
  thanksMessage:
    "It was a gift to have you with us {evening}. Thank you for being part of it.\n\nWe hope it was a place of rest and welcome for you. There's always a chair for you, whenever you'd like to come again, and friends are welcome too.",
  thanksPhotos: "Here are some photos from the evening, to remember it by:",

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

  newPairSubject: "{circle} is ready for you",
  newPairHeading: "{circle} is ready for you",
  newPairMessage:
    "{mentor} are sending you out to lead a new Circle in {city}: {circle}. We're so glad you've said yes.\n\nIt's a simple, good thing: an open room, a warm welcome, and an evening together. Getting ready takes just a few minutes. Choose where and when you'll meet, then share your invite link with a few people you'd love to see there.",
  newPairAfter:
    "You won't be doing this on your own. {mentor} will walk with you through your first gatherings; just reply to this email to reach them, about anything.",

  startedByHqSubject: "{circle} is ready for you",
  startedByHqHeading: "{circle} is ready for you",
  startedByHqMessage:
    "We'd love you to lead a new Circle in {city}: {circle}. We're so glad you've said yes.\n\nIt's a simple, good thing: an open room, a warm welcome, and an evening together. Getting ready takes just a few minutes. Choose where and when you'll meet, then share your invite link with a few people you'd love to see there.",
  startedByHqAfter:
    "You won't be doing this on your own: we'll walk with you through your first gatherings. Just reply to this email to reach us, about anything.",

  apprenticeSubject: "Would you journey with us at {circle}?",
  apprenticeHeading: "Would you journey with us?",
  apprenticeMessage:
    "We've loved having you at {circle}, and we'd love you to be an apprentice with us: to help us host our evenings, side by side, and learn what it takes to lead one yourself, one day.\n\nThere's nothing to prepare. You'll be able to see who's coming and what's next, and lend a hand, from your phone.",
  apprenticeAfter:
    "No pressure at all: if you'd like to talk it over first, just reply.",

  hostInviteSubject: "Would you host a gathering?",
  hostInviteHeading: "Would you host a gathering?",
  hostInviteMessage:
    "It's been such a joy having you at {circle}. Would you consider hosting one of our gatherings? We'd look after the evening; you'd offer the space.\n\nJust reply to this email, and we'll talk it through.",

  teamAddedSubject: "Welcome to the team at {circle}",
  teamAddedHeading: "Welcome to the team at {circle}",
  teamAddedMessage:
    "You're now {role} at {circle}, in {city}. We're so glad to have you.\n\nYou'll be able to see who's coming and what's next, and lend a hand, from your phone.",
  teamAddedAfter: "Not expecting this, or have a question? Just reply.",

  inviteBounceSubject: "Your invitation to {invited} didn't arrive",
  inviteBounceHeading: "That invitation didn't arrive",
  inviteBounceMessage:
    "Your invitation for {invited} to {circle} bounced, so they can't get in yet. The address may have a typo, or be one they no longer use.\n\nYou can correct it, or send it again, on its Team page.",

  releasedSubject: "{circle} is yours to lead now",
  releasedHeading: "You're leading on your own now",
  releasedMessage:
    "{why}, so {mentor} are no longer walking with you. You've found your feet: thank you for leading so faithfully.\n\nFrom now on you look after who leads {circle} yourselves, on its Team page: adding one of the Pair or an apprentice, or correcting someone's email.",
  releasedAfter:
    "{mentor} are still there to ask about anything, and the people to tell straight away if you're ever worried about someone's safety: {mentorEmails}.",

  releasedMentorSubject: "You're no longer walking with {circle}",
  releasedMentorHeading: "{circle} has been released",
  releasedMentorMessage:
    "{why}, so you're no longer walking with {pairNames} as their Mentor Pair. They look after their own team now, and can still ask you anything.\n\nYou'll keep seeing how {circle} is doing on your Making disciples page. If they need you longer, HQ can walk with them again.",

  walkEndingSubject: "Your time as {circle}'s Mentor Pair is nearly done",
  walkEndingHeading: "{circle} is nearly on its own",
  walkEndingMessage:
    "You'll stop walking with {pairNames} of {circle} {ending}.\n\nIf they're ready, there's nothing to do: you'll both be told, and they'll look after their own team from then. If they need you longer, you can walk with them {months} months more on its Team page.",

  walkSignSubject: "How {circle} is doing",
  walkSignHeading: "A note about {circle}",
  walkSignNotSignedIn:
    "{pairNames} haven't signed in yet, more than a week after you commissioned them. Their invitation may not have reached them: on its Team page you can see, correct their email, or send it again.",
  walkSignNoDate:
    "{circle} hasn't opened a date yet. It may be worth asking {pairNames} how they're getting on.",
  walkSignQuiet:
    "{circle} has no date open, and hasn't met for a few weeks. It may be worth asking {pairNames} how they are.",
  walkSignFilling:
    "{circle} has been full three times running. One of its regulars or apprentices may be ready to lead: worth talking over with {pairNames}.",

  interestSubject: "We'll let you know when there's a seat near you",
  interestHeading: "We'll let you know",
  interestMessage:
    "There isn't a Where Grace Abounds gathering in {city} yet. We've noted you'd like one, and we'll email you when a Circle starts near you.\n\nIf you'd like to start one yourself, reply to this email and we'll be in touch.",

  updatesSubject: "One tap to stay in the loop",
  updatesHeading: "Stay in the loop",
  updatesMessage:
    "You asked to hear from Where Grace Abounds now and then. Tap below and we'll keep you posted with news from the community.\n\nWe'll only add you once you tap, and every email has a link to step away whenever you like.",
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
  ["addressChanged", "A change of place, after the address went out"],
  ["moved", "Date moved"],
  ["skipped", "Date skipped"],
  ["declined", "Not this time"],
  ["thanks", "Thank you for coming, the morning after"],
  ["interest", "No Circle in their city yet"],
  ["updates", "Updates only: confirm the mailing list"],
  ["hostDate", "To the host: a date at their home"],
  ["hostBrief", "To the host: two days before"],
  ["hostThanks", "To the host: the morning after"],
  ["newPair", "To a new Pair: sent out by a Pair"],
  ["startedByHq", "To a new Pair: started by HQ"],
  ["apprentice", "Invited to apprentice"],
  ["hostInvite", "Invited to host"],
  ["teamAdded", "Added to a Circle's team"],
  ["inviteBounce", "To whoever invited them: it bounced"],
  ["released", "To a new Pair: released"],
  ["releasedMentor", "To a Mentor Pair: their Circle released"],
  ["walkEnding", "To a Mentor Pair: walking with nearly done"],
  ["walkSign", "To a Mentor Pair: a note about their Circle"],
] as const;

/** The parts of each email HQ can reword: Subject, Heading, Message unless said. */
const PARTS: Partial<Record<string, readonly string[]>> = {
  newPair: ["Subject", "Heading", "Message", "After"],
  startedByHq: ["Subject", "Heading", "Message", "After"],
  apprentice: ["Subject", "Heading", "Message", "After"],
  teamAdded: ["Subject", "Heading", "Message", "After"],
  released: ["Subject", "Heading", "Message", "After"],
  thanks: ["Subject", "Heading", "Message", "Photos"],
  walkSign: ["Subject", "Heading", "NotSignedIn", "NoDate", "Quiet", "Filling"],
};
export const partsOf = (email: string) =>
  PARTS[email] ?? ["Subject", "Heading", "Message"];

/**
 * What each part is called in the Studio (studio/schemaTypes/emailWording.ts).
 * @public
 */
export const PART_TITLES: Record<string, string> = {
  Subject: "Subject",
  Heading: "Heading",
  Message: "Message",
  After: "After the button",
  Photos: "Before the photos link (only when the Pair has added one)",
  NotSignedIn: "If its Pair haven't signed in after a week",
  NoDate: "If it hasn't opened a date yet",
  Quiet: "If it has no date open and hasn't met for a few weeks",
  Filling: "If it's been full three times running",
};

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
