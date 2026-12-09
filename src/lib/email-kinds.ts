// What each kind of email in the log is, in words, for HQ's email log.
export const EMAIL_KINDS: Record<string, string> = {
  seated: "Seat confirmed",
  waitlisted: "On the waitlist",
  pending: "Waiting for the Pair's yes",
  promoted: "A chair opened up",
  still_coming: "Still coming? A week before",
  address: "The address, two days before",
  moved: "Date moved",
  skipped: "Date skipped",
  declined: "Not this time",
  interest: "No Circle in their city yet",
  pair_digest: "To the Pair: two days before",
  pair_approval: "To the Pair: a newcomer to say yes to",
  pair_cancellation: "To the Pair: someone can't come",
  pair_message: "From the Pair",
  pair_bounce: "To the Pair: a guest's email bounced",
  apprentice_invite: "Invited to apprentice",
  host_invite: "Invited to host",
  commissioned: "Commissioned as a Pair",
  host_date: "To the host: a date at their home",
  host_brief: "To the host: two days before",
  host_thanks: "To the host: the morning after",
  sign_in: "Sign-in link",
  hq_alert: "Alert to HQ",
};

export const kindLabel = (kind: string) => EMAIL_KINDS[kind] ?? kind;
