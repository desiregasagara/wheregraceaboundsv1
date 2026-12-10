// Giving people a place at a gathering, the waitlist, and cancelling: the rules
// in docs/ROADMAP.md (Phase 6, "Rules the code must keep"), used by the RSVP
// form, share and friend links, the Pair's "Seat a guest", and /cancel.
//
// Every decision about a seat is made inside a single database statement, so
// two people pressing the button at once can't both get the last chair. Emails
// are sent by the callers, from what these functions return.

import { cityKey } from "../city";
import { dbTime, describeLocal, describeLocalDate } from "../time";
import { normalizeEmail } from "./auth";
import { readCancelToken } from "./links";

export type Source =
  "public" | "share_link" | "friend_link" | "pair_added" | "backfill";
export type PlaceStatus = "confirmed" | "waitlist" | "pending" | "cancelled";

type PersonDetails = {
  name: string;
  email: string;
  phone?: string | undefined;
  city?: string | undefined;
};

/**
 * The person with this email, created or brought up to date. A name or phone
 * given now replaces the old one, since people correct their details.
 */
export async function upsertPerson(
  db: D1Database,
  person: PersonDetails,
  now: Date = new Date(),
): Promise<number> {
  const city = person.city?.trim() || null;
  const row = await db
    .prepare(
      `INSERT INTO people (name, email, phone, city, city_key, updated_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6)
       ON CONFLICT (email) DO UPDATE SET
         name = excluded.name,
         phone = COALESCE(excluded.phone, people.phone),
         city = COALESCE(excluded.city, people.city),
         city_key = COALESCE(excluded.city_key, people.city_key),
         updated_at = excluded.updated_at
       RETURNING id`,
    )
    .bind(
      person.name.trim(),
      normalizeEmail(person.email),
      person.phone?.trim() || null,
      city,
      city ? cityKey(city) : null,
      dbTime(now),
    )
    .first<{ id: number }>();
  return row!.id;
}

/** A gathering someone from the homepage could go to. */
/** How long before a gathering its kept chairs open to the website. */
export const KEPT_UNTIL_HOURS = 48;

/**
 * How many of gathering `g`'s chairs (an SQL alias) are kept for invites at
 * `now` (an SQL time): the Circle's invite_chairs until two days before, then
 * none, so chairs invites didn't fill go to people from the website.
 */
const keptChairs = (g: string, now: string) => `(CASE
  WHEN ${g}.starts_at > strftime('%Y-%m-%dT%H:%M:%SZ', ${now}, '+${KEPT_UNTIL_HOURS} hours')
  THEN (SELECT cc.invite_chairs FROM circles cc WHERE cc.id = ${g}.circle_id)
  ELSE 0 END)`;

/** keptChairs, for showing on a page: a Circle's kept chairs for one date. */
export const keptNow = (inviteChairs: number, startsAt: string, now: Date) =>
  Date.parse(startsAt) - now.getTime() > KEPT_UNTIL_HOURS * 3_600_000
    ? inviteChairs
    : 0;

/**
 * Whether gathering `g` (an SQL alias) has a chair at `now` (an SQL time) for
 * someone who came by `source` (an SQL value). People the Pair invites (share
 * and friend links, Seat a guest) can take any chair; someone from the website
 * ('public') only those not kept for invites (keptChairs). One SQL condition,
 * so each seat is still decided in a single statement.
 */
const hasChairFor = (g: string, source: string, now: string) => `(
  (SELECT COUNT(*) FROM rsvps rc WHERE rc.gathering_id = ${g}.id AND rc.status = 'confirmed')
    < ${g}.capacity
  AND (${source} != 'public'
    OR (SELECT COUNT(*) FROM rsvps rw WHERE rw.gathering_id = ${g}.id
          AND rw.status = 'confirmed' AND rw.source = 'public')
       < MAX(0, ${g}.capacity - ${keptChairs(g, now)})))`;

type Candidate = {
  id: string;
  startsAt: string;
  /** Whether it still has a free chair (1 or 0). */
  hasRoom: number;
  /** When they last came to this gathering's Circle, or null if never. */
  lastVisit: string | null;
};

/** How far after the soonest gathering with room the shuffle looks. */
const SHUFFLE_DAYS = 7;

/**
 * Which gathering someone from the homepage gets. Guests are shuffled between
 * a city's Circles so each evening feels fresh: from the soonest gathering with
 * a free chair, any gathering with room in the following week counts, and they
 * get the Circle they've been to least recently (one they've never been to
 * first), then the earliest. If every gathering is full, they join the
 * earliest one's waitlist. Kept apart from the database so it's easy to test
 * and to change (e.g. to spread newcomers evenly later).
 */
