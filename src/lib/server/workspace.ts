// The Pair workspace (/circle): what a Pair sees about their Circle, and what
// they can do. Every action checks the place or gathering belongs to the
// Circle, and is recorded in audit_log. Emails go through places.ts, so they
// match the ones guests get anyway.

import { cityKey } from "../city";
import { MONTHS, WEEKDAYS, WEEKS } from "../schedule";
import {
  dbTime,
  describeLocal,
  localDate,
  localTime,
  localToUtc,
} from "../time";
import { normalizeEmail, looksLikeEmail } from "./auth";
import { render } from "./email-layout";
import {
  declinedEmail,
  movedEmail,
  skippedEmail,
  waitlistedEmail,
} from "./guest-emails";
import {
  deliver,
  gatheringDetails,
  notifyPromoted,
  placeEmailData,
  placeHolder,
  sendAddressesSoon,
  withinAddressWindow,
  type Deps,
} from "./places";
import { approvePending, cancelForCircle, fillFromWaitlist } from "./seats";

export type Circle = {
  id: string;
  slug: string;
  name: string;
  city: string;
  timezone: string;
  pairNames: string;
  pairPhone: string | null;
  status: "pending" | "active" | "resting" | "paused";
  rhythmWeek: string | null;
  rhythmWeekday: string | null;
  rhythmTime: string | null;
  /** Default chairs for new dates when there's no default location. */
  capacity: number;
  approveFirstTimers: number;
  /** Where in the city, shown publicly, e.g. "Romsey". */
  area: string | null;
  country: string;
  /** Months the rhythm skips, e.g. ["January", "April"]. */
  pausedMonths: string[];
};

export async function circleBySlug(
  db: D1Database,
  slug: string,
): Promise<Circle | null> {
  const row = await db
    .prepare(
      `SELECT id, slug, name, city, timezone, pair_names AS pairNames, pair_phone AS pairPhone,
              status, rhythm_week AS rhythmWeek, rhythm_weekday AS rhythmWeekday,
              rhythm_time AS rhythmTime, capacity, approve_first_timers AS approveFirstTimers,
              area, country, rhythm_paused_months AS pausedMonths
         FROM circles WHERE slug = ?`,
    )
    .bind(slug)
    .first<Omit<Circle, "pausedMonths"> & { pausedMonths: string | null }>();
  return row
    ? {
        ...row,
        pausedMonths: row.pausedMonths ? row.pausedMonths.split(",") : [],
      }
    : null;
}

