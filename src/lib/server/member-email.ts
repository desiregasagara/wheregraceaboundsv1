// Moving someone's sign-in to a new email address: HQ for anyone on a
// Circle's team (a new address, a typo), and a commissioning Pair for the
// invitation they sent, while the new Circle still waits for its Pair to sign
// in (growth.ts, fixInvite).
//
// Sign-in proves someone owns an email, and circle_members decides what that
// email may open, so changing the address there is all it takes: the Pair's
// emails, replies and the "who's coming" email follow by themselves. The new
// address hasn't been proven yet, so it counts as not signed in until it is.
//
// What could go wrong, and what's done about it:
// - Someone asks HQ to move a Pair's sign-in to an address they control (to
//   take over a Circle). The old address is told, if it was ever used, so the
//   real person can say so; and it's signed out of every browser at once.
// - The new address is already on the same Circle's team (they had two). The
//   two become one, keeping the larger role.
// - A typo'd address that was never used isn't emailed: it may be a stranger's.

import { dbTime } from "../time";
import { audit, problem, type Problem } from "./audit";
import { looksLikeEmail, normalizeEmail, signInUrl } from "./auth";
import { render } from "./email-layout";
import { deliver, type Deps } from "./places";

/** "jo.smith@gmail.com" -> "j•••@gmail.com", to show an address without giving it away. */
export function maskEmail(email: string) {
  const [local = "", domain = ""] = email.split("@");
  return `${local.slice(0, 1)}•••@${domain}`;
}

type Row = {
  circleId: string;
  name: string;
  slug: string;
  role: "pair" | "apprentice";
  acceptedAt: string | null;
};

/**
 * Moves an email's place on Circles' teams to a new address: every Circle, or
 * just one (circleId). Unless `quiet`, the new address is emailed a link to
 * sign in, and the old one told if it had ever been used. Moving it everywhere
 * also signs the old address out of every browser.
 */
export async function moveMemberEmail(
  deps: Deps,
  input: { from: string; to: string; circleId?: string | null },
  actor: string,
  options: { quiet?: boolean } = {},
): Promise<{ ok: true; circles: string[]; signedOut: number } | Problem> {
  const { db } = deps;
  const from = normalizeEmail(input.from);
  const to = normalizeEmail(input.to);
  const scope = input.circleId ?? null;
  if (!looksLikeEmail(to)) return problem("Please give the new email address.");
  if (from === to) return problem("That's the address they have already.");

  const { results: rows } = await db
    .prepare(
      `SELECT m.circle_id AS circleId, c.name, c.slug, m.role, m.accepted_at AS acceptedAt
         FROM circle_members m JOIN circles c ON c.id = m.circle_id
        WHERE m.email = ?1 AND (?2 IS NULL OR m.circle_id = ?2)
        ORDER BY c.name`,
    )
    .bind(from, scope)
    .all<Row>();
  if (!rows.length) return problem("They aren't on that Circle's team.");

  // One batch, so a half-moved team can't happen.
  const results = await db.batch([
    // Where the new address is on the team already, it keeps the larger role...
    db
      .prepare(
        `UPDATE circle_members SET role = 'pair'
          WHERE email = ?2 AND circle_id IN (
            SELECT circle_id FROM circle_members
             WHERE email = ?1 AND role = 'pair' AND (?3 IS NULL OR circle_id = ?3))`,
      )
      .bind(from, to, scope),
    // ...and the old one goes.
    db
      .prepare(
        `DELETE FROM circle_members
          WHERE email = ?1 AND (?3 IS NULL OR circle_id = ?3)
            AND circle_id IN (SELECT circle_id FROM circle_members WHERE email = ?2)`,
      )
      .bind(from, to, scope),
    db
      .prepare(
        `UPDATE circle_members
            SET email = ?2, accepted_at = NULL,
                person_id = COALESCE((SELECT id FROM people WHERE email = ?2), person_id)
          WHERE email = ?1 AND (?3 IS NULL OR circle_id = ?3)`,
      )
      .bind(from, to, scope),
    ...(scope
      ? []
      : [
          db.prepare("DELETE FROM sessions WHERE email = ?").bind(from),
          db
            .prepare(
              "UPDATE login_tokens SET used_at = ? WHERE email = ? AND used_at IS NULL",
            )
            .bind(dbTime(deps.now), from),
        ]),
  ]);
  const signedOut = scope ? 0 : (results[3]?.meta.changes ?? 0);

  const names = rows.map((r) => r.name);
  const list = names.join(", ");
  if (!options.quiet) {
    deps.later(
      deliver(
        deps,
        "member_email_changed",
        {
          to,
          replyTo: actor,
          ...render({
            subject: `Sign in to ${list} with this address`,
            heading: "Your sign-in has moved here",
            blocks: [
              {
                p: `From now on, sign in to ${list} with this address: ${to}.`,
              },
              { button: "Sign in", url: signInUrl(deps.siteUrl, to) },
              { p: "Reply to this email if you weren't expecting it." },
            ],
          }),
        },
        null,
      ),
    );
    if (rows.some((r) => r.acceptedAt)) {
      deps.later(
        deliver(
          deps,
          "member_email_moved",
          {
            to: from,
            replyTo: actor,
            ...render({
              subject: "Your sign-in to Where Grace Abounds has moved",
              heading: "Your sign-in has moved",
              blocks: [
                {
                  p: `Your sign-in to ${list} has moved to a new address, ${maskEmail(to)}. This address can no longer sign in there${scope ? "" : ", and it's been signed out"}.`,
                },
                {
                  p: "If you didn't ask for this, please reply to this email straight away.",
                },
              ],
            }),
          },
          null,
        ),
      );
    }
  }
  for (const r of rows) {
    await audit(db, actor, "member.email_changed", r.circleId, to, {
      from,
      role: r.role,
    });
  }
  return { ok: true, circles: names, signedOut };
}
