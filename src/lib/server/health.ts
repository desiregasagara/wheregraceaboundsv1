// Movement health, for HQ (/admin): the whole network on one page. The family
// tree of Circles with their generations, and for each one how it's doing
// (gatherings held, how full, how many come back, regulars and apprentices);
// totals for the network; and demand by city, including people waiting where
// there's no gathering for them. Numbers only: no guest's details.
//
// "Came back" and "regular" are per city, as everywhere else (the community
// belongs to the city, and guests are shuffled between its Circles): someone
// who came to two different Circles in Cambridge came back.

import { dbTime } from "../time";
import { isWalking } from "./discipling";
import { FULL_STREAK } from "./growth";

/** Days without a gathering, with none coming up, before a Circle looks quiet. */
export const QUIET_AFTER_DAYS = 75;

export type CircleHealth = {
  id: string;
  slug: string;
  name: string;
  city: string;
  country: string;
  cityKey: string;
  area: string | null;
  status: "pending" | "active" | "resting" | "paused";
  pairNames: string;
  parentId: string | null;
  generation: number;
  createdAt: string;
  timezone: string;
  pairs: number;
  apprentices: number;
  /** Gatherings held (completed). */
  held: number;
  lastHeldAt: string | null;
  /** The next open date, if any. */
  nextAt: string | null;
  /** Different people who've come to this Circle. */
  guests: number;
  /** Of those, how many have come on two or more nights in the city. */
  cameBack: number;
  /** Of those, how many are regulars in the city. */
  regulars: number;
  /** How full its last few gatherings were, on average (0 to 1), or null. */
  recentFill: number | null;
  /** Its last FULL_STREAK gatherings were all full: time to multiply? */
  keepsFilling: boolean;
  /** Until when its commissioning Pair walk with it (discipling.ts). */
  walkWithUntil: string | null;
  /** Walked with, but its parent is paused or has no Pair: HQ's to walk with. */
  noMentor: boolean;
  /** Everything worth knowing about it, in words; empty when all is well. */
  flags: string[];
  /**
   * Of those, what HQ itself needs to act on. A new Circle's early signs go to
   * its Mentor Pair instead (walk-with-jobs.ts), a Circle just starting is
   * given time, and "full every time" is good news, not a problem.
   */
  forHq: string[];
};

export type TreeNode = CircleHealth & { children: TreeNode[] };

export type NetworkTotals = {
  circles: Record<CircleHealth["status"], number>;
  generations: number;
  cities: number;
  held: number;
  heldLast90Days: number;
  /** People who came to a gathering for the first time in the last 90 days. */
  newPeopleLast90Days: number;
  /** Circles started in the last 90 days, and of those commissioned by a Pair. */
  startedLast90Days: number;
  commissionedLast90Days: number;
  /** Circles whose Mentor Pair released them in the last 90 days. */
  releasedLast90Days: number;
  /** Different people who've come to a gathering. */
  people: number;
  /** Of those, how many came on two or more nights in a city. */
  cameBack: number;
  regulars: number;
  pairs: number;
  apprentices: number;
};

export type CityDemand = {
  country: string;
  cityKey: string;
  city: string;
  /** Circles meeting (or about to) there. */
  circles: number;
  activeCircles: number;
  /** People waiting for a gathering there, not yet passed to a Pair. */
  waiting: number;
  /** Waiting, but with no email, so they can't be passed on. */
  waitingNoEmail: number;
  /** People passed to a Pair already. */
  passed: number;
};