async function audit(
  db: D1Database,
  actor: string,
  action: string,
  circleId: string,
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

export type GatheringRow = {
  id: string;
  startsAt: string;
  when: string;
  status: string;
  capacity: number;
  /** The location chosen for this date, or null for the Circle's default. */
  locationId: number | null;
  /** What the Pair calls where it meets, e.g. "Stephen & Alinafe's". */
  locationLabel: string | null;
  /** Whether there's an address to send guests (1 or 0). */
  hasAddress: number;
  seated: number;
  waitlist: number;
  pending: number;
  /** Seated guests whose attendance hasn't been marked yet (past gatherings). */
  unmarked: number;
};

const gatheringColumns = `g.id, g.starts_at AS startsAt, g.status, g.capacity,
  g.location_id AS locationId,
  CASE WHEN g.location_id IS NOT NULL THEN l.label ELSE dl.label END AS locationLabel,
  (CASE WHEN g.location_id IS NOT NULL THEN l.address ELSE dl.address END) IS NOT NULL AS hasAddress,
  (SELECT COUNT(*) FROM rsvps r WHERE r.gathering_id = g.id AND r.status = 'confirmed') AS seated,
  (SELECT COUNT(*) FROM rsvps r WHERE r.gathering_id = g.id AND r.status = 'waitlist') AS waitlist,
  (SELECT COUNT(*) FROM rsvps r WHERE r.gathering_id = g.id AND r.status = 'pending') AS pending,
  (SELECT COUNT(*) FROM rsvps r WHERE r.gathering_id = g.id AND r.status = 'confirmed' AND r.attended IS NULL) AS unmarked`;

/** A gathering with its location, or else its Circle's default location. */
const gatheringFrom = `gatherings g
  LEFT JOIN locations l ON l.id = g.location_id
  LEFT JOIN locations dl ON dl.circle_id = g.circle_id AND dl.is_default = 1
                         AND dl.archived_at IS NULL`;

const withWhen = (circle: Circle) => (row: Omit<GatheringRow, "when">) => ({
  ...row,
  when: describeLocal(row.startsAt, circle.timezone),
});

/** The Circle's dates still to come, soonest first. */
export async function upcomingGatherings(
  db: D1Database,
  circle: Circle,
  now: Date,
) {
  const { results } = await db
    .prepare(
      `SELECT ${gatheringColumns} FROM ${gatheringFrom}
        WHERE g.circle_id = ? AND g.status IN ('open', 'closed') AND g.starts_at > ?
        ORDER BY g.starts_at`,
    )
    .bind(circle.id, dbTime(new Date(now.getTime() - 12 * 3_600_000)))
    .all<Omit<GatheringRow, "when">>();
  return results.map(withWhen(circle));
}

/** The Circle's latest gatherings that have happened, newest first. */
export async function recentGatherings(
  db: D1Database,
  circle: Circle,
  now: Date,
  limit = 4,
) {
  const { results } = await db
    .prepare(
      `SELECT ${gatheringColumns} FROM ${gatheringFrom}
        WHERE g.circle_id = ? AND g.status != 'cancelled' AND g.starts_at <= ?
        ORDER BY g.starts_at DESC LIMIT ?`,
    )
    .bind(circle.id, dbTime(now), limit)
    .all<Omit<GatheringRow, "when">>();
  return results.map(withWhen(circle));
}

export async function gatheringOfCircle(
  db: D1Database,
  circle: Circle,
  gatheringId: string,
) {
  const row = await db
    .prepare(
      `SELECT ${gatheringColumns} FROM ${gatheringFrom} WHERE g.id = ? AND g.circle_id = ?`,
    )
    .bind(gatheringId, circle.id)
    .first<Omit<GatheringRow, "when">>();
  return row ? withWhen(circle)(row) : null;
}

export type Badge = "first time" | "returning" | "regular";

export type Guest = {
  rsvpId: number;
  personId: number;
  name: string;
  email: string | null;
  phone: string | null;
  status: "confirmed" | "waitlist" | "pending";
  source: string;
  overCapacity: number;
  attended: number | null;
  broughtBy: string | null;
  /** New to Where Grace Abounds in this city, returning, or a regular. */
  badge: Badge;
  /** Their first time at this Circle (guests move between a city's Circles). */
  newToCircle: boolean;
};

/**
 * Everyone with a place at a gathering, newcomers needing a yes first. Guests
 * move between a city's Circles, so the badge is about the city: their first
 * time with Where Grace Abounds there, returning, or a regular (the attendance
 * view). newToCircle says whether they've been to this Circle before.
 */
export async function roster(
  db: D1Database,
  circle: Circle,
  gatheringId: string,
): Promise<Guest[]> {
  const { results } = await db
    .prepare(
      `SELECT r.id AS rsvpId, p.id AS personId, p.name, p.email, p.phone, r.status, r.source,
              r.over_capacity AS overCapacity, r.attended,
              (SELECT b.name FROM people b WHERE b.id = r.invited_by_person_id) AS broughtBy,
              (SELECT COUNT(*) FROM rsvps r2
                 JOIN gatherings g2 ON g2.id = r2.gathering_id
                 JOIN circles c2 ON c2.id = g2.circle_id
                WHERE r2.person_id = r.person_id AND r2.attended = 1
                  AND c2.country = c.country AND c2.city_key = c.city_key
                  AND g2.starts_at < g.starts_at) AS visitsBefore,
              (SELECT COUNT(*) FROM rsvps r3 JOIN gatherings g3 ON g3.id = r3.gathering_id
                WHERE r3.person_id = r.person_id AND r3.attended = 1 AND g3.circle_id = ?2
                  AND g3.starts_at < g.starts_at) AS visitsHere,
              COALESCE((SELECT a.is_regular FROM attendance a
                         WHERE a.person_id = r.person_id AND a.country = c.country
                           AND a.city_key = c.city_key), 0) AS isRegular
         FROM rsvps r
         JOIN people p ON p.id = r.person_id
         JOIN gatherings g ON g.id = r.gathering_id
         JOIN circles c ON c.id = g.circle_id
        WHERE r.gathering_id = ?1 AND g.circle_id = ?2 AND r.status != 'cancelled'
        ORDER BY CASE r.status WHEN 'pending' THEN 0 WHEN 'confirmed' THEN 1 ELSE 2 END,
                 r.created_at, r.id`,
    )
    .bind(gatheringId, circle.id)
    .all<
      Omit<Guest, "badge" | "newToCircle"> & {
        visitsBefore: number;
        visitsHere: number;
        isRegular: number;
      }
    >();
  return results.map(({ visitsBefore, visitsHere, isRegular, ...guest }) => ({
    ...guest,
    badge: isRegular
      ? "regular"
      : visitsBefore > 0
        ? "returning"
        : "first time",
    newToCircle: visitsHere === 0,
  }));
}

// What Pairs do --------------------------------------------------------------

/** Says yes to a first-timer: seated if there's a chair, else waitlisted. */
export async function approve(
  deps: Deps,
  circle: Circle,
  rsvpId: number,
  actor: string,
) {
  const result = await approvePending(deps.db, rsvpId, circle.id, deps.now);
  if (!result) return null;
  const place = (await placeHolder(deps.db, rsvpId))!;
  const gatheringId = (await deps.db
    .prepare("SELECT gathering_id AS id FROM rsvps WHERE id = ?")
    .bind(rsvpId)
    .first<{ id: string }>())!.id;
  const g = (await gatheringDetails(deps.db, gatheringId))!;
  if (result === "seated") {
    await notifyPromoted(deps, g, rsvpId);
  } else if (place.email) {
    const data = await placeEmailData(deps, place, g);
    deps.later(
      deliver(
        deps,
        "waitlisted",
        { to: place.email, ...waitlistedEmail(data) },
        rsvpId,
      ),
    );
  }
  await audit(deps.db, actor, "guest.approved", circle.id, rsvpId, { result });
  return result;
}

/** Says "not this time" to a first-timer, kindly. */
export async function decline(
  deps: Deps,
  circle: Circle,
  rsvpId: number,
  actor: string,
) {
  const row = await deps.db
    .prepare(
      `UPDATE rsvps SET status = 'cancelled', cancelled_at = ?3, updated_at = ?3
        WHERE id = ?1 AND status = 'pending'
          AND gathering_id IN (SELECT id FROM gatherings WHERE circle_id = ?2)
        RETURNING gathering_id AS gatheringId`,
    )
    .bind(rsvpId, circle.id, dbTime(deps.now))
    .first<{ gatheringId: string }>();
  if (!row) return false;
  const place = await placeHolder(deps.db, rsvpId);
  const g = (await gatheringDetails(deps.db, row.gatheringId))!;
  if (place?.email) {
    deps.later(
      deliver(
        deps,
        "declined",
        {
          to: place.email,
          ...declinedEmail({
            name: place.name,
            startsAt: g.startsAt,
            timeZone: g.timeZone,
            circleName: g.circleName,
            siteUrl: deps.siteUrl,
            concernEmail: deps.concernEmail,
          }),
        },
        rsvpId,
      ),
    );
  }
  await audit(deps.db, actor, "guest.declined", circle.id, rsvpId);
  return true;
}

/** Removes a guest who's told the Pair they can't come; the chair is passed on. */
export async function removeGuest(
  deps: Deps,
  circle: Circle,
  rsvpId: number,
  actor: string,
) {
  const result = await cancelForCircle(deps.db, rsvpId, circle.id, deps.now);
  if (!result.cancelled) return false;
  if (result.promotedRsvpId) {
    const g = (await gatheringDetails(deps.db, result.gatheringId))!;
    await notifyPromoted(deps, g, result.promotedRsvpId);
  }
  await audit(deps.db, actor, "guest.removed", circle.id, rsvpId, {
    promoted: result.promotedRsvpId,
  });
  return true;
}

/** Records whether a seated guest came, once the gathering has started. */
export async function markAttended(
  db: D1Database,
  circle: Circle,
  rsvpId: number,
  attended: boolean,
  now: Date,
  actor: string,
) {
  const changed = await db
    .prepare(
      `UPDATE rsvps SET attended = ?3, updated_at = ?4
        WHERE id = ?1 AND status = 'confirmed'
          AND gathering_id IN (SELECT id FROM gatherings WHERE circle_id = ?2 AND starts_at <= ?4)`,
    )
    .bind(rsvpId, circle.id, attended ? 1 : 0, dbTime(now))
    .run();
  if (changed.meta.changes) {
    await audit(
      db,
      actor,
      attended ? "guest.came" : "guest.did_not_come",
      circle.id,
      rsvpId,
    );
  }
  return changed.meta.changes > 0;
}

export type Problem = { ok: false; problem: string };
const problem = (text: string): Problem => ({ ok: false, problem: text });

/** Adds someone who came but wasn't on the list (a gathering that's happened). */
export async function addWalkIn(
  db: D1Database,
  circle: Circle,
  gatheringId: string,
  input: { name: string; email: string },
  now: Date,
  actor: string,
): Promise<{ ok: true } | Problem> {
  const name = input.name.trim().replace(/\s+/g, " ");
  const email = input.email ? normalizeEmail(input.email) : "";
  if (!name || name.length > 80) return problem("Please give their name.");
  if (email && !looksLikeEmail(email))
    return problem("That email doesn't look right.");
  const g = await db
    .prepare(
      "SELECT id FROM gatherings WHERE id = ? AND circle_id = ? AND starts_at <= ?",
    )
    .bind(gatheringId, circle.id, dbTime(now))
    .first();
  if (!g) return problem("That gathering hasn't happened yet.");

  let personId: number;
  if (email) {
    personId = (await db
      .prepare(
        `INSERT INTO people (name, email) VALUES (?, ?)
         ON CONFLICT (email) DO UPDATE SET name = people.name RETURNING id`,
      )
      .bind(name, email)
      .first<{ id: number }>())!.id;
  } else {
    // Without an email, the same name at this Circle is taken to be them.
    const known = await db
      .prepare(
        `SELECT DISTINCT p.id FROM people p JOIN rsvps r ON r.person_id = p.id
           JOIN gatherings g ON g.id = r.gathering_id
          WHERE g.circle_id = ? AND lower(p.name) = lower(?) LIMIT 1`,
      )
      .bind(circle.id, name)
      .first<{ id: number }>();
    personId =
      known?.id ??
      (await db
        .prepare("INSERT INTO people (name) VALUES (?) RETURNING id")
        .bind(name)
        .first<{ id: number }>())!.id;
  }
  await db
    .prepare(
      `INSERT INTO rsvps (gathering_id, person_id, source, status, attended)
       VALUES (?, ?, 'pair_added', 'confirmed', 1)
       ON CONFLICT (gathering_id, person_id) DO UPDATE SET status = 'confirmed', attended = 1`,
    )
    .bind(gatheringId, personId)
    .run();
  await audit(db, actor, "guest.walked_in", circle.id, gatheringId, {
    personId,
  });
  return { ok: true };
}

export type GatheringChange = {
  date: string;
  time: string;
  capacity: string;
  /** A location's id, or "" for the Circle's default location. */
  locationId: string;
};

/**
 * Changes one date: when, where (one of the Circle's locations) and how many
 * chairs. Guests are told if it moves; anyone who already has the location
 * gets the new one if it changes; extra chairs go to the waitlist.
 */
export async function changeGathering(
  deps: Deps,
  circle: Circle,
  gatheringId: string,
  input: GatheringChange,
  actor: string,
): Promise<{ ok: true } | Problem> {
  const { db, now } = deps;
  const before = await db
    .prepare(
      `SELECT starts_at AS startsAt, capacity, location_id AS locationId
         FROM gatherings WHERE id = ? AND circle_id = ? AND status = 'open'`,
    )
    .bind(gatheringId, circle.id)
    .first<{ startsAt: string; capacity: number; locationId: number | null }>();
  if (!before) return problem("That date can't be changed any more.");

  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(input.date) ||
    !/^\d{2}:\d{2}$/.test(input.time)
  ) {
    return problem("Please give a date and a time.");
  }
  const startsAt = localToUtc(input.date, input.time, circle.timezone);
  if (startsAt <= dbTime(now)) return problem("That's in the past.");
  const capacity = Number(input.capacity);
  if (!Number.isInteger(capacity) || capacity < 1 || capacity > 200) {
    return problem("Chairs must be a number from 1 to 200.");
  }
  let locationId: number | null = null;
  if (input.locationId) {
    const found = await db
      .prepare(
        "SELECT id FROM locations WHERE id = ? AND circle_id = ? AND archived_at IS NULL",
      )
      .bind(Number(input.locationId), circle.id)
      .first<{ id: number }>();
    if (!found) return problem("Please choose one of your locations.");
    locationId = found.id;
  }

  try {
    await db
      .prepare(
        "UPDATE gatherings SET starts_at = ?, capacity = ?, location_id = ? WHERE id = ?",
      )
      .bind(startsAt, capacity, locationId, gatheringId)
      .run();
  } catch {
    return problem("There's already a gathering at that time.");
  }

  const g = (await gatheringDetails(db, gatheringId))!;
  if (startsAt !== before.startsAt) {
    const { results: guests } = await db
      .prepare(
        "SELECT id FROM rsvps WHERE gathering_id = ? AND status IN ('confirmed', 'waitlist', 'pending')",
      )
      .bind(gatheringId)
      .all<{ id: number }>();
    for (const { id } of guests) {
      const place = await placeHolder(db, id);
      if (!place?.email) continue;
      const data = await placeEmailData(deps, place, g);
      deps.later(
        deliver(
          deps,
          "moved",
          {
            to: place.email,
            ...movedEmail({ ...data, oldStartsAt: before.startsAt }),
          },
          id,
        ),
      );
    }
  }

  if (locationId !== before.locationId) {
    // Anyone who already has the location gets the new one.
    await db
      .prepare(
        "UPDATE rsvps SET address_sent_at = NULL WHERE gathering_id = ? AND status = 'confirmed'",
      )
      .bind(gatheringId)
      .run();
    if (withinAddressWindow(deps, startsAt)) sendAddressesSoon(deps);
  }

  if (capacity > before.capacity) {
    for (const id of await fillFromWaitlist(db, gatheringId, now)) {
      await notifyPromoted(deps, g, id);
    }
  }
  await audit(db, actor, "gathering.changed", circle.id, gatheringId, {
    ...input,
  });
  return { ok: true };
}

