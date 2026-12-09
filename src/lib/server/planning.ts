// Planning ahead: a Circle's dates for the next few months, including the ones
// its rhythm hasn't opened yet (it opens each about three months ahead). A date
// that isn't open yet isn't stored: it's worked out from the rhythm, the same
// way the hourly job will open it. Skipping one ahead of time stores it as
// skipped under the id the rhythm would give it, so the job never opens it.

import { MONTHS, rhythmDates, type Schedule } from "../schedule";
import {
  dbTime,
  describeLocal,
  describeLocalDate,
  localDate,
  localTime,
  localToUtc,
} from "../time";
import { OPEN_DAYS_AHEAD } from "./gathering-jobs";
import { addGathering, type Circle, type Problem } from "./workspace";

/** How far ahead the plan looks. */
export const PLAN_MONTHS = 6;

export type PlannedDate = {
  /** Local date, e.g. "2027-03-12". */
  date: string;
  startsAt: string;
  /** e.g. "Friday 12 March, 7pm". */
  when: string;
  /**
   * open: guests can sign up (or it's under way); skipped: it won't happen;
   * planned: the rhythm will open it, around opensOn.
   */
  state: "open" | "skipped" | "planned";
  /** The gathering's id, once it exists (open or skipped). */
  id: string | null;
  /** For planned dates: the local date the rhythm opens it, about. */
  opensOn: string | null;
  /** For planned dates, e.g. "around 1 January", or "within the hour" if due. */
  opens: string | null;
  capacity: number;
  seated: number;
  locationLabel: string | null;
  /** Whether it was opened by the rhythm (or would be). */
  fromRhythm: boolean;
};

