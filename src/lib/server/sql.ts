// SQL fragments used by more than one query, so they can't drift apart.

/**
 * A Circle's Pair's emails, comma-separated (or NULL), for a SELECT list.
 * `circle` is the alias (or table name) of the Circle in the query.
 */
export const pairEmailsOf = (circle = "c") =>
  `(SELECT group_concat(m.email) FROM circle_members m
     WHERE m.circle_id = ${circle}.id AND m.role = 'pair')`;