/** Skips a date. Everyone who'd signed up is told, and their places are cancelled. */
export async function skipGathering(
  deps: Deps,
  circle: Circle,
  gatheringId: string,
  actor: string,
) {
  const { db } = deps;
  const changed = await db
    .prepare(
      "UPDATE gatherings SET status = 'cancelled' WHERE id = ? AND circle_id = ? AND status = 'open'",
    )
    .bind(gatheringId, circle.id)
    .run();
  if (!changed.meta.changes) return false;
  const g = (await gatheringDetails(db, gatheringId))!;
  const { results } = await db
    .prepare(
      `UPDATE rsvps SET status = 'cancelled', cancelled_at = ?2, updated_at = ?2
        WHERE gathering_id = ?1 AND status IN ('confirmed', 'waitlist', 'pending')
        RETURNING id`,
    )
    .bind(gatheringId, dbTime(deps.now))
    .all<{ id: number }>();
  for (const { id } of results) {
    const place = await placeHolder(db, id);
    if (!place?.email) continue;
    deps.later(
      deliver(
        deps,
        "skipped",
        {
          to: place.email,
          ...skippedEmail({
            name: place.name,
            startsAt: g.startsAt,
            timeZone: g.timeZone,
            circleName: g.circleName,
            siteUrl: deps.siteUrl,
            concernEmail: deps.concernEmail,
          }),
        },
        id,
      ),
    );
  }
  await audit(db, actor, "gathering.skipped", circle.id, gatheringId, {
    told: results.length,
  });
  return true;
}

