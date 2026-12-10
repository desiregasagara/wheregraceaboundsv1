// Locations: each Circle's list of places it meets. A gathering points to one (or, with
// none chosen, the default). Addresses are private: emailed only to seated
// guests, two days before, and deleted (with its host's name and email) when
// a location is removed or the Circle rests.

import { dbTime } from "../time";
import { audit, problem, type Problem } from "./audit";
import { looksLikeEmail, normalizeEmail } from "./auth";
import { sendAddressesSoon, type Deps } from "./places";
import type { Circle } from "./workspace";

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
  /** Whose home it is, if it's someone's: they get the host emails. */
  hostName: string | null;
  hostEmail: string | null;
  /** What the host last said the morning after: "again" or "rest". */
  hostAnswer: "again" | "rest" | null;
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
              l.is_default AS isDefault, l.host_name AS hostName, l.host_email AS hostEmail,
              (SELECT g.host_answer FROM gatherings g
                WHERE g.host_answer IS NOT NULL AND ${meetsAt}
                ORDER BY g.host_answer_at DESC LIMIT 1) AS hostAnswer,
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
  /** Whose home it is (optional); their email gets the host emails. */
  hostName?: string;
  hostEmail?: string;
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
  const hostName = input.hostName?.trim() || null;
  const hostEmail = input.hostEmail?.trim()
    ? normalizeEmail(input.hostEmail)
    : null;
  if ((hostName?.length ?? 0) > 80)
    return problem("The host's name can be up to 80 characters.");
  if (hostEmail && !looksLikeEmail(hostEmail))
    return problem("Please check the host's email address.");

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
        `UPDATE locations SET label = ?, address = ?, arrival_notes = ?, capacity = ?,
                host_name = ?, host_email = ? WHERE id = ?`,
      )
      .bind(label, address, arrivalNotes, capacity, hostName, hostEmail, id)
      .run();
    changed =
      before.address !== address || before.arrivalNotes !== arrivalNotes;
    savedId = id;
  } else {
    savedId = (await db
      .prepare(
        `INSERT INTO locations (circle_id, label, address, arrival_notes, capacity,
                                host_name, host_email)
         VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id`,
      )
      .bind(
        circle.id,
        label,
        address,
        arrivalNotes,
        capacity,
        hostName,
        hostEmail,
      )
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
        `UPDATE rsvps SET address_sent_at = NULL, address_changed = 1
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
      `UPDATE locations SET address = NULL, arrival_notes = NULL, host_name = NULL,
              host_email = NULL, is_default = 0, archived_at = ?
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
export async function forgetLocations(
  db: D1Database,
  circle: Circle,
  actor: string,
) {
  await db
    .prepare(
      `UPDATE locations SET address = NULL, arrival_notes = NULL, host_name = NULL,
              host_email = NULL, is_default = 0,
              archived_at = COALESCE(archived_at, strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
        WHERE circle_id = ?`,
    )
    .bind(circle.id)
    .run();
  await audit(db, actor, "locations.forgotten", circle.id, circle.slug);
}
