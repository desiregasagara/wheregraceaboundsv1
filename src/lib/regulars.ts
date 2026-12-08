// Who counts as a regular, for wording. The rule itself is the database's
// attendance view (migrations/0005_regulars.sql): keep the two in step.
export const REGULARS = {
  /** Gathering nights they must have come to... */
  times: 3,
  /** ...out of the city's latest nights. */
  ofLast: 10,
} as const;
