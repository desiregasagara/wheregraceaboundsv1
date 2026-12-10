// The hourly part of walking with a new Circle (discipling.ts), in order:
//
// 1. Release Circles that have held RELEASE_AFTER_GATHERINGS gatherings (unless
//    they're being walked with longer), and tell both Pairs.
// 2. Tell both Pairs of Circles whose time has run out.
// 3. Remind those walking with a Circle that it's about to be released: two
//    weeks before its date, or once it has one gathering left. They can walk
//    with it longer on its Team page.
// 4. Tell them of a warning sign at a Circle they walk with: its Pair not
//    signing in, no date open for a while, or full every time (one of its
//    regulars may be ready to lead). Each sign once while it lasts.
//
// Each step only does what's due and not yet done (the walk_with_* columns
// say what was told), so a failed hour is caught up by the next.

import { dbTime, describeLocalDate } from "../time";
import { audit } from "./audit";
import {
  mentorOf,
  isWalking,
  RELEASE_AFTER_GATHERINGS,
  tellReleased,
  EXTEND_MONTHS,
} from "./discipling";
import type { EmailWording } from "../email-wording";
import { circlesHealth, type CircleHealth } from "./health";
import { deliver, wordingFor, type Deps } from "./places";
import {
  signText,
  walkEndingEmail,
  walkSignEmail,
  type SignKey,
} from "./team-emails";

/** How long before the date runs out its mentor is reminded. */
export const REMIND_DAYS_BEFORE = 14;
/** How long a new Pair can go without signing in before their mentor is told. */
export const NOT_SIGNED_IN_DAYS = 7;
/** How long a Circle can go without a date open before its mentor is told. */
export const NO_DATE_DAYS = 21;

const DAY = 86_400_000;
/** Who the audit log says released a Circle when its gatherings did. */
export const JOB_ACTOR = "the hourly job";

type Row = {
  id: string;
  slug: string;
  name: string;
  pairNames: string;
  parentCircleId: string;
  timezone: string;
  walkWithUntil: string;
  extendedAt: string | null;
  held: number;
};

const LIVE = `c.parent_circle_id IS NOT NULL AND c.status IN ('active', 'resting')`;
const COLUMNS = `c.id, c.slug, c.name, c.pair_names AS pairNames,
  c.parent_circle_id AS parentCircleId, c.timezone,
  c.walk_with_until AS walkWithUntil, c.walk_with_extended_at AS extendedAt,
  (SELECT COUNT(*) FROM gatherings g WHERE g.circle_id = c.id AND g.status = 'completed') AS held`;

export async function sendWalkWithEmails(deps: Deps) {
  const { db } = deps;
  const now = dbTime(deps.now);
  let sent = 0;

  // 1. Released by their gatherings.
  const { results: heldEnough } = await db
    .prepare(
      `SELECT ${COLUMNS} FROM circles c
        WHERE ${LIVE} AND c.walk_with_until > ?1 AND c.walk_with_extended_at IS NULL
          AND (SELECT COUNT(*) FROM gatherings g
                WHERE g.circle_id = c.id AND g.status = 'completed') >= ?2`,
    )
    .bind(now, RELEASE_AFTER_GATHERINGS)
    .all<Row>();
  for (const c of heldEnough) {
    await db
      .prepare("UPDATE circles SET walk_with_until = ? WHERE id = ?")
      .bind(now, c.id)
      .run();
    await audit(
      db,
      JOB_ACTOR,
      "circle.released_after_gatherings",
      c.id,
      c.slug,
      {
        until: now,
        held: c.held,
      },
    );
    await tellReleased(deps, c, now, "gatherings");
    sent++;
  }

  // 2. Their time ran out (or they were released early, and not yet told).
  const { results: ended } = await db
    .prepare(
      `SELECT ${COLUMNS} FROM circles c
        WHERE ${LIVE} AND c.walk_with_until <= ?1
          AND (c.walk_with_released_for IS NULL OR c.walk_with_released_for != c.walk_with_until)`,
    )
    .bind(now)
    .all<Row>();
  for (const c of ended) {
    await tellReleased(deps, c, c.walkWithUntil, "date");
    sent++;
  }

  // 3. About to be released.
  const soon = dbTime(new Date(deps.now.getTime() + REMIND_DAYS_BEFORE * DAY));
  const { results: ending } = await db
    .prepare(
      `SELECT ${COLUMNS} FROM circles c
        WHERE ${LIVE} AND c.walk_with_until > ?1
          AND (c.walk_with_reminded_for IS NULL OR c.walk_with_reminded_for != c.walk_with_until)
          AND (c.walk_with_until <= ?2
               OR (c.walk_with_extended_at IS NULL
                   AND (SELECT COUNT(*) FROM gatherings g
                         WHERE g.circle_id = c.id AND g.status = 'completed') >= ?3))`,
    )
    .bind(now, soon, RELEASE_AFTER_GATHERINGS - 1)
    .all<Row>();
  for (const c of ending) {
    const mentor = await mentorOf(db, c.parentCircleId);
    if (!mentor) continue; // HQ's: /admin flags it.
    const byGatherings =
      !c.extendedAt && c.held >= RELEASE_AFTER_GATHERINGS - 1;
    const email = walkEndingEmail(
      {
        circle: c.name,
        pairNames: c.pairNames,
        ending: byGatherings
          ? `after its next gathering (it has held ${c.held} of its ${RELEASE_AFTER_GATHERINGS})`
          : `after ${describeLocalDate(c.walkWithUntil, c.timezone)}`,
        months: EXTEND_MONTHS,
        teamUrl: `${deps.siteUrl}/circle/${c.slug}/team`,
      },
      await wordingFor(deps),
    );
    for (const to of mentor.emails)
      await deliver(
        deps,
        "walk_with_ending",
        { to, replyTo: deps.concernEmail, ...email },
        null,
      );
    await db
      .prepare("UPDATE circles SET walk_with_reminded_for = ? WHERE id = ?")
      .bind(c.walkWithUntil, c.id)
      .run();
    sent++;
  }

  // 4. Warning signs.
  sent += await sendMentorSigns(deps);
  return sent;
}