/** A location's chairs, or for "" the default location's, or else the Circle's. */
async function chairsFor(
  db: D1Database,
  circle: Circle,
  locationId: number | null,
) {
  const row = await db
    .prepare(
      `SELECT capacity FROM locations
        WHERE circle_id = ? AND archived_at IS NULL
          AND ${locationId === null ? "is_default = 1" : "id = ?"}`,
    )
    .bind(...(locationId === null ? [circle.id] : [circle.id, locationId]))
    .first<{ capacity: number }>();
  return row?.capacity ?? circle.capacity;
}

/**
 * Moves one date to another of the Circle's locations ("" for the default),
 * keeping its date and time. Its chairs become the new location's, as when
 * choosing a location on the date's page.
 */
export async function moveToLocation(
  deps: Deps,
  circle: Circle,
  gatheringId: string,
  locationId: string,
  actor: string,
): Promise<{ ok: true } | Problem> {
  const g = await gatheringOfCircle(deps.db, circle, gatheringId);
  if (!g || g.status !== "open")
    return problem("That date can't be changed any more.");
  const id = locationId ? Number(locationId) : null;
  if (id === g.locationId) return { ok: true };
  return changeGathering(
    deps,
    circle,
    gatheringId,
    {
      date: localDate(new Date(g.startsAt), circle.timezone),
      time: localTime(g.startsAt, circle.timezone),
      capacity: String(await chairsFor(deps.db, circle, id)),
      locationId,
    },
    actor,
  );
}

export type NewGathering = {
  /** Local date, e.g. "2027-03-19". */
  date: string;
  /** Local time, e.g. "19:00". */
  time: string;
  /** A location's id, or "" for the Circle's default location. */
  locationId: string;
};

/**
 * Adds a date by hand, beside the ones the rhythm opens: e.g. a one-off
 * evening, or any date for a Circle without a rhythm. Its chairs come from
 * its location. The rhythm won't open a second date on the same day.
 */
