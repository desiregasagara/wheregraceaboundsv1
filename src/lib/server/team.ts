// Who leads a Circle, and changing it: adding one of the Pair or an
// apprentice, changing roles, taking someone off, correcting the email they
// sign in with, and sending an invitation again. Who may do it depends on
// where the Circle is in its discipling (circle-access.ts, managesTeam):
// while it's walked with, the Pair walking with it; once released, its own
// Pair; HQ always. Its Team page (/circle/<slug>/team) and HQ's page for it
// both use these.

import { dbTime } from "../time";
import { audit, problem, type Problem } from "./audit";
import { looksLikeEmail, normalizeEmail, signInUrl } from "./auth";
import { render } from "./email-layout";
import { welcomeNewPair } from "./growth";
import { moveMemberEmail } from "./member-email";
import { deliver, type Deps } from "./places";
import type { Circle } from "./workspace";

/** Emails that invite someone to sign in to a Circle's team. */
export const INVITATION_KINDS = [
  "commissioned",
  "member_added",
  "apprentice_invite",
  "member_email_changed",
] as const;
/** Invitations that can be sent again to one address, per hour. */
export const INVITATIONS_PER_HOUR = 1;

export type TeamMember = {
  email: string;
  name: string | null;
  role: "pair" | "apprentice";
  acceptedAt: string | null;
  invitedBy: string | null;
  /** For someone yet to sign in: their latest invitation, and what became of it. */
  invitedAt: string | null;
  invitationStatus: string | null;
};

/** A Circle's team, Pair first, with how each invitation is going. */
export async function team(
  db: D1Database,
  circle: Pick<Circle, "id">,
): Promise<TeamMember[]> {
  const kinds = INVITATION_KINDS.map(() => "?").join(", ");
  const { results } = await db
    .prepare(
      `SELECT m.email, m.name, m.role, m.accepted_at AS acceptedAt, m.invited_by AS invitedBy,
              e.created_at AS invitedAt, e.status AS invitationStatus
         FROM circle_members m
         LEFT JOIN email_log e ON m.accepted_at IS NULL AND e.id = (
           SELECT id FROM email_log WHERE to_email = m.email AND kind IN (${kinds})
            ORDER BY id DESC LIMIT 1)
        WHERE m.circle_id = ?
        ORDER BY m.role DESC, m.created_at`,
    )
    .bind(...INVITATION_KINDS, circle.id)
    .all<TeamMember>();
  return results;
}

/**
 * Invites someone on a Circle's team to sign in: the new Pair of a Circle
 * still waiting for them get the commissioning welcome; anyone else, a note
 * that they've been added.
 */
async function sendInvitation(
  deps: Deps,
  circle: Circle,
  member: { email: string; name: string | null; role: string },
  actor: string,
) {
  if (circle.status === "pending" && member.role === "pair") {
    const parent = circle.parentCircleId
      ? await deps.db
          .prepare("SELECT pair_names AS pairNames FROM circles WHERE id = ?")
          .bind(circle.parentCircleId)
          .first<{ pairNames: string }>()
      : null;
    welcomeNewPair(deps, {
      to: member.email,
      replyTo: actor,
      name: circle.name,
      pairNames: circle.pairNames,
      city: circle.city,
      by: parent?.pairNames ?? null,
    });
    return;
  }
  const as = member.role === "pair" ? "one of its Pair" : "an apprentice";
  deps.later(
    deliver(
      deps,
      "member_added",
      {
        to: member.email,
        replyTo: actor,
        ...render({
          subject: `You've been added to ${circle.name}`,
          heading: `Welcome to ${circle.name}`,
          blocks: [
            {
              p: member.name ? `Hi ${member.name.split(/\s+/)[0]},` : "Hello,",
            },
            {
              p: `You've been added to ${circle.name} in ${circle.city}, as ${as}. You can see what's coming up, and help, in the Circle's workspace. Sign in with this email address, ${member.email}.`,
            },
            {
              button: "Sign in to the workspace",
              url: signInUrl(deps.siteUrl, member.email),
            },
            { p: "Reply to this email if you weren't expecting it." },
          ],
        }),
      },
      null,
    ),
  );
}

type Role = "pair" | "apprentice";
const isRole = (role: string): role is Role =>
  role === "pair" || role === "apprentice";

async function pairCount(db: D1Database, circleId: string) {
  const row = await db
    .prepare(
      "SELECT COUNT(*) AS n FROM circle_members WHERE circle_id = ? AND role = 'pair'",
    )
    .bind(circleId)
    .first<{ n: number }>();
  return row?.n ?? 0;
}

const NEEDS_A_PAIR =
  "A Circle needs at least one of its Pair. Add the new one first.";

/** Adds someone to lead a Circle (or apprentice), and emails them to sign in. */
export async function addMember(
  deps: Deps,
  circle: Circle,
  input: { email: string; name: string; role: string },
  actor: string,
): Promise<{ ok: true } | Problem> {
  const email = normalizeEmail(input.email);
  const name = input.name.trim();
  if (!looksLikeEmail(email)) return problem("Please give their email.");
  if (name.length > 80) return problem("That name is too long.");
  if (!isRole(input.role)) return problem("Please choose Pair or apprentice.");
  const added = await deps.db
    .prepare(
      `INSERT INTO circle_members (circle_id, email, name, role, invited_by, person_id)
       VALUES (?, ?, ?, ?, ?, (SELECT id FROM people WHERE email = ?))
       ON CONFLICT DO NOTHING`,
    )
    .bind(circle.id, email, name || null, input.role, actor, email)
    .run();
  if (!added.meta.changes)
    return problem(`${email} is already one of ${circle.name}'s team.`);
  await sendInvitation(
    deps,
    circle,
    { email, name: name || null, role: input.role },
    actor,
  );
  await audit(deps.db, actor, "member.added", circle.id, email, {
    role: input.role,
  });
  return { ok: true };
}