type Sign = { key: SignKey; text: string };

/** Warning signs about a Circle for the Pair walking with it, in words. */
export function mentorSigns(
  c: Pick<
    CircleHealth,
    | "name"
    | "pairNames"
    | "status"
    | "createdAt"
    | "held"
    | "lastHeldAt"
    | "nextAt"
    | "keepsFilling"
  >,
  now: Date,
  w?: EmailWording,
): Sign[] {
  const keys: SignKey[] = [];
  const ago = (at: string) => now.getTime() - new Date(at).getTime();
  if (c.status === "pending" && ago(c.createdAt) > NOT_SIGNED_IN_DAYS * DAY)
    keys.push("not-signed-in");
  if (
    c.status === "active" &&
    !c.nextAt &&
    ago(c.lastHeldAt ?? c.createdAt) > NO_DATE_DAYS * DAY
  )
    keys.push(c.held ? "quiet" : "no-date");
  if (c.status === "active" && c.keepsFilling) keys.push("filling");
  const v = { circle: c.name, pairNames: c.pairNames };
  return keys.map((key) => ({ key, text: signText(key, v, w) }));
}

/** Emails each mentor the signs at a Circle they walk with they haven't heard of. */
async function sendMentorSigns(deps: Deps) {
  const { db } = deps;
  const told = new Map(
    (
      await db
        .prepare(
          "SELECT id, mentor_signs_told AS told FROM circles WHERE parent_circle_id IS NOT NULL",
        )
        .all<{ id: string; told: string | null }>()
    ).results.map((r) => [r.id, r.told ? r.told.split(",") : []]),
  );
  let sent = 0;
  for (const c of await circlesHealth(db, deps.now)) {
    if (!c.parentId || c.noMentor) continue;
    if (!isWalking({ ...c, parentCircleId: c.parentId }, deps.now)) continue;
    const signs = mentorSigns(c, deps.now);
    const before = told.get(c.id) ?? [];
    const now = signs.map((s) => s.key).sort();
    if (now.join(",") === before.join(",")) continue;
    const fresh = signs.filter((s) => !before.includes(s.key));
    // Note what's true now first: a sign that clears and comes back is told again.
    await db
      .prepare("UPDATE circles SET mentor_signs_told = ? WHERE id = ?")
      .bind(now.length ? now.join(",") : null, c.id)
      .run();
    if (!fresh.length) continue;
    const mentor = await mentorOf(db, c.parentId);
    if (!mentor) continue;
    const email = walkSignEmail(
      {
        circle: c.name,
        pairNames: c.pairNames,
        signs: fresh.map((f) => f.key),
        circleUrl: `${deps.siteUrl}/circle/${c.slug}`,
        concernEmail: deps.concernEmail,
      },
      await wordingFor(deps),
    );
    for (const to of mentor.emails)
      await deliver(
        deps,
        "walk_with_sign",
        { to, replyTo: deps.concernEmail, ...email },
        null,
      );
    sent++;
  }
  return sent;
}
