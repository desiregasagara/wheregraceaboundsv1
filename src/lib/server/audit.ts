// What every workspace action shares: an entry in audit_log (who changed
// what, so Pairs managing themselves stays accountable), and the shape of a
// refusal to show the Pair.

export type Problem = { ok: false; problem: string };
export const problem = (text: string): Problem => ({
  ok: false,
  problem: text,
});

export async function audit(
  db: D1Database,
  actor: string,
  action: string,
  circleId: string | null,
  subject: string | number,
  detail?: Record<string, unknown>,
) {
  await db
    .prepare(
      "INSERT INTO audit_log (actor_email, action, circle_id, subject, detail) VALUES (?, ?, ?, ?, ?)",
    )
    .bind(
      actor,
      action,
      circleId,
      String(subject),
      detail ? JSON.stringify(detail) : null,
    )
    .run();
}