export async function circlesHealth(
  db: D1Database,
  now: Date,
): Promise<CircleHealth[]> {
  // Who came to each Circle, once each; and each Circle's last FULL_STREAK
  // gatherings, with how many came, were seated and were waiting.
  const { results } = await db
    .prepare(
      `WITH came AS (
         SELECT DISTINCT g.circle_id, r.person_id FROM rsvps r
           JOIN gatherings g ON g.id = r.gathering_id
          WHERE r.attended = 1 AND g.status = 'completed'
       ),
       recent AS (
         SELECT * FROM (
           SELECT g.circle_id, g.capacity,
                  (SELECT COUNT(*) FROM rsvps r WHERE r.gathering_id = g.id AND r.attended = 1) AS came,
                  (SELECT COUNT(*) FROM rsvps r WHERE r.gathering_id = g.id AND r.status = 'confirmed') AS seated,
                  (SELECT COUNT(*) FROM rsvps r WHERE r.gathering_id = g.id AND r.status = 'waitlist') AS waiting,
                  ROW_NUMBER() OVER (PARTITION BY g.circle_id ORDER BY g.starts_at DESC) AS n
             FROM gatherings g WHERE g.status = 'completed'
         ) WHERE n <= ${FULL_STREAK}
       )
       SELECT c.id, c.slug, c.name, c.city, c.country, c.city_key AS cityKey, c.area,
              c.status, c.pair_names AS pairNames, c.parent_circle_id AS parentId,
              c.created_at AS createdAt, c.timezone, c.walk_with_until AS walkWithUntil,
              (c.parent_circle_id IS NOT NULL
                AND (c.status = 'pending' OR c.walk_with_until > ?1)
                AND NOT EXISTS (SELECT 1 FROM circles p JOIN circle_members pm
                                    ON pm.circle_id = p.id AND pm.role = 'pair'
                                 WHERE p.id = c.parent_circle_id AND p.status != 'paused')) AS noMentor,
              COALESCE(cg.generation, 1) AS generation,
              (SELECT COUNT(*) FROM circle_members m WHERE m.circle_id = c.id AND m.role = 'pair') AS pairs,
              (SELECT COUNT(*) FROM circle_members m WHERE m.circle_id = c.id AND m.role = 'apprentice') AS apprentices,
              (SELECT COUNT(*) FROM gatherings g WHERE g.circle_id = c.id AND g.status = 'completed') AS held,
              (SELECT MAX(g.starts_at) FROM gatherings g WHERE g.circle_id = c.id AND g.status = 'completed') AS lastHeldAt,
              (SELECT MIN(g.starts_at) FROM gatherings g
                WHERE g.circle_id = c.id AND g.status = 'open' AND g.starts_at > ?1) AS nextAt,
              (SELECT COUNT(*) FROM came WHERE came.circle_id = c.id) AS guests,
              (SELECT COUNT(*) FROM came JOIN attendance a
                   ON a.person_id = came.person_id AND a.country = c.country AND a.city_key = c.city_key
                WHERE came.circle_id = c.id AND a.times_attended >= 2) AS cameBack,
              (SELECT COUNT(*) FROM came JOIN attendance a
                   ON a.person_id = came.person_id AND a.country = c.country AND a.city_key = c.city_key
                WHERE came.circle_id = c.id AND a.is_regular) AS regulars,
              (SELECT AVG(MIN(1.0, recent.came * 1.0 / recent.capacity)) FROM recent
                WHERE recent.circle_id = c.id) AS recentFill,
              (SELECT COUNT(*) FROM recent
                WHERE recent.circle_id = c.id AND (recent.seated >= recent.capacity OR recent.waiting > 0)) AS fullOfRecent,
              (SELECT COUNT(*) FROM recent WHERE recent.circle_id = c.id) AS ofRecent
         FROM circles c
         LEFT JOIN circle_generations cg ON cg.circle_id = c.id
        ORDER BY c.created_at, c.name`,
    )
    .bind(dbTime(now))
    .all<
      Omit<CircleHealth, "keepsFilling" | "flags" | "forHq" | "noMentor"> & {
        fullOfRecent: number;
        ofRecent: number;
        noMentor: number;
      }
    >();
  return results.map(({ fullOfRecent, ofRecent, noMentor, ...c }) => {
    const keepsFilling = ofRecent === FULL_STREAK && fullOfRecent === ofRecent;
    const full = { ...c, keepsFilling, noMentor: !!noMentor };
    const flags = flagList(full, now);
    return {
      ...full,
      flags: flags.map((f) => f.text),
      forHq: forHq(full, flags, now).map((f) => f.text),
    };
  });
}