export async function addGathering(
  db: D1Database,
  circle: Circle,
  input: NewGathering,
  now: Date,
  actor: string,
): Promise<{ ok: true; id: string } | Problem> {
  if (circle.status !== "active") {
    return problem(
      circle.status === "resting"
        ? "You're resting for a season. Turn that off in Settings to add dates."
        : "This Circle isn't taking new dates.",
    );
  }
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(input.date) ||
    !/^([01]\d|2[0-3]):[0-5]\d$/.test(input.time)
  ) {
    return problem("Please give a date and a time.");
  }
  const startsAt = localToUtc(input.date, input.time, circle.timezone);
  if (startsAt <= dbTime(now)) return problem("That's in the past.");
  if (startsAt > dbTime(new Date(now.getTime() + 366 * 86_400_000)))
    return problem("Dates can be added up to a year ahead.");

  let locationId: number | null = null;
  if (input.locationId) {
    const found = await db
      .prepare(
        "SELECT id FROM locations WHERE id = ? AND circle_id = ? AND archived_at IS NULL",
      )
      .bind(Number(input.locationId), circle.id)
      .first<{ id: number }>();
    if (!found) return problem("Please choose one of your locations.");
    locationId = found.id;
  }

  // One gathering a day: the local day runs from midnight to midnight.
  const nextDay = new Date(`${input.date}T00:00:00Z`);
  nextDay.setUTCDate(nextDay.getUTCDate() + 1);
  const sameDay = await db
    .prepare(
      `SELECT 1 FROM gatherings WHERE circle_id = ? AND status IN ('open', 'closed')
          AND starts_at >= ? AND starts_at < ?`,
    )
    .bind(
      circle.id,
      localToUtc(input.date, "00:00", circle.timezone),
      localToUtc(nextDay.toISOString().slice(0, 10), "00:00", circle.timezone),
    )
    .first();
  if (sameDay) return problem("You already have a gathering on that day.");

  // The rhythm's ids are "<slug>-<date>", so taking that id stops the rhythm
  // opening the same day again. A skipped date keeps its id, hence the suffix.
  const capacity = await chairsFor(db, circle, locationId);
  // A date skipped at that very time comes back, rather than clashing with it.
  const reopened = await db
    .prepare(
      `UPDATE gatherings SET status = 'open', capacity = ?, location_id = ?
        WHERE circle_id = ? AND starts_at = ? AND status = 'cancelled'
        RETURNING id`,
    )
    .bind(capacity, locationId, circle.id, startsAt)
    .first<{ id: string }>();
  if (reopened) {
    await audit(db, actor, "gathering.added", circle.id, reopened.id, {
      ...input,
    });
    return { ok: true, id: reopened.id };
  }
  for (let n = 1; n <= 5; n++) {
    const id = `${circle.slug}-${input.date}${n === 1 ? "" : `-${n}`}`;
    const added = await db
      .prepare(
        `INSERT INTO gatherings (id, circle_id, starts_at, capacity, location_id, status, origin, created_by)
         VALUES (?, ?, ?, ?, ?, 'open', 'pair', ?)
         ON CONFLICT DO NOTHING`,
      )
      .bind(id, circle.id, startsAt, capacity, locationId, actor)
      .run();
    if (added.meta.changes) {
      await audit(db, actor, "gathering.added", circle.id, id, { ...input });
      return { ok: true, id };
    }
  }
  return problem("There's already a gathering at that time.");
}

/** How many messages a Pair can send about one date in a day. */
export const MESSAGES_PER_DAY = 3;
/** The gap between sends, to stay inside Resend's rate limit. */
const SEND_GAP_MS = 300;

export type GuestMessage = {
  subject: string;
  message: string;
  /** Send to the waitlist too, not only those with a chair. */
  includeWaitlist: boolean;
};

/**
 * Who a message about a date goes to: those with a chair (after the evening,
 * not anyone marked as not having come), and the waitlist if asked. Only
 * people with an email; newcomers still waiting for a yes aren't included.
 */
export function messageRecipients(guests: Guest[], includeWaitlist: boolean) {
  return guests.filter(
    (guest) =>
      guest.email &&
      ((guest.status === "confirmed" && guest.attended !== 0) ||
        (includeWaitlist && guest.status === "waitlist")),
  );
}

/**
 * The Pair writes to everyone at a date, e.g. "bring a dish" or "thank you
 * for coming". Each guest gets their own email in the site's look (nobody sees
 * anyone else's address), greeted by name, with replies going to the Pair
 * member who sent it. Sent one after another, after the page has answered.
 */
export async function messageGuests(
  deps: Deps,
  circle: Circle,
  gatheringId: string,
  input: GuestMessage,
  actor: string,
): Promise<{ ok: true; sent: number } | Problem> {
  const { db } = deps;
  const subject = input.subject.trim();
  const message = input.message.trim().replace(/\r\n/g, "\n");
  if (!subject || subject.length > 120)
    return problem("Please give a subject, up to 120 characters.");
  if (!message || message.length > 5000)
    return problem("Please write a message, up to 5,000 characters.");

  const g = await gatheringOfCircle(db, circle, gatheringId);
  if (!g || g.status === "cancelled")
    return problem("That date isn't going ahead, so there's nobody to tell.");

  const since = dbTime(new Date(deps.now.getTime() - 86_400_000));
  const recent = await db
    .prepare(
      `SELECT COUNT(*) AS n FROM audit_log
        WHERE action = 'guests.messaged' AND subject = ? AND created_at > ?`,
    )
    .bind(gatheringId, since)
    .first<{ n: number }>();
  if ((recent?.n ?? 0) >= MESSAGES_PER_DAY) {
    return problem(
      `You've sent ${MESSAGES_PER_DAY} messages about this date today. Please wait until tomorrow, or reply to guests directly.`,
    );
  }

  const recipients = messageRecipients(
    await roster(db, circle, gatheringId),
    input.includeWaitlist,
  );
  if (!recipients.length) return problem("Nobody with an email to send to.");

  const day = g.when.split(",")[0]!;
  const paragraphs = message
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);
  const emails = recipients.map((guest) => ({
    rsvpId: guest.rsvpId,
    email: {
      to: guest.email!,
      replyTo: actor,
      ...render({
        subject,
        preheader: paragraphs[0]!.slice(0, 120),
        heading: subject,
        blocks: [
          { p: `Hi ${guest.name.split(" ")[0]},` },
          ...paragraphs.map((p) => ({ p })),
          {
            small: `From ${circle.pairNames}, your hosts at ${circle.name} on ${day}. Reply to this email to reach them.`,
          },
        ],
      }),
    },
  }));
  deps.later(
    (async () => {
      for (const [i, { rsvpId, email }] of emails.entries()) {
        if (i > 0) await new Promise((r) => setTimeout(r, SEND_GAP_MS));
        await deliver(deps, "pair_message", email, rsvpId);
      }
    })(),
  );
  await audit(db, actor, "guests.messaged", circle.id, gatheringId, {
    subject,
    sent: emails.length,
    includeWaitlist: input.includeWaitlist,
  });
  return { ok: true, sent: emails.length };
}