export function chooseGathering(candidates: Candidate[]): string | null {
  const byTime = [...candidates].sort((a, b) =>
    a.startsAt.localeCompare(b.startsAt),
  );
  const withRoom = byTime.filter((c) => c.hasRoom);
  if (!withRoom.length) return byTime[0]?.id ?? null;
  const windowEnd =
    Date.parse(withRoom[0]!.startsAt) + SHUFFLE_DAYS * 86_400_000;
  const choices = withRoom.filter((c) => Date.parse(c.startsAt) <= windowEnd);
  choices.sort((a, b) => {
    if (a.lastVisit !== b.lastVisit) {
      if (a.lastVisit === null) return -1;
      if (b.lastVisit === null) return 1;
      return a.lastVisit.localeCompare(b.lastVisit);
    }
    return a.startsAt.localeCompare(b.startsAt);
  });
  return choices[0]!.id;
}

/** Where someone from the homepage asks to go: their city, maybe an evening. */
type Wanted = {
  city: string;
  /** ISO 3166 code, e.g. "GB". */
  country: string;
  /** Only gatherings on this night (a date, e.g. "2027-01-08"); empty for the soonest. */
  night?: string | null | undefined;
  personId: number;
};

/**
 * The gathering someone from the homepage gets (see chooseGathering), or null
 * if their city has no Circle gathering yet.
 */
export async function gatheringForPerson(
  db: D1Database,
  wanted: Wanted,
  now: Date = new Date(),
): Promise<string | null> {
  const night = wanted.night?.trim() || null;
  const { results } = await db
    .prepare(
      `SELECT g.id, g.starts_at AS startsAt,
              ${hasChairFor("g", "'public'", "?3")} AS hasRoom,
              (SELECT MAX(g2.starts_at) FROM rsvps r2 JOIN gatherings g2 ON g2.id = r2.gathering_id
                WHERE r2.person_id = ?4 AND r2.attended = 1 AND g2.circle_id = g.circle_id) AS lastVisit
         FROM gatherings g JOIN circles c ON c.id = g.circle_id
        WHERE c.country = ?1 AND c.city_key = ?2 AND c.status = 'active'
          AND g.status = 'open' AND g.starts_at > ?3
          AND (?5 IS NULL OR substr(g.starts_at, 1, 10) = ?5)
        ORDER BY g.starts_at`,
    )
    .bind(
      wanted.country.toUpperCase(),
      cityKey(wanted.city),
      dbTime(now),
      wanted.personId,
      night,
    )
    .all<Candidate>();
  return chooseGathering(results);
}

/**
 * The cities with a Circle meeting, as their Circles write them (e.g.
 * "Cambridge"), for the homepage's city suggestions. Names only.
 */
export async function citiesWithCircles(
  db: D1Database,
  country: string,
): Promise<string[]> {
  const { results } = await db
    .prepare(
      `SELECT MAX(city) AS city FROM circles
        WHERE country = ? AND status = 'active'
        GROUP BY city_key ORDER BY city`,
    )
    .bind(country.toUpperCase())
    .all<{ city: string }>();
  return results.map((r) => r.city);
}

/** A Circle's next open gathering, for its share link. */
export async function nextGatheringOfCircle(
  db: D1Database,
  slug: string,
  now: Date = new Date(),
): Promise<string | null> {
  const row = await db
    .prepare(
      `SELECT g.id FROM gatherings g JOIN circles c ON c.id = g.circle_id
        WHERE c.slug = ? AND c.status = 'active'
          AND g.status = 'open' AND g.starts_at > ?
        ORDER BY g.starts_at LIMIT 1`,
    )
    .bind(slug, dbTime(now))
    .first<{ id: string }>();
  return row?.id ?? null;
}

/**
 * How full an evening looks to guests, without numbers (seat counts aren't
 * shown publicly): "filling" once three or fewer chairs are left, or three
 * quarters are taken; "full" when only the waitlist is left.
 */
type Fullness = "room" | "filling" | "full";
export function fullness(seated: number, capacity: number): Fullness {
  if (seated >= capacity) return "full";
  if (capacity - seated <= 3 || seated >= capacity * 0.75) return "filling";
  return "room";
}

/**
 * How many evenings guests choose between: two, so the choice stays easy
 * (more options make deciding harder, and fewer people decide).
 */
const CHOICES = 2;

type NightChoice = {
  /** The night, e.g. "2027-01-08", as the RSVP form sends it back. */
  night: string;
  /** e.g. "Friday 8 January". */
  label: string;
  fullness: Fullness;
};