type FlagKey =
  | "paused"
  | "no-pair"
  | "pending"
  | "no-mentor"
  | "quiet"
  | "no-date"
  | "filling";
type Flag = { key: FlagKey; text: string };

type Flaggable = Pick<
  CircleHealth,
  | "status"
  | "pairs"
  | "held"
  | "lastHeldAt"
  | "nextAt"
  | "keepsFilling"
  | "noMentor"
>;

function flagList(c: Flaggable, now: Date): Flag[] {
  const flags: Flag[] = [];
  if (c.status === "paused")
    flags.push({ key: "paused", text: "Paused by HQ for now" });
  if (c.pairs === 0)
    flags.push({ key: "no-pair", text: "Needs a Pair to lead it" });
  if (c.status === "pending")
    flags.push({ key: "pending", text: "Waiting for its Pair to sign in" });
  if (c.noMentor)
    flags.push({
      key: "no-mentor",
      text: "Needs a Mentor Pair: the Circle that started it is paused or has no Pair",
    });
  if (c.status === "active") {
    if (!c.nextAt) {
      const quiet =
        !c.lastHeldAt ||
        now.getTime() - new Date(c.lastHeldAt).getTime() >
          QUIET_AFTER_DAYS * 86_400_000;
      flags.push(
        c.held && quiet
          ? {
              key: "quiet",
              text: `Hasn't met for over ${QUIET_AFTER_DAYS} days: worth checking in with its Pair`,
            }
          : { key: "no-date", text: "Ready for its next date to be set" },
      );
    }
    if (c.keepsFilling)
      flags.push({
        key: "filling",
        text: `Full ${FULL_STREAK} times running: ready to multiply`,
      });
  }
  return flags;
}

/** Everything worth knowing about a Circle, in words. */
export function flagsFor(c: Flaggable, now: Date): string[] {
  return flagList(c, now).map((f) => f.text);
}

/** Days a Circle is given before HQ is shown it hasn't started or has no date. */
export const HQ_GRACE_DAYS = 14;

/** Which of a Circle's flags are HQ's to act on (see CircleHealth.forHq). */
function forHq(
  c: Flaggable & Pick<CircleHealth, "parentId" | "walkWithUntil" | "createdAt">,
  flags: Flag[],
  now: Date,
): Flag[] {
  const mentored =
    !c.noMentor &&
    isWalking(
      {
        parentCircleId: c.parentId,
        status: c.status,
        walkWithUntil: c.walkWithUntil,
      },
      now,
    );
  const since = (at: string) =>
    now.getTime() - new Date(at).getTime() > HQ_GRACE_DAYS * 86_400_000;
  return flags.filter((f) => {
    if (f.key === "filling") return false;
    if (f.key === "pending" || f.key === "no-date")
      return !mentored && since(c.lastHeldAt ?? c.createdAt);
    return true;
  });
}

/**
 * The family tree: Circles HQ started at the top, each with the Circles its
 * Pair commissioned beneath it, oldest first. A Circle whose parent is
 * missing is shown at the top, so none is ever hidden.
 */
export function familyTree(circles: CircleHealth[]): TreeNode[] {
  const nodes = new Map<string, TreeNode>(
    circles.map((c) => [c.id, { ...c, children: [] }]),
  );
  const roots: TreeNode[] = [];
  for (const node of nodes.values()) {
    const parent = node.parentId ? nodes.get(node.parentId) : undefined;
    if (parent && parent !== node) parent.children.push(node);
    else roots.push(node);
  }
  const order = (list: TreeNode[]) => {
    list.sort(
      (a, b) =>
        a.createdAt.localeCompare(b.createdAt) || a.name.localeCompare(b.name),
    );
    list.forEach((n) => order(n.children));
  };
  order(roots);
  return roots;
}