export type SettingsInput = {
  name: string;
  /** Where in the city, shown publicly, e.g. "Romsey". */
  area: string;
  pairNames: string;
  pairPhone: string;
  rhythmWeek: string;
  rhythmWeekday: string;
  rhythmTime: string;
  capacity: string;
  /** Months the rhythm skips, e.g. ["January", "April", "September"]. */
  pausedMonths: string[];
  approveFirstTimers: boolean;
  resting: boolean;
};

/**
 * Saves the Circle's settings. Resting removes the addresses of all its
 * locations, as Pairs are promised they're only kept while the Circle meets.
 */
export async function saveSettings(
  db: D1Database,
  circle: Circle,
  input: SettingsInput,
  actor: string,
): Promise<{ ok: true } | Problem> {
  const name = input.name.trim();
  const pairNames = input.pairNames.trim();
  if (!name || name.length > 80)
    return problem("Please give the Circle a name.");
  if (!pairNames || pairNames.length > 80)
    return problem("Please give the Pair's names.");
  if (input.area.trim().length > 60)
    return problem("The area can be up to 60 characters.");
  if (
    input.pausedMonths.some((m) => !(MONTHS as readonly string[]).includes(m))
  ) {
    return problem("Please choose months from the list.");
  }
  if (input.pausedMonths.length >= 12)
    return problem("A rhythm can't pause every month.");
  if (input.pairPhone.trim().length > 30)
    return problem("That phone number is too long.");

  const noRhythm = !input.rhythmWeek;
  if (!noRhythm) {
    if (!(WEEKS as readonly string[]).includes(input.rhythmWeek))
      return problem("Please choose a week.");
    if (!(WEEKDAYS as readonly string[]).includes(input.rhythmWeekday))
      return problem("Please choose a day.");
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(input.rhythmTime))
      return problem("Please give a time, like 19:00.");
  }
  const capacity = Number(input.capacity);
  if (!Number.isInteger(capacity) || capacity < 1 || capacity > 200) {
    return problem("Chairs must be a number from 1 to 200.");
  }
  if (circle.status === "paused") return problem("HQ has paused this Circle.");

  const status = input.resting
    ? "resting"
    : circle.status === "pending"
      ? "pending"
      : "active";
  await db
    .prepare(
      `UPDATE circles SET name = ?, area = ?, pair_names = ?, pair_phone = ?,
              rhythm_week = ?, rhythm_weekday = ?, rhythm_time = ?, rhythm_paused_months = ?,
              capacity = ?, approve_first_timers = ?,
              status = ?
        WHERE id = ?`,
    )
    .bind(
      name,
      input.area.trim() || null,
      pairNames,
      input.pairPhone.trim() || null,
      noRhythm ? null : input.rhythmWeek,
      noRhythm ? null : input.rhythmWeekday,
      noRhythm ? null : input.rhythmTime,
      MONTHS.filter((m) => input.pausedMonths.includes(m)).join(",") || null,
      capacity,
      input.approveFirstTimers ? 1 : 0,
      status,
      circle.id,
    )
    .run();
  if (input.resting) await forgetLocations(db, circle, actor);
  await audit(db, actor, "circle.settings_saved", circle.id, circle.slug, {
    status,
  });
  return { ok: true };
}

export type CityNight = {
  /** Local date, e.g. "2027-02-12". */
  night: string;
  circles: number;
  chairs: number;
  seated: number;
  waiting: number;
  /** Seated guests who've never been to a gathering in the city. */
  newFaces: number;
};

/**
 * The city at a glance: for each upcoming night, how many Circles meet, chairs,
 * seats taken, people waiting, and new faces. A city that keeps filling up is
 * the sign another Pair is needed.
 */
export async function cityNights(
  db: D1Database,
  country: string,
  cityKey: string,
  now: Date,
  limit = 3,
): Promise<CityNight[]> {
  const { results } = await db
    .prepare(
      `SELECT substr(g.starts_at, 1, 10) AS night,
              COUNT(DISTINCT g.circle_id) AS circles,
              SUM(g.capacity) AS chairs,
              SUM((SELECT COUNT(*) FROM rsvps r WHERE r.gathering_id = g.id AND r.status = 'confirmed')) AS seated,
              SUM((SELECT COUNT(*) FROM rsvps r WHERE r.gathering_id = g.id AND r.status IN ('waitlist', 'pending'))) AS waiting,
              SUM((SELECT COUNT(*) FROM rsvps r WHERE r.gathering_id = g.id AND r.status = 'confirmed'
                     AND NOT EXISTS (SELECT 1 FROM attendance a WHERE a.person_id = r.person_id
                                       AND a.country = c.country AND a.city_key = c.city_key))) AS newFaces
         FROM gatherings g JOIN circles c ON c.id = g.circle_id
        WHERE c.country = ? AND c.city_key = ? AND c.status = 'active'
          AND g.status = 'open' AND g.starts_at > ?
        GROUP BY night ORDER BY night LIMIT ?`,
    )
    .bind(country, cityKey, dbTime(now), limit)
    .all<CityNight>();
  return results;
}

/** How long before a gathering the overview starts asking for its location. */
export const LOCATION_WARNING_DAYS = 14;

/** Upcoming dates within two weeks with no address to send guests yet. */
export function datesWithoutLocation(
  upcoming: GatheringRow[],
  now: Date,
): GatheringRow[] {
  const soon = now.getTime() + LOCATION_WARNING_DAYS * 86_400_000;
  return upcoming.filter(
    (g) =>
      !g.hasAddress &&
      new Date(g.startsAt).getTime() <= soon &&
      g.status === "open",
  );
}

// Locations -------------------------------------------------------------------
// Each Circle's list of places it meets. A gathering points to one (or, with
// none chosen, the default). Addresses are private: emailed only to seated
// guests, two days before, and deleted when a location is removed or the
// Circle rests.

