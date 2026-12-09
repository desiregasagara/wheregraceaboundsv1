// People: everyone who's had a place at the Circle, and each person's sessions across
// the city, so a Pair can see who's returning and correct the record after the
// event. A Pair sees only people who've had a place at their own Circle.

import { cityKey } from "../city";
import { dbTime, describeLocal } from "../time";
import { audit } from "./audit";
import type { Circle } from "./workspace";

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
