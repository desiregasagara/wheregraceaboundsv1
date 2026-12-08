// Giving people a place at a gathering, the waitlist, and cancelling: the rules
// in docs/ROADMAP.md (Phase 6, "Rules the code must keep"), used by the RSVP
// form, share and friend links, the Pair's "Seat a guest", and /cancel.
//
// Every decision about a seat is made inside a single database statement, so
// two people pressing the button at once can't both get the last chair. Emails
// are sent by the callers, from what these functions return.

import { cityKey } from "../city";
import { dbTime } from "../time";
import { normalizeEmail } from "./auth";
import { readCancelToken } from "./links";

export type Source =
  "public" | "share_link" | "friend_link" | "pair_added" | "backfill";
export type PlaceStatus = "confirmed" | "waitlist" | "pending" | "cancelled";

export type PersonDetails = {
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

/**
 * Where a guest from the homepage goes: the earliest open gathering in their
 * city with a free chair, or else the earliest open one (for its waitlist).
 * Null if their city has no Circle gathering yet.
 */
export async function gatheringForCity(
  db: D1Database,
  city: string,
  now: Date = new Date(),
): Promise<string | null> {
  const row = await db
    .prepare(
      `SELECT g.id,
              g.capacity > (SELECT COUNT(*) FROM rsvps r
                             WHERE r.gathering_id = g.id AND r.status = 'confirmed') AS has_room
         FROM gatherings g JOIN circles c ON c.id = g.circle_id
        WHERE c.city_key = ? AND c.status = 'active'
          AND g.status = 'open' AND g.starts_at > ?
        ORDER BY has_room DESC, g.starts_at
        LIMIT 1`,
    )
    .bind(cityKey(city), dbTime(now))
    .first<{ id: string }>();
  return row?.id ?? null;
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

export type SeatRequest = {
  gatheringId: string;
  personId: number;
  source: Source;
  invitedByPersonId?: number | null | undefined;
  /** The Pair seating someone even though the room is full. */
  pastCapacity?: boolean | undefined;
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
                          over_capacity, created_at, updated_at)
       SELECT g.id, ?2, ?3,
              CASE
                WHEN ?3 = 'public' AND c.approve_first_timers = 1
                     AND NOT EXISTS (SELECT 1 FROM rsvps p WHERE p.person_id = ?2 AND p.attended = 1)
                  THEN 'pending'
                WHEN ?5 = 1 OR ${confirmed} < g.capacity THEN 'confirmed'
                ELSE 'waitlist'
              END,
              ?4,
              ?5 = 1 AND ${confirmed} >= g.capacity,
              ?6, ?6
         FROM gatherings g JOIN circles c ON c.id = g.circle_id
        WHERE g.id = ?1 AND g.status = 'open' AND g.starts_at > ?6
       ON CONFLICT (gathering_id, person_id) DO UPDATE SET
         source = excluded.source,
         status = excluded.status,
         invited_by_person_id = COALESCE(rsvps.invited_by_person_id, excluded.invited_by_person_id),
         over_capacity = excluded.over_capacity,
         link_version = rsvps.link_version + 1,
         address_sent_at = NULL,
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
 * Seats the first person on the waitlist if there's a chair (there may not be,
 * if the Pair seated someone past capacity). Returns their RSVP id, or null.
 */
export async function promoteNext(
  db: D1Database,
  gatheringId: string,
  now: Date = new Date(),
): Promise<number | null> {
  const at = dbTime(now);
  const row = await db
    .prepare(
      `UPDATE rsvps SET status = 'confirmed', promoted_at = ?2, updated_at = ?2
        WHERE id = (SELECT id FROM rsvps WHERE gathering_id = ?1 AND status = 'waitlist'
                     ORDER BY created_at, id LIMIT 1)
          AND (SELECT COUNT(*) FROM rsvps WHERE gathering_id = ?1 AND status = 'confirmed')
              < (SELECT capacity FROM gatherings WHERE id = ?1 AND status = 'open' AND starts_at > ?2)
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

export type CancelResult =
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
           WHEN (SELECT COUNT(*) FROM rsvps r WHERE r.gathering_id = rsvps.gathering_id
                   AND r.status = 'confirmed')
                < (SELECT capacity FROM gatherings g WHERE g.id = rsvps.gathering_id)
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