/**
 * The next evenings in a city for the homepage form to offer, and how full
 * each looks to someone from the website (only the chairs not kept for
 * invites). Each night adds up its Circles, since guests are shuffled between
 * them: it's full only when they all are.
 */
export async function nightsOfCity(
  db: D1Database,
  city: string,
  country: string,
  now: Date = new Date(),
): Promise<NightChoice[]> {
  const { results } = await db
    .prepare(
      `SELECT night, MIN(startsAt) AS startsAt, MIN(timezone) AS timezone,
              SUM(chairs) AS chairs, SUM(free) AS free
         FROM (SELECT substr(g.starts_at, 1, 10) AS night, g.starts_at AS startsAt,
                      c.timezone, MAX(0, g.capacity - ${keptChairs("g", "?3")}) AS chairs,
                      MAX(0, MIN(
                        g.capacity - (SELECT COUNT(*) FROM rsvps r WHERE r.gathering_id = g.id
                                        AND r.status = 'confirmed'),
                        MAX(0, g.capacity - ${keptChairs("g", "?3")})
                          - (SELECT COUNT(*) FROM rsvps r WHERE r.gathering_id = g.id
                               AND r.status = 'confirmed' AND r.source = 'public'))) AS free
                 FROM gatherings g JOIN circles c ON c.id = g.circle_id
                WHERE c.country = ?1 AND c.city_key = ?2 AND c.status = 'active'
                  AND g.status = 'open' AND g.starts_at > ?3)
        GROUP BY night ORDER BY night LIMIT ?4`,
    )
    .bind(country.toUpperCase(), cityKey(city), dbTime(now), CHOICES)
    .all<{
      night: string;
      startsAt: string;
      timezone: string;
      chairs: number;
      free: number;
    }>();
  return results.map((n) => ({
    night: n.night,
    label: describeLocalDate(n.startsAt, n.timezone),
    fullness: fullness(n.chairs - n.free, n.chairs),
  }));
}

type DateChoice = {
  gatheringId: string;
  /** e.g. "Friday 8 January, 7pm". */
  when: string;
  fullness: Fullness;
};

/** A Circle's next open dates, for its share link to offer. */
export async function datesOfCircle(
  db: D1Database,
  slug: string,
  now: Date = new Date(),
): Promise<DateChoice[]> {
  const { results } = await db
    .prepare(
      `SELECT g.id, g.starts_at AS startsAt, c.timezone, g.capacity,
              (SELECT COUNT(*) FROM rsvps r WHERE r.gathering_id = g.id
                 AND r.status = 'confirmed') AS seated
         FROM gatherings g JOIN circles c ON c.id = g.circle_id
        WHERE c.slug = ? AND c.status = 'active'
          AND g.status = 'open' AND g.starts_at > ?
        ORDER BY g.starts_at LIMIT ?`,
    )
    .bind(slug, dbTime(now), CHOICES)
    .all<{
      id: string;
      startsAt: string;
      timezone: string;
      capacity: number;
      seated: number;
    }>();
  return results.map((g) => ({
    gatheringId: g.id,
    when: describeLocal(g.startsAt, g.timezone),
    fullness: fullness(g.seated, g.capacity),
  }));
}

type SeatRequest = {
  gatheringId: string;
  personId: number;
  source: Source;
  invitedByPersonId?: number | null | undefined;
  /** The Pair seating someone even though the room is full. */
  pastCapacity?: boolean | undefined;
  /** Which emails they get about it (the Pair's choice); all, unless said. */
  emails?: GuestEmails | undefined;
};

/** Which emails a guest gets about their place (migration 0017). */
export type GuestEmails = {
  /** Their seat, now (and a chair opening up for them). */
  seat: boolean;
  /** The location two days before, and anything that changes. */
  updates: boolean;
  /** A thank-you the morning after, if they came. */
  thanks: boolean;
};
export const ALL_EMAILS: GuestEmails = {
  seat: true,
  updates: true,
  thanks: true,
};

export type SeatResult =
  | {
      outcome: "seated" | "waitlisted" | "pending";
      rsvpId: number;
      /** For this place's cancel link (see links.ts). */
      linkVersion: number;
      overCapacity: boolean;
    }
  /** They already have a place (or are waiting): nothing changed. */
  | { outcome: "already"; rsvpId: number; status: PlaceStatus }
  /** The gathering isn't open (closed, cancelled, or unknown). */
  | { outcome: "closed" };

const OUTCOME = {
  confirmed: "seated",
  waitlist: "waitlisted",
  pending: "pending",
} as const;