/** Makes one of a Circle's team its Pair, or an apprentice. */
export async function changeRole(
  db: D1Database,
  circle: Circle,
  input: { email: string; role: string },
  actor: string,
): Promise<{ ok: true } | Problem> {
  const email = normalizeEmail(input.email);
  if (!isRole(input.role)) return problem("Please choose Pair or apprentice.");
  const current = await db
    .prepare(
      "SELECT role FROM circle_members WHERE circle_id = ? AND email = ?",
    )
    .bind(circle.id, email)
    .first<{ role: Role }>();
  if (!current) return problem("They aren't one of this Circle's team.");
  if (current.role === input.role) return { ok: true };
  if (current.role === "pair" && (await pairCount(db, circle.id)) <= 1)
    return problem(NEEDS_A_PAIR);
  await db
    .prepare(
      "UPDATE circle_members SET role = ? WHERE circle_id = ? AND email = ?",
    )
    .bind(input.role, circle.id, email)
    .run();
  await audit(db, actor, "member.role_changed", circle.id, email, {
    role: input.role,
  });
  return { ok: true };
}

/**
 * Takes someone off a Circle's team. They lose access at once (who may see a
 * Circle is read from circle_members on every page), though they stay signed
 * in to any other Circle they help lead.
 */
export async function removeMember(
  db: D1Database,
  circle: Circle,
  emailInput: string,
  actor: string,
): Promise<{ ok: true } | Problem> {
  const email = normalizeEmail(emailInput);
  const current = await db
    .prepare(
      "SELECT role FROM circle_members WHERE circle_id = ? AND email = ?",
    )
    .bind(circle.id, email)
    .first<{ role: Role }>();
  if (!current) return problem("They aren't one of this Circle's team.");
  if (current.role === "pair" && (await pairCount(db, circle.id)) <= 1)
    return problem(NEEDS_A_PAIR);
  await db
    .prepare("DELETE FROM circle_members WHERE circle_id = ? AND email = ?")
    .bind(circle.id, email)
    .run();
  await audit(db, actor, "member.removed", circle.id, email, {
    role: current.role,
  });
  return { ok: true };
}

/**
 * Sends someone who hasn't signed in yet their invitation again (it went to
 * spam, or was deleted), at most once an hour.
 */
export async function resendInvitation(
  deps: Deps,
  circle: Circle,
  emailInput: string,
  actor: string,
): Promise<{ ok: true } | Problem> {
  const email = normalizeEmail(emailInput);
  const member = await deps.db
    .prepare(
      `SELECT name, role, accepted_at AS acceptedAt FROM circle_members
        WHERE circle_id = ? AND email = ?`,
    )
    .bind(circle.id, email)
    .first<{ name: string | null; role: Role; acceptedAt: string | null }>();
  if (!member) return problem("They aren't one of this Circle's team.");
  if (member.acceptedAt)
    return problem(
      "They've signed in already: they can sign in again with their email.",
    );
  const kinds = INVITATION_KINDS.map(() => "?").join(", ");
  const recent = await deps.db
    .prepare(
      `SELECT COUNT(*) AS n FROM email_log
        WHERE to_email = ? AND kind IN (${kinds}) AND created_at > ?`,
    )
    .bind(
      email,
      ...INVITATION_KINDS,
      dbTime(new Date(deps.now.getTime() - 60 * 60_000)),
    )
    .first<{ n: number }>();
  if ((recent?.n ?? 0) >= INVITATIONS_PER_HOUR)
    return problem(
      "Their invitation went out within the last hour. Ask them to check their spam folder, or correct the address if it might be wrong.",
    );
  await sendInvitation(deps, circle, { email, ...member }, actor);
  await audit(deps.db, actor, "member.invitation_resent", circle.id, email);
  return { ok: true };
}

/**
 * Corrects the email someone on this Circle's team signs in with, for this
 * Circle only (HQ can change it in every Circle at once, from /admin). If
 * they'd never signed in (a typo, most often), the new address gets their
 * invitation; otherwise, a note that their sign-in has moved, and the old
 * address is told.
 */
export async function changeTeamEmail(
  deps: Deps,
  circle: Circle,
  input: { from: string; to: string },
  actor: string,
): Promise<{ ok: true } | Problem> {
  const from = normalizeEmail(input.from);
  const to = normalizeEmail(input.to);
  const [member, already] = await Promise.all([
    deps.db
      .prepare(
        `SELECT name, role, accepted_at AS acceptedAt FROM circle_members
          WHERE circle_id = ? AND email = ?`,
      )
      .bind(circle.id, from)
      .first<{ name: string | null; role: Role; acceptedAt: string | null }>(),
    deps.db
      .prepare("SELECT 1 FROM circle_members WHERE circle_id = ? AND email = ?")
      .bind(circle.id, to)
      .first(),
  ]);
  if (!member) return problem("They aren't one of this Circle's team.");
  if (already && from !== to)
    return problem(`${to} is on ${circle.name}'s team already.`);
  const moved = await moveMemberEmail(
    deps,
    { from, to, circleId: circle.id },
    actor,
    { quiet: !member.acceptedAt },
  );
  if (!moved.ok) return moved;
  if (!member.acceptedAt)
    await sendInvitation(deps, circle, { email: to, ...member }, actor);
  return { ok: true };
}
