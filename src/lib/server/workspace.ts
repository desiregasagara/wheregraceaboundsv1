// The Pair workspace (/circle): what a Pair sees about their Circle and its
// dates, and what they can do with them. Locations, people and messaging
// guests have their own files (locations.ts, people.ts, guest-messages.ts). Every action checks the place or gathering belongs to the
// Circle, and is recorded in audit_log. Emails go through places.ts, so they
// match the ones guests get anyway.

import { MONTHS, WEEKDAYS, WEEKS } from "../schedule";
import {
  checkPlace,
  movePlaceStatements,
  type PlaceInput,
} from "./circle-place";
import {
  dbTime,
  describeLocal,
  localDate,
  localTime,
  localToUtc,
} from "../time";
import { normalizeEmail, looksLikeEmail } from "./auth";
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
  wordingFor,
  type Deps,
} from "./places";
import { approvePending, cancelForCircle, fillFromWaitlist } from "./seats";
import { audit, problem, type Problem } from "./audit";
import { forgetLocations } from "./locations";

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
  /** Chairs at each date kept for people the Pair invites (see hasChairFor). */
  inviteChairs: number;
  /** The Circle whose Pair commissioned this one, if any. */
  parentCircleId: string | null;
  /** Until when that Pair walk with it (discipling.ts). */
  walkWithUntil: string | null;
  /** When its mentor or HQ last chose to walk with it longer (discipling.ts). */
  walkWithExtendedAt: string | null;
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
              area, country, rhythm_paused_months AS pausedMonths,
              invite_chairs AS inviteChairs, parent_circle_id AS parentCircleId,
              walk_with_until AS walkWithUntil,
              walk_with_extended_at AS walkWithExtendedAt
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
  /** Of those seated, how many came from the website (the rest were invited). */
  seatedWebsite: number;
  waitlist: number;
  pending: number;
  /** Seated guests whose attendance hasn't been marked yet (past gatherings). */
  unmarked: number;
  /** Whose home it is, if it's someone's (the location's host). */
  hostName: string | null;
  /** When the host tapped "Looks good", if they have. */
  hostOkAt: string | null;
  /** The morning after: "again" (happy to host again) or "rest". */
  hostAnswer: "again" | "rest" | null;
  /** A link to the evening's photos, for guests' thank-you (thanks-emails.ts). */
  photosUrl: string | null;
  /** When the first of its guests was thanked, if they have been. */
  thankedAt: string | null;
};

const gatheringColumns = `g.id, g.starts_at AS startsAt, g.status, g.capacity,
  g.location_id AS locationId,
  CASE WHEN g.location_id IS NOT NULL THEN l.label ELSE dl.label END AS locationLabel,
  (CASE WHEN g.location_id IS NOT NULL THEN l.address ELSE dl.address END) IS NOT NULL AS hasAddress,
  (SELECT COUNT(*) FROM rsvps r WHERE r.gathering_id = g.id AND r.status = 'confirmed') AS seated,
  (SELECT COUNT(*) FROM rsvps r WHERE r.gathering_id = g.id AND r.status = 'confirmed' AND r.source = 'public') AS seatedWebsite,
  (SELECT COUNT(*) FROM rsvps r WHERE r.gathering_id = g.id AND r.status = 'waitlist') AS waitlist,
  (SELECT COUNT(*) FROM rsvps r WHERE r.gathering_id = g.id AND r.status = 'pending') AS pending,
  (SELECT COUNT(*) FROM rsvps r WHERE r.gathering_id = g.id AND r.status = 'confirmed' AND r.attended IS NULL) AS unmarked,
  CASE WHEN g.location_id IS NOT NULL THEN l.host_name ELSE dl.host_name END AS hostName,
    g.host_ok_at AS hostOkAt, g.host_answer AS hostAnswer, g.photos_url AS photosUrl,
  (SELECT MIN(r.thanks_sent_at) FROM rsvps r WHERE r.gathering_id = g.id) AS thankedAt`;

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
        {
          to: place.email,
          ...waitlistedEmail(data, await wordingFor(deps)),
        },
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
          ...declinedEmail(
            {
              name: place.name,
              startsAt: g.startsAt,
              timeZone: g.timeZone,
              circleName: g.circleName,
              siteUrl: deps.siteUrl,
              concernEmail: deps.concernEmail,
            },
            await wordingFor(deps),
          ),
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