/**
 * Gives a person a place at a gathering: a seat if there's a chair, else the
 * waitlist. A newcomer from the website waits for the Pair's yes if the Circle
 * approves first-timers. Someone who cancelled can come back; someone already
 * booked keeps their place.
 */
export async function seat(
  db: D1Database,
  request: SeatRequest,
  now: Date = new Date(),
): Promise<SeatResult> {
  const at = dbTime(now);
  const confirmed = `(SELECT COUNT(*) FROM rsvps r WHERE r.gathering_id = g.id AND r.status = 'confirmed')`;
  const row = await db
    .prepare(
      `INSERT INTO rsvps (gathering_id, person_id, source, status, invited_by_person_id,
                                                    over_capacity, created_at, updated_at,
                          email_seat, email_updates, email_thanks)
       SELECT g.id, ?2, ?3,
              CASE
                WHEN ?3 = 'public' AND c.approve_first_timers = 1
                     AND NOT EXISTS (SELECT 1 FROM rsvps p WHERE p.person_id = ?2 AND p.attended = 1)
                  THEN 'pending'
                WHEN ?5 = 1 OR (${hasChairFor("g", "?3", "?6")}
                  -- Nobody jumps the queue: not while someone waiting could
                  -- have this chair (e.g. once kept chairs open).
                  AND NOT EXISTS (SELECT 1 FROM rsvps w
                                   WHERE w.gathering_id = g.id AND w.status = 'waitlist'
                                     AND w.person_id != ?2
                                     AND ${hasChairFor("g", "w.source", "?6")}))
                  THEN 'confirmed'
                ELSE 'waitlist'
              END,
              ?4,
              ?5 = 1 AND ${confirmed} >= g.capacity,
                                          ?6, ?6, ?7, ?8, ?9
         FROM gatherings g JOIN circles c ON c.id = g.circle_id
        WHERE g.id = ?1 AND g.status = 'open' AND g.starts_at > ?6
       ON CONFLICT (gathering_id, person_id) DO UPDATE SET
         source = excluded.source,
         status = excluded.status,
         invited_by_person_id = COALESCE(rsvps.invited_by_person_id, excluded.invited_by_person_id),
                  over_capacity = excluded.over_capacity,
         link_version = rsvps.link_version + 1,
         address_sent_at = NULL,
         address_changed = 0,
                  email_seat = excluded.email_seat,
         email_updates = excluded.email_updates,
         email_thanks = excluded.email_thanks,
         thanks_sent_at = NULL,
         promoted_at = NULL,
         cancelled_at = NULL,
         updated_at = excluded.updated_at
       WHERE rsvps.status = 'cancelled'
       RETURNING id, status, over_capacity, link_version`,
    )
    .bind(
      request.gatheringId,
      request.personId,
      request.source,
      request.invitedByPersonId ?? null,
      request.pastCapacity ? 1 : 0,
      at,
      ...(() => {
        const e = request.emails ?? ALL_EMAILS;
        return [e.seat ? 1 : 0, e.updates ? 1 : 0, e.thanks ? 1 : 0];
      })(),
    )
    .first<{
      id: number;
      status: "confirmed" | "waitlist" | "pending";
      over_capacity: number;
      link_version: number;
    }>();

  if (row) {
    return {
      outcome: OUTCOME[row.status],
      rsvpId: row.id,
      linkVersion: row.link_version,
      overCapacity: row.over_capacity === 1,
    };
  }
  // Nothing inserted: either they already have a place, or it isn't open.
  const existing = await db
    .prepare(
      "SELECT id, status FROM rsvps WHERE gathering_id = ? AND person_id = ?",
    )
    .bind(request.gatheringId, request.personId)
    .first<{ id: number; status: PlaceStatus }>();
  return existing && existing.status !== "cancelled"
    ? { outcome: "already", rsvpId: existing.id, status: existing.status }
    : { outcome: "closed" };
}

/**
 * Seats the first person on the waitlist there's a chair for (there may be
 * none, if the Pair seated someone past capacity; and someone from the website
 * waits while only invite chairs are free). Returns their RSVP id, or null.
 */
async function promoteNext(
  db: D1Database,
  gatheringId: string,
  now: Date = new Date(),
): Promise<number | null> {
  const at = dbTime(now);
  const row = await db
    .prepare(
      `UPDATE rsvps SET status = 'confirmed', promoted_at = ?2, updated_at = ?2
        WHERE id = (SELECT r.id FROM rsvps r JOIN gatherings g ON g.id = r.gathering_id
                     WHERE r.gathering_id = ?1 AND r.status = 'waitlist'
                       AND g.status = 'open' AND g.starts_at > ?2
                       AND ${hasChairFor("g", "r.source", "?2")}
                     ORDER BY r.created_at, r.id LIMIT 1)
        RETURNING id`,
    )
    .bind(gatheringId, at)
    .first<{ id: number }>();
  return row?.id ?? null;
}