export type Location = {
  id: number;
  label: string;
  address: string | null;
  arrivalNotes: string | null;
  capacity: number;
  isDefault: number;
  /** Upcoming dates that meet there. */
  upcoming: number;
  /** When it was last used, if ever. */
  lastUsed: string | null;
};

/** Gatherings that meet at a location (chosen, or by default). */
const meetsAt = `(g.location_id = l.id OR (g.location_id IS NULL AND l.is_default = 1
                   AND g.circle_id = l.circle_id))`;

/** The Circle's places: the default first, then the most recently used. */
export async function listLocations(
  db: D1Database,
  circle: Circle,
  now: Date,
): Promise<Location[]> {
  const { results } = await db
    .prepare(
      `SELECT l.id, l.label, l.address, l.arrival_notes AS arrivalNotes, l.capacity,
              l.is_default AS isDefault,
              (SELECT COUNT(*) FROM gatherings g
                WHERE g.status = 'open' AND g.starts_at > ?2 AND ${meetsAt}) AS upcoming,
              (SELECT MAX(g.starts_at) FROM gatherings g
                WHERE g.starts_at <= ?2 AND g.status != 'cancelled' AND ${meetsAt}) AS lastUsed
         FROM locations l
        WHERE l.circle_id = ?1 AND l.archived_at IS NULL
        ORDER BY l.is_default DESC, lastUsed DESC, l.label`,
    )
    .bind(circle.id, dbTime(now))
    .all<Location>();
  return results;
}

export type LocationInput = {
  label: string;
  address: string;
  arrivalNotes: string;
  capacity: string;
  isDefault: boolean;
};

/**
 * Adds a location, or saves changes to one (by id). If its address changes,
 * guests who already had it are sent the corrected one.
 */
export async function saveLocation(
  deps: Deps,
  circle: Circle,
  id: number | null,
  input: LocationInput,
  actor: string,
): Promise<{ ok: true; id: number } | Problem> {
  const { db } = deps;
  const label = input.label.trim();
  const address = input.address.trim();
  const arrivalNotes = input.arrivalNotes.trim() || null;
  if (!label || label.length > 80) {
    return problem("Please give the location a name you'll recognise.");
  }
  if (!address || address.length > 500) {
    return problem("Please give its address (up to 500 characters).");
  }
  if ((arrivalNotes?.length ?? 0) > 500) {
    return problem("Arrival notes can be up to 500 characters.");
  }
  const capacity = Number(input.capacity);
  if (!Number.isInteger(capacity) || capacity < 1 || capacity > 200) {
    return problem("Chairs must be a number from 1 to 200.");
  }

  let savedId: number;
  let changed = false;
  if (id) {
    const before = await db
      .prepare(
        `SELECT address, arrival_notes AS arrivalNotes FROM locations
          WHERE id = ? AND circle_id = ? AND archived_at IS NULL`,
      )
      .bind(id, circle.id)
      .first<{ address: string | null; arrivalNotes: string | null }>();
    if (!before) return problem("That location isn't there any more.");
    await db
      .prepare(
        "UPDATE locations SET label = ?, address = ?, arrival_notes = ?, capacity = ? WHERE id = ?",
      )
      .bind(label, address, arrivalNotes, capacity, id)
      .run();
    changed =
      before.address !== address || before.arrivalNotes !== arrivalNotes;
    savedId = id;
  } else {
    savedId = (await db
      .prepare(
        `INSERT INTO locations (circle_id, label, address, arrival_notes, capacity)
         VALUES (?, ?, ?, ?, ?) RETURNING id`,
      )
      .bind(circle.id, label, address, arrivalNotes, capacity)
      .first<{ id: number }>())!.id;
  }
  if (input.isDefault) {
    await db.batch([
      db
        .prepare("UPDATE locations SET is_default = 0 WHERE circle_id = ?")
        .bind(circle.id),
      db
        .prepare(
          "UPDATE locations SET is_default = 1 WHERE id = ? AND circle_id = ?",
        )
        .bind(savedId, circle.id),
    ]);
  }

  if (changed) {
    await db
      .prepare(
        `UPDATE rsvps SET address_sent_at = NULL
          WHERE status = 'confirmed' AND address_sent_at IS NOT NULL
            AND gathering_id IN (SELECT g.id FROM gatherings g, locations l
                                  WHERE l.id = ?1 AND g.status = 'open' AND g.starts_at > ?2
                                    AND ${meetsAt})`,
      )
      .bind(savedId, dbTime(deps.now))
      .run();
    sendAddressesSoon(deps);
  }
  await audit(
    db,
    actor,
    id ? "location.changed" : "location.added",
    circle.id,
    savedId,
    {
      label,
    },
  );
  return { ok: true, id: savedId };
}

/**
 * Removes a location: its address is deleted and it leaves the list. Refused
 * while an upcoming date still meets there.
 */
export async function removeLocation(
  db: D1Database,
  circle: Circle,
  id: number,
  now: Date,
  actor: string,
): Promise<{ ok: true } | Problem> {
  const inUse = await db
    .prepare(
      `SELECT 1 FROM gatherings g, locations l
        WHERE l.id = ? AND l.circle_id = ? AND g.status = 'open' AND g.starts_at > ?
          AND ${meetsAt} LIMIT 1`,
    )
    .bind(id, circle.id, dbTime(now))
    .first();
  if (inUse) {
    return problem(
      "An upcoming date meets there. Choose another location for it first.",
    );
  }
  const changed = await db
    .prepare(
      `UPDATE locations SET address = NULL, arrival_notes = NULL, is_default = 0, archived_at = ?
        WHERE id = ? AND circle_id = ? AND archived_at IS NULL`,
    )
    .bind(dbTime(now), id, circle.id)
    .run();
  if (!changed.meta.changes)
    return problem("That location isn't there any more.");
  await audit(db, actor, "location.removed", circle.id, id);
  return { ok: true };
}

