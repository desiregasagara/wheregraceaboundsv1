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
import { render, type Block } from "./email-layout";
import { circlesHealth, type CircleHealth } from "./health";
import { deliver, type Deps } from "./places";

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
    const when = byGatherings
      ? `${c.name} has held ${c.held} of its ${RELEASE_AFTER_GATHERINGS} gatherings, so after its next one you'll no longer be walking with ${c.pairNames}.`
      : `You'll no longer be walking with ${c.pairNames} of ${c.name} after ${describeLocalDate(c.walkWithUntil, c.timezone)}.`;
    const email = render({
      subject: `Your time as ${c.name}'s Mentor Pair is nearly done`,
      heading: `${c.name} is nearly on its own`,
      blocks: [
        { p: when },
        {
          p: `If they're ready, there's nothing to do: you'll both be told, and they'll look after their own team from then. If they need you longer, you can walk with them ${EXTEND_MONTHS} months more on its Team page.`,
        },
        {
          button: "Open its Team page",
          url: `${deps.siteUrl}/circle/${c.slug}/team`,
        },
      ],
    });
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

type Sign = { key: string; text: string };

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
): Sign[] {
  const signs: Sign[] = [];
  const ago = (at: string) => now.getTime() - new Date(at).getTime();
  if (c.status === "pending" && ago(c.createdAt) > NOT_SIGNED_IN_DAYS * DAY)
    signs.push({
      key: "not-signed-in",
      text: `${c.pairNames} haven't signed in yet, more than a week after you commissioned them. Their invitation may not have reached them: on its Team page you can see, correct their email, or send it again.`,
    });
  if (
    c.status === "active" &&
    !c.nextAt &&
    ago(c.lastHeldAt ?? c.createdAt) > NO_DATE_DAYS * DAY
  )
    signs.push({
      key: "no-date",
      text: c.held
        ? `${c.name} has no date open, and hasn't met for over ${NO_DATE_DAYS / 7} weeks. It may be worth asking ${c.pairNames} how they are.`
        : `${c.name} hasn't opened a date yet. It may be worth asking ${c.pairNames} how they're getting on.`,
    });
  if (c.status === "active" && c.keepsFilling)
    signs.push({
      key: "filling",
      text: `${c.name} has been full three times running. One of its regulars or apprentices may be ready to lead: worth talking over with ${c.pairNames}.`,
    });
  return signs;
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
    const email = render({
      subject: `How ${c.name} is doing`,
      heading: `${c.name} might need you`,
      blocks: [
        ...fresh.map((s): Block => ({ p: s.text })),
        { button: `Open ${c.name}`, url: `${deps.siteUrl}/circle/${c.slug}` },
        {
          small: `You're told as ${c.name}'s Mentor Pair. Anything about someone's safety goes to HQ: ${deps.concernEmail}.`,
        },
      ],
    });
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