/** Fills every free chair from the waitlist, in order. Returns who was seated. */
export async function fillFromWaitlist(
  db: D1Database,
  gatheringId: string,
  now: Date = new Date(),
): Promise<number[]> {
  const seated: number[] = [];
  for (;;) {
    const id = await promoteNext(db, gatheringId, now);
    if (id === null) return seated;
    seated.push(id);
  }
}

type CancelResult =
  | {
      cancelled: true;
      rsvpId: number;
      gatheringId: string;
      /** Whoever took the freed chair, if anyone. */
      promotedRsvpId: number | null;
    }
  /** Unknown link, or already cancelled. */
  | { cancelled: false };

/** Cancels a place (if it isn't already), and passes the chair on. */
async function cancelPlaceRow(
  db: D1Database,
  place: { id: number; gatheringId: string; status: PlaceStatus },
  now: Date,
): Promise<CancelResult> {
  // Only if it's still in the state just read, so pressing twice does nothing.
  const at = dbTime(now);
  const changed = await db
    .prepare(
      `UPDATE rsvps SET status = 'cancelled', cancelled_at = ?1, updated_at = ?1
        WHERE id = ?2 AND status = ?3`,
    )
    .bind(at, place.id, place.status)
    .run();
  if (changed.meta.changes === 0) return { cancelled: false };

  const promotedRsvpId =
    place.status === "confirmed"
      ? await promoteNext(db, place.gatheringId, now)
      : null;
  return {
    cancelled: true,
    rsvpId: place.id,
    gatheringId: place.gatheringId,
    promotedRsvpId,
  };
}

/** Cancels the place a signed cancel link names, and passes the chair on. */
export async function cancelByToken(
  db: D1Database,
  secret: string,
  token: string,
  now: Date = new Date(),
): Promise<CancelResult> {
  const link = await readCancelToken(secret, token);
  if (!link) return { cancelled: false };
  const place = await db
    .prepare(
      `SELECT id, gathering_id AS gatheringId, status FROM rsvps
        WHERE id = ? AND link_version = ? AND status != 'cancelled'`,
    )
    .bind(link.rsvpId, link.linkVersion)
    .first<{ id: number; gatheringId: string; status: PlaceStatus }>();
  return place ? cancelPlaceRow(db, place, now) : { cancelled: false };
}

/**
 * The Pair cancels a guest's place (they've said they can't come), and the
 * chair is passed on. Only for a place at one of that Circle's gatherings.
 */
export async function cancelForCircle(
  db: D1Database,
  rsvpId: number,
  circleId: string,
  now: Date = new Date(),
): Promise<CancelResult> {
  const place = await db
    .prepare(
      `SELECT r.id, r.gathering_id AS gatheringId, r.status FROM rsvps r
         JOIN gatherings g ON g.id = r.gathering_id
        WHERE r.id = ? AND g.circle_id = ? AND r.status != 'cancelled'`,
    )
    .bind(rsvpId, circleId)
    .first<{ id: number; gatheringId: string; status: PlaceStatus }>();
  return place ? cancelPlaceRow(db, place, now) : { cancelled: false };
}

/**
 * The Pair says yes to a first-timer: seated if there's a chair, else
 * waitlisted. Only for a place at one of that Circle's gatherings.
 */
export async function approvePending(
  db: D1Database,
  rsvpId: number,
  circleId: string,
  now: Date = new Date(),
): Promise<"seated" | "waitlisted" | null> {
  const row = await db
    .prepare(
      `UPDATE rsvps SET
         status = CASE
           WHEN EXISTS (SELECT 1 FROM gatherings g WHERE g.id = rsvps.gathering_id
                          AND ${hasChairFor("g", "rsvps.source", "?3")})
             THEN 'confirmed' ELSE 'waitlist' END,
         updated_at = ?3
       WHERE id = ?1 AND status = 'pending'
         AND gathering_id IN (SELECT id FROM gatherings WHERE circle_id = ?2 AND status = 'open')
       RETURNING status`,
    )
    .bind(rsvpId, circleId, dbTime(now))
    .first<{ status: "confirmed" | "waitlist" }>();
  if (!row) return null;
  return row.status === "confirmed" ? "seated" : "waitlisted";
}
