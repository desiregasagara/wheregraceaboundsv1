// The hourly job's housekeeping steps (the address email has its own file).
// Each one only does what is due and not yet done, so it's safe to run twice
// or to miss an hour.

import { MONTHS, rhythmDates, type Schedule } from "../schedule";
import { dbTime, localDate, localToUtc } from "../time";

/**
 * How far ahead a Circle's rhythm opens dates: about three months, so guests
 * can book ahead (they choose from the next few evenings).
 */
export const OPEN_DAYS_AHEAD = 91;
/** A gathering counts as finished this long after it starts. */
const FINISHED_AFTER_HOURS = 12;

type RhythmCircle = {
  id: string;
  slug: string;
  timezone: string;
  week: Schedule["week"];
  weekday: Schedule["weekday"];
  time: string;
  capacity: number;
  /** Months the rhythm skips, comma-separated, e.g. "January,April". */
  pausedMonths: string | null;
};

/**
 * Opens each active Circle's dates from its rhythm, about three months ahead,
 * except in the months it pauses (e.g. January). A date the Pair skipped
 * (cancelled) or moved isn't opened again, because its row still exists.
 */
export async function openRhythmDates(
  db: D1Database,
  now: Date,
): Promise<number> {
  const { results } = await db
    .prepare(
      `SELECT id, slug, timezone, rhythm_week AS week, rhythm_weekday AS weekday,
              rhythm_time AS time, rhythm_paused_months AS pausedMonths,
              -- The default location's chairs, or else the Circle's.
              COALESCE((SELECT l.capacity FROM locations l WHERE l.circle_id = circles.id
                          AND l.is_default = 1 AND l.archived_at IS NULL), capacity) AS capacity
         FROM circles
        WHERE status = 'active' AND rhythm_week IS NOT NULL
          AND rhythm_weekday IS NOT NULL AND rhythm_time IS NOT NULL`,
    )
    .all<RhythmCircle>();

  const statements: D1PreparedStatement[] = [];
  for (const circle of results) {
    const from = localDate(now, circle.timezone);
    const to = localDate(
      new Date(now.getTime() + OPEN_DAYS_AHEAD * 86_400_000),
      circle.timezone,
    );
    const paused = new Set(circle.pausedMonths?.split(",") ?? []);
    for (const date of rhythmDates(circle, from, to)) {
      if (paused.has(MONTHS[Number(date.slice(5, 7)) - 1]!)) continue;
      const startsAt = localToUtc(date, circle.time, circle.timezone);
      if (startsAt <= dbTime(now)) continue;
      statements.push(
        db
          .prepare(
            `INSERT INTO gatherings (id, circle_id, starts_at, capacity, status, origin, created_by)
             VALUES (?, ?, ?, ?, 'open', 'rhythm', 'system')
             ON CONFLICT DO NOTHING`,
          )
          .bind(`${circle.slug}-${date}`, circle.id, startsAt, circle.capacity),
      );
    }
  }
  if (!statements.length) return 0;
  const results2 = await db.batch(statements);
  return results2.reduce((n, r) => n + (r.meta.changes ?? 0), 0);
}

/** Stops new RSVPs once a gathering has started. */
export async function closeStarted(db: D1Database, now: Date) {
  await db
    .prepare(
      "UPDATE gatherings SET status = 'closed' WHERE status = 'open' AND starts_at <= ?",
    )
    .bind(dbTime(now))
    .run();
}

/**
 * Marks gatherings completed the morning after. Confirmed guests the Pair
 * didn't mark are counted as having come (they can untick no-shows).
 * Addresses live in the Circle's locations list, and are deleted when a
 * location is removed or the Circle rests.
 */
export async function completeFinished(db: D1Database, now: Date) {
  const cutoff = dbTime(
    new Date(now.getTime() - FINISHED_AFTER_HOURS * 3_600_000),
  );
  const at = dbTime(now);
  await db.batch([
    db
      .prepare(
        `UPDATE rsvps SET attended = 1, updated_at = ?2
          WHERE status = 'confirmed' AND attended IS NULL
            AND gathering_id IN (SELECT id FROM gatherings
                                  WHERE status IN ('open', 'closed') AND starts_at <= ?1)`,
      )
      .bind(cutoff, at),
    db
      .prepare(
        `UPDATE gatherings SET status = 'completed'
          WHERE status IN ('open', 'closed') AND starts_at <= ?1`,
      )
      .bind(cutoff),
  ]);
}

/** Removes used-up sign-in links and ended sessions. */
export async function clearExpiredSignIns(db: D1Database, now: Date) {
  const at = dbTime(now);
  await db.batch([
    db.prepare("DELETE FROM login_tokens WHERE expires_at <= ?").bind(at),
    db.prepare("DELETE FROM sessions WHERE expires_at <= ?").bind(at),
  ]);
}