type GatheringChange = {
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
            ...movedEmail(
              { ...data, oldStartsAt: before.startsAt },
              await wordingFor(deps),
            ),
          },
          id,
        ),
      );
    }
  }

  if (locationId !== before.locationId || startsAt !== before.startsAt) {
    // A new place or time: its host hears about it, and is briefed, afresh.
    await db
      .prepare(
        `UPDATE gatherings SET host_note_sent_at = NULL, host_ok_at = NULL,
                host_brief_sent_at = NULL WHERE id = ?`,
      )
      .bind(gatheringId)
      .run();
  }
  if (locationId !== before.locationId) {
    // Anyone who already has the location gets the new one, told it's changed.
    await db
      .prepare(
        `UPDATE rsvps SET address_changed = address_sent_at IS NOT NULL OR address_changed,
                address_sent_at = NULL
          WHERE gathering_id = ? AND status = 'confirmed'`,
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
          ...skippedEmail(
            {
              name: place.name,
              startsAt: g.startsAt,
              timeZone: g.timeZone,
              circleName: g.circleName,
              siteUrl: deps.siteUrl,
              concernEmail: deps.concernEmail,
            },
            await wordingFor(deps),
          ),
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

/**
 * Sets how many of each date's chairs are kept for people the Pair invites;
 * the website can fill the rest. Fewer kept means more for the website, so
 * anyone waiting is seated (and told) where there's now a chair.
 */
export async function saveInviteChairs(
  deps: Deps,
  circle: Circle,
  value: string,
  actor: string,
): Promise<{ ok: true } | Problem> {
  const chairs = Number(value);
  if (!Number.isInteger(chairs) || chairs < 0 || chairs > 200)
    return problem("Please give a number of chairs from 0 to 200.");
  if (chairs === circle.inviteChairs) return { ok: true };
  const { db, now } = deps;
  await db
    .prepare("UPDATE circles SET invite_chairs = ? WHERE id = ?")
    .bind(chairs, circle.id)
    .run();
  if (chairs < circle.inviteChairs) {
    for (const g of await upcomingGatherings(db, circle, now)) {
      if (g.status !== "open" || !g.waitlist) continue;
      const details = (await gatheringDetails(db, g.id))!;
      for (const id of await fillFromWaitlist(db, g.id, now)) {
        await notifyPromoted(deps, details, id);
      }
    }
  }
  await audit(db, actor, "circle.invite_chairs", circle.id, circle.slug, {
    chairs,
  });
  return { ok: true };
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
  /**
   * Where it meets (city, country, time zone): only until its first
   * gathering is held, since guests and dates belong to the place after that.
   */
  place?: PlaceInput | undefined;
  /** HQ can move a Circle that has met (its dates keep their local time). */
  moveAfterMeeting?: boolean | undefined;
};

/** Whether a Circle's Pair can still change where it meets: until it first meets. */
export async function canMovePlace(db: D1Database, circleId: string) {
  return (await gatheringsHeld(db, circleId)) === 0;
}

/** Gatherings a Circle has held. */
export async function gatheringsHeld(db: D1Database, circleId: string) {
  const row = await db
    .prepare(
      "SELECT COUNT(*) AS n FROM gatherings WHERE circle_id = ? AND status = 'completed'",
    )
    .bind(circleId)
    .first<{ n: number }>();
  return row?.n ?? 0;
}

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

  if (input.place) {
    const place = checkPlace(input.place);
    if (!place.ok) return place;
    const moved =
      place.city !== circle.city ||
      place.country !== circle.country ||
      place.timezone !== circle.timezone;
    if (moved) {
      if (!input.moveAfterMeeting && !(await canMovePlace(db, circle.id)))
        return problem(
          "Once a Circle has met, its place stays put. Ask HQ if it needs to move.",
        );
      await db.batch(await movePlaceStatements(db, circle, place, new Date()));
      await audit(db, actor, "circle.moved", circle.id, circle.slug, {
        city: place.city,
        country: place.country,
        timezone: place.timezone,
      });
    }
  }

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

type CityNight = {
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
const LOCATION_WARNING_DAYS = 14;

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

/**
 * What a Circle has grown to, for the line under its name: gatherings held,
 * different people who've come, and how many of them came back to it.
 */
export async function circleStory(
  db: D1Database,
  circleId: string,
): Promise<{ held: number; welcomed: number; cameBack: number }> {
  const row = await db
    .prepare(
      `WITH came AS (
         SELECT r.person_id, COUNT(*) AS times FROM rsvps r
           JOIN gatherings g ON g.id = r.gathering_id
          WHERE g.circle_id = ?1 AND g.status = 'completed' AND r.attended = 1
          GROUP BY r.person_id
       )
       SELECT (SELECT COUNT(*) FROM gatherings
                WHERE circle_id = ?1 AND status = 'completed') AS held,
              (SELECT COUNT(*) FROM came) AS welcomed,
              (SELECT COUNT(*) FROM came WHERE times >= 2) AS cameBack`,
    )
    .bind(circleId)
    .first<{ held: number; welcomed: number; cameBack: number }>();
  return row ?? { held: 0, welcomed: 0, cameBack: 0 };
}

/**
 * Sets (or, given "", clears) the link to a gathering's photos, e.g. a shared
 * album: guests who came get it in their thank-you the morning after.
 */
export async function setPhotosUrl(
  db: D1Database,
  circle: Circle,
  gatheringId: string,
  input: string,
  actor: string,
): Promise<{ ok: true } | Problem> {
  const url = input.trim();
  if (url) {
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      return problem("Please paste the whole link, starting https://");
    }
    if (parsed.protocol !== "https:" || url.length > 500)
      return problem("Please paste the whole link, starting https://");
  }
  const { meta } = await db
    .prepare(
      "UPDATE gatherings SET photos_url = ? WHERE id = ? AND circle_id = ?",
    )
    .bind(url || null, gatheringId, circle.id)
    .run();
  if (!meta.changes) return problem("That date isn't one of yours.");
  await audit(db, actor, "gathering.photos", circle.id, gatheringId, {
    set: !!url,
  });
  return { ok: true };
}