const addDays = (date: string, days: number) => {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

/** The rhythm's dates from `from` to `to` (local dates), less paused months. */
function rhythmDays(circle: Circle, from: string, to: string): string[] {
  if (circle.status !== "active" || !circle.rhythmWeek || !circle.rhythmWeekday)
    return [];
  const paused = new Set(circle.pausedMonths);
  return rhythmDates(
    {
      week: circle.rhythmWeek as Schedule["week"],
      weekday: circle.rhythmWeekday as Schedule["weekday"],
    },
    from,
    to,
  ).filter((d) => !paused.has(MONTHS[Number(d.slice(5, 7)) - 1]!));
}

/**
 * The Circle's dates for the next PLAN_MONTHS months, soonest first: those
 * open (or under way), those skipped, and those the rhythm will open.
 */
export async function planAhead(
  db: D1Database,
  circle: Circle,
  now: Date,
  months = PLAN_MONTHS,
): Promise<PlannedDate[]> {
  const today = localDate(now, circle.timezone);
  const until = addDays(today, Math.round(months * 30.5));
  const { results } = await db
    .prepare(
      `SELECT g.id, g.starts_at AS startsAt, g.status, g.capacity, g.origin,
              COALESCE(l.label, dl.label) AS locationLabel,
              (SELECT COUNT(*) FROM rsvps r WHERE r.gathering_id = g.id
                 AND r.status = 'confirmed') AS seated
         FROM gatherings g
         LEFT JOIN locations l ON l.id = g.location_id
         LEFT JOIN locations dl ON g.location_id IS NULL AND dl.circle_id = g.circle_id
                                AND dl.is_default = 1 AND dl.archived_at IS NULL
        WHERE g.circle_id = ? AND g.starts_at > ? AND g.starts_at < ?
          AND g.status IN ('open', 'closed', 'cancelled')
        ORDER BY g.starts_at`,
    )
    .bind(
      circle.id,
      dbTime(new Date(now.getTime() - 12 * 3_600_000)),
      localToUtc(addDays(until, 1), "00:00", circle.timezone),
    )
    .all<{
      id: string;
      startsAt: string;
      status: string;
      capacity: number;
      origin: string;
      locationLabel: string | null;
      seated: number;
    }>();

  const stored: PlannedDate[] = results.map((g) => ({
    date: localDate(new Date(g.startsAt), circle.timezone),
    startsAt: g.startsAt,
    when: describeLocal(g.startsAt, circle.timezone),
    state: g.status === "cancelled" ? "skipped" : "open",
    id: g.id,
    opensOn: null,
    opens: null,
    capacity: g.capacity,
    seated: g.seated,
    locationLabel: g.locationLabel,
    fromRhythm: g.origin === "rhythm",
  }));
  // Days already taken, and the rhythm's own ids (a moved date keeps its id,
  // so the rhythm won't open its old day again either).
  const takenDays = new Set(
    stored.filter((g) => g.state === "open").map((g) => g.date),
  );
  const ids = new Set(stored.map((g) => g.id));
  const { results: allIds } = await db
    .prepare(
      "SELECT id FROM gatherings WHERE circle_id = ? AND id >= ? AND id <= ?",
    )
    .bind(circle.id, `${circle.slug}-${today}`, `${circle.slug}-${until}~`)
    .all<{ id: string }>();
  for (const { id } of allIds) ids.add(id);

  const defaults = await db
    .prepare(
      `SELECT label, capacity FROM locations
        WHERE circle_id = ? AND is_default = 1 AND archived_at IS NULL`,
    )
    .bind(circle.id)
    .first<{ label: string; capacity: number }>();
  const time = circle.rhythmTime ?? "19:00";
  const planned: PlannedDate[] = rhythmDays(circle, today, until)
    .filter((d) => !takenDays.has(d) && !ids.has(`${circle.slug}-${d}`))
    .map((d) => {
      const startsAt = localToUtc(d, time, circle.timezone);
      const opensOn = addDays(d, -OPEN_DAYS_AHEAD);
      return {
        date: d,
        startsAt,
        when: describeLocal(startsAt, circle.timezone),
        state: "planned" as const,
        id: null,
        opensOn,
        // The hourly job opens a date once it's due.
        opens:
          opensOn <= today
            ? "within the hour"
            : `around ${describeLocalDate(
                localToUtc(opensOn, "12:00", circle.timezone),
                circle.timezone,
              )
                .split(" ")
                .slice(1)
                .join(" ")}`,
        capacity: defaults?.capacity ?? circle.capacity,
        seated: 0,
        locationLabel: defaults?.label ?? null,
        fromRhythm: true,
      };
    })
    .filter((d) => d.startsAt > dbTime(now));

  return [...stored, ...planned].sort((a, b) =>
    a.startsAt.localeCompare(b.startsAt),
  );
}

/** Whether a date is one the rhythm will open, and hasn't yet. */
async function isPlanned(
  db: D1Database,
  circle: Circle,
  date: string,
  now: Date,
) {
  const plan = await planAhead(db, circle, now);
  return plan.find((d) => d.state === "planned" && d.date === date) ?? null;
}

/**
 * Skips a date the rhythm hasn't opened yet: stored as skipped under the id
 * the rhythm would use, so it's never opened. Nobody has signed up, so
 * nobody needs telling.
 */
export async function skipAhead(
  db: D1Database,
  circle: Circle,
  date: string,
  now: Date,
  actor: string,
): Promise<{ ok: true } | Problem> {
  const planned = await isPlanned(db, circle, date, now);
  if (!planned)
    return { ok: false, problem: "That date isn't one still to open." };
  await db.batch([
    db
      .prepare(
        `INSERT INTO gatherings (id, circle_id, starts_at, capacity, status, origin, created_by)
           VALUES (?, ?, ?, ?, 'cancelled', 'rhythm', ?)
           ON CONFLICT DO NOTHING`,
      )
      .bind(
        `${circle.slug}-${date}`,
        circle.id,
        planned.startsAt,
        planned.capacity,
        actor,
      ),
    db
      .prepare(
        "INSERT INTO audit_log (actor_email, action, circle_id, subject) VALUES (?, 'gathering.skipped_ahead', ?, ?)",
      )
      .bind(actor, circle.id, `${circle.slug}-${date}`),
  ]);
  return { ok: true };
}

/**
 * Brings back a skipped date. One nobody ever signed up to, still beyond the
 * rhythm's window, goes back to being planned; any other opens again.
 */
export async function unskip(
  db: D1Database,
  circle: Circle,
  gatheringId: string,
  now: Date,
  actor: string,
): Promise<{ ok: true } | Problem> {
  const g = await db
    .prepare(
      `SELECT starts_at AS startsAt, origin,
              (SELECT COUNT(*) FROM rsvps r WHERE r.gathering_id = gatherings.id) AS places
         FROM gatherings WHERE id = ? AND circle_id = ? AND status = 'cancelled'`,
    )
    .bind(gatheringId, circle.id)
    .first<{ startsAt: string; origin: string; places: number }>();
  if (!g || g.startsAt <= dbTime(now))
    return { ok: false, problem: "That date can't be brought back." };
  const date = localDate(new Date(g.startsAt), circle.timezone);
  const window = localDate(
    new Date(now.getTime() + OPEN_DAYS_AHEAD * 86_400_000),
    circle.timezone,
  );
  if (g.origin === "rhythm" && g.places === 0 && date > window) {
    await db.batch([
      db
        .prepare("DELETE FROM gatherings WHERE id = ? AND status = 'cancelled'")
        .bind(gatheringId),
      db
        .prepare(
          "INSERT INTO audit_log (actor_email, action, circle_id, subject) VALUES (?, 'gathering.unskipped', ?, ?)",
        )
        .bind(actor, circle.id, gatheringId),
    ]);
    return { ok: true };
  }
  const reopened = await addGathering(
    db,
    circle,
    {
      date,
      time: localTime(g.startsAt, circle.timezone),
      locationId: "",
    },
    now,
    actor,
  );
  return reopened.ok ? { ok: true } : reopened;
}

/** Opens a planned date now, e.g. to choose where it meets ahead of time. */
export async function openEarly(
  db: D1Database,
  circle: Circle,
  date: string,
  locationId: string,
  now: Date,
  actor: string,
): Promise<{ ok: true; id: string } | Problem> {
  if (!(await isPlanned(db, circle, date, now)))
    return { ok: false, problem: "That date isn't one still to open." };
  return addGathering(
    db,
    circle,
    { date, time: circle.rhythmTime ?? "19:00", locationId },
    now,
    actor,
  );
}