/** Deletes every location's address, when the Circle rests. */
async function forgetLocations(db: D1Database, circle: Circle, actor: string) {
  await db
    .prepare(
      `UPDATE locations SET address = NULL, arrival_notes = NULL, is_default = 0,
              archived_at = COALESCE(archived_at, strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
        WHERE circle_id = ?`,
    )
    .bind(circle.id)
    .run();
  await audit(db, actor, "locations.forgotten", circle.id, circle.slug);
}

// People ----------------------------------------------------------------------
// Everyone who's had a place at the Circle, and each person's sessions across
// the city, so a Pair can see who's returning and correct the record after the
// event. A Pair sees only people who've had a place at their own Circle.

export type CirclePerson = {
  id: number;
  name: string;
  email: string | null;
  /** Gathering nights they came to, anywhere in the city. */
  timesInCity: number;
  /** Times they came to this Circle. */
  timesHere: number;
  lastCame: string | null;
  isRegular: number;
};

const cityVisits = (
  person: string,
) => `(SELECT COUNT(DISTINCT substr(gv.starts_at, 1, 10))
    FROM rsvps rv JOIN gatherings gv ON gv.id = rv.gathering_id
    JOIN circles cv ON cv.id = gv.circle_id
   WHERE rv.person_id = ${person} AND rv.attended = 1
     AND cv.country = ?2 AND cv.city_key = ?3)`;

export async function circlePeople(
  db: D1Database,
  circle: Circle,
): Promise<CirclePerson[]> {
  const { results } = await db
    .prepare(
      `SELECT p.id, p.name, p.email,
              ${cityVisits("p.id")} AS timesInCity,
              (SELECT COUNT(*) FROM rsvps rh JOIN gatherings gh ON gh.id = rh.gathering_id
                WHERE rh.person_id = p.id AND rh.attended = 1 AND gh.circle_id = ?1) AS timesHere,
              (SELECT MAX(gl.starts_at) FROM rsvps rl JOIN gatherings gl ON gl.id = rl.gathering_id
                 JOIN circles cl ON cl.id = gl.circle_id
                WHERE rl.person_id = p.id AND rl.attended = 1
                  AND cl.country = ?2 AND cl.city_key = ?3) AS lastCame,
              COALESCE((SELECT a.is_regular FROM attendance a WHERE a.person_id = p.id
                          AND a.country = ?2 AND a.city_key = ?3), 0) AS isRegular
         FROM people p
        WHERE p.id IN (SELECT r.person_id FROM rsvps r JOIN gatherings g ON g.id = r.gathering_id
                        WHERE g.circle_id = ?1 AND r.status != 'cancelled')
        ORDER BY lastCame IS NULL, lastCame DESC, p.name`,
    )
    .bind(circle.id, circle.country, cityKey(circle.city))
    .all<CirclePerson>();
  return results;
}

export type Session = {
  gatheringId: string;
  startsAt: string;
  when: string;
  circleName: string;
  area: string | null;
  /** Their place at it, if they had one. */
  rsvpId: number | null;
  status: string | null;
  attended: number | null;
  /** One of this Circle's gatherings, which the Pair can correct. */
  ours: number;
};

export type PersonHistory = {
  person: CirclePerson;
  /** Gatherings they came to or had a place at, newest first. */
  sessions: Session[];
  /** This Circle's past gatherings they're not recorded at, to add. */
  addable: Session[];
};

export async function personHistory(
  db: D1Database,
  circle: Circle,
  personId: number,
  now: Date,
): Promise<PersonHistory | null> {
  const person = (await circlePeople(db, circle)).find(
    (p) => p.id === personId,
  );
  if (!person) return null;
  const { results } = await db
    .prepare(
      `SELECT g.id AS gatheringId, g.starts_at AS startsAt, c.name AS circleName, c.area,
              r.id AS rsvpId, r.status, r.attended, g.circle_id = ?1 AS ours
         FROM gatherings g JOIN circles c ON c.id = g.circle_id
         LEFT JOIN rsvps r ON r.gathering_id = g.id AND r.person_id = ?4
        WHERE g.status != 'cancelled' AND c.country = ?2 AND c.city_key = ?3
          AND (r.id IS NOT NULL AND (r.attended = 1 OR g.circle_id = ?1)
               OR (g.circle_id = ?1 AND g.starts_at <= ?5))
        ORDER BY g.starts_at DESC`,
    )
    .bind(
      circle.id,
      circle.country,
      cityKey(circle.city),
      personId,
      dbTime(now),
    )
    .all<Omit<Session, "when">>();
  const sessions = results.map((s) => ({
    ...s,
    when: describeLocal(s.startsAt, circle.timezone),
  }));
  return {
    person,
    sessions: sessions.filter(
      (s) => s.rsvpId !== null && s.status !== "cancelled",
    ),
    addable: sessions.filter(
      (s) =>
        s.ours &&
        (s.rsvpId === null || s.status === "cancelled") &&
        s.startsAt <= dbTime(now),
    ),
  };
}

/** Records that someone came to one of this Circle's past gatherings. */
export async function addPastSession(
  db: D1Database,
  circle: Circle,
  personId: number,
  gatheringId: string,
  now: Date,
  actor: string,
): Promise<boolean> {
  const allowed = await db
    .prepare(
      "SELECT 1 FROM gatherings WHERE id = ? AND circle_id = ? AND starts_at <= ?",
    )
    .bind(gatheringId, circle.id, dbTime(now))
    .first();
  if (
    !allowed ||
    !(await circlePeople(db, circle)).some((p) => p.id === personId)
  )
    return false;
  await db
    .prepare(
      `INSERT INTO rsvps (gathering_id, person_id, source, status, attended)
       VALUES (?, ?, 'pair_added', 'confirmed', 1)
       ON CONFLICT (gathering_id, person_id) DO UPDATE SET status = 'confirmed', attended = 1`,
    )
    .bind(gatheringId, personId)
    .run();
  await audit(db, actor, "guest.session_added", circle.id, gatheringId, {
    personId,
  });
  return true;
}