export async function networkTotals(
  db: D1Database,
  circles: CircleHealth[],
  now: Date,
): Promise<NetworkTotals> {
  const since = dbTime(new Date(now.getTime() - 90 * 86_400_000));
  const row = await db
    .prepare(
      `SELECT
         (SELECT COUNT(*) FROM gatherings WHERE status = 'completed') AS held,
         (SELECT COUNT(*) FROM gatherings WHERE status = 'completed' AND starts_at > ?1) AS heldLast90Days,
         (SELECT COUNT(*) FROM (
            SELECT r.person_id FROM rsvps r JOIN gatherings g ON g.id = r.gathering_id
             WHERE r.attended = 1 AND g.status = 'completed'
             GROUP BY r.person_id HAVING MIN(g.starts_at) > ?1)) AS newPeopleLast90Days,
         (SELECT COUNT(DISTINCT person_id) FROM attendance) AS people,
         (SELECT COUNT(DISTINCT person_id) FROM attendance WHERE times_attended >= 2) AS cameBack,
         (SELECT COUNT(DISTINCT person_id) FROM attendance WHERE is_regular) AS regulars,
         (SELECT COUNT(DISTINCT email) FROM circle_members WHERE role = 'pair') AS pairs,
         (SELECT COUNT(DISTINCT email) FROM circle_members WHERE role = 'apprentice') AS apprentices`,
    )
    .bind(since)
    .first<
      Omit<
        NetworkTotals,
        | "circles"
        | "generations"
        | "cities"
        | "startedLast90Days"
        | "commissionedLast90Days"
        | "releasedLast90Days"
      >
    >();
  const recent = (at: string | null) => !!at && at > since && at <= dbTime(now);
  const byStatus = { pending: 0, active: 0, resting: 0, paused: 0 };
  for (const c of circles) byStatus[c.status]++;
  return {
    held: row?.held ?? 0,
    heldLast90Days: row?.heldLast90Days ?? 0,
    newPeopleLast90Days: row?.newPeopleLast90Days ?? 0,
    startedLast90Days: circles.filter((c) => recent(c.createdAt)).length,
    commissionedLast90Days: circles.filter(
      (c) => c.parentId && recent(c.createdAt),
    ).length,
    releasedLast90Days: circles.filter(
      (c) => c.parentId && c.status !== "pending" && recent(c.walkWithUntil),
    ).length,
    people: row?.people ?? 0,
    cameBack: row?.cameBack ?? 0,
    regulars: row?.regulars ?? 0,
    pairs: row?.pairs ?? 0,
    apprentices: row?.apprentices ?? 0,
    circles: byStatus,
    generations: Math.max(0, ...circles.map((c) => c.generation)),
    cities: new Set(
      circles
        .filter((c) => c.status === "active")
        .map((c) => `${c.country}/${c.cityKey}`),
    ).size,
  };
}

/**
 * Every city with a Circle or with people waiting for a gathering, busiest
 * first: where demand is, and where the next Circle is needed.
 */
export async function cityDemand(db: D1Database): Promise<CityDemand[]> {
  const { results } = await db
    .prepare(
      `SELECT country, city_key AS cityKey, MAX(city) AS city,
              SUM(circles) AS circles, SUM(active) AS activeCircles,
              SUM(waiting) AS waiting, SUM(waitingNoEmail) AS waitingNoEmail,
              SUM(passed) AS passed
         FROM (
           SELECT country, city_key, city, 1 AS circles, status = 'active' AS active,
                  0 AS waiting, 0 AS waitingNoEmail, 0 AS passed
             FROM circles WHERE status IN ('active', 'resting', 'pending', 'paused')
           UNION ALL
           SELECT i.country, i.city_key, i.city, 0, 0,
                  i.passed_at IS NULL AND p.email IS NOT NULL,
                  i.passed_at IS NULL AND p.email IS NULL,
                  i.passed_at IS NOT NULL
             FROM interest i JOIN people p ON p.id = i.person_id
         )
        GROUP BY country, city_key
        ORDER BY SUM(waiting) DESC, SUM(active) DESC, MAX(city)`,
    )
    .all<CityDemand>();
  return results;
}
