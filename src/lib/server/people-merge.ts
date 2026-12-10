// The same person, recorded twice: e.g. "Dorothy" from the attendance history
// (no email) and "Dorothy" seated tonight with her email. Seating a guest
// asks first if the name looks like someone who's come before, and the guest
// list asks about any that slipped through ("Same person?"). Saying yes
// merges the two records into one, so their history (regulars, came back,
// who they brought) stays together; saying no is remembered.
//
// Only people who've had a place at the Pair's own Circle are suggested
// (circlePeople), as everywhere else in the workspace.

import { dbTime } from "../time";
import { audit, problem, type Problem } from "./audit";
import { circlePeople } from "./people";
import type { Circle } from "./workspace";

/** A name as it's compared: no accents, case or punctuation. */
const nameKey = (name: string) =>
  name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z\s'-]/g, " ")
    .replace(/[-']/g, "")
    .split(/\s+/)
    .filter(Boolean);

/**
 * Whether two names look like the same person: the same name, or the same
 * first name where one gives only that, or a surname that matches the
 * other's initial ("Dorothy" ~ "Dorothy Smith" ~ "Dorothy S").
 */
export function looksAlike(a: string, b: string): boolean {
  const [x, y] = [nameKey(a), nameKey(b)];
  if (!x.length || !y.length || x[0] !== y[0]) return false;
  if (x.length === 1 || y.length === 1) return true;
  const [lx, ly] = [x.at(-1)!, y.at(-1)!];
  return lx === ly || lx === ly[0] || ly === lx[0];
}

export type Lookalike = {
  id: number;
  name: string;
  email: string | null;
  timesInCity: number;
  lastCame: string | null;
};

/** Pairs a Pair has said aren't the same person. */
async function distinctPairs(db: D1Database) {
  const { results } = await db
    .prepare("SELECT a, b FROM people_distinct")
    .all<{ a: number; b: number }>();
  return new Set(results.map((r) => `${r.a}:${r.b}`));
}
const pairKey = (a: number, b: number) => (a < b ? `${a}:${b}` : `${b}:${a}`);

/**
 * Everyone at this Circle whose name looks like `name`, but who isn't
 * `person` (or anyone they've been said not to be), most familiar first.
 */
export async function lookalikes(
  db: D1Database,
  circle: Circle,
  name: string,
  person: { id?: number; email?: string } = {},
): Promise<Lookalike[]> {
  const [everyone, distinct] = await Promise.all([
    circlePeople(db, circle),
    distinctPairs(db),
  ]);
  const email = person.email?.trim().toLowerCase();
  return everyone
    .filter(
      (p) =>
        p.id !== person.id &&
        !(email && p.email === email) &&
        !(person.id && distinct.has(pairKey(p.id, person.id))) &&
        looksAlike(p.name, name),
    )
    .sort((a, b) => b.timesInCity - a.timesInCity)
    .slice(0, 3);
}

/** For a whole guest list at once: each guest's lookalikes, if any. */
export async function lookalikesFor(
  db: D1Database,
  circle: Circle,
  guests: { personId: number; name: string }[],
): Promise<Map<number, Lookalike[]>> {
  const [everyone, distinct] = await Promise.all([
    circlePeople(db, circle),
    distinctPairs(db),
  ]);
  const found = new Map<number, Lookalike[]>();
  for (const g of guests) {
    const like = everyone
      .filter(
        (p) =>
          p.id !== g.personId &&
          !distinct.has(pairKey(p.id, g.personId)) &&
          looksAlike(p.name, g.name),
      )
      .sort((a, b) => b.timesInCity - a.timesInCity)
      .slice(0, 3);
    if (like.length) found.set(g.personId, like);
  }
  return found;
}

/** Remembers that two records are different people, so it isn't asked again. */
export async function markDistinct(
  db: D1Database,
  a: number,
  b: number,
): Promise<void> {
  await db
    .prepare("INSERT OR IGNORE INTO people_distinct (a, b) VALUES (?, ?)")
    .bind(Math.min(a, b), Math.max(a, b))
    .run();
}

/** The record that stands for someone now, after any merges. */
export async function currentPersonId(
  db: D1Database,
  id: number,
): Promise<number> {
  const row = await db
    .prepare("SELECT into_id AS id FROM people_merged WHERE from_id = ?")
    .bind(id)
    .first<{ id: number }>();
  return row?.id ?? id;
}

type PersonRow = {
  id: number;
  name: string;
  email: string | null;
  phone: string | null;
  city: string | null;
  cityKey: string | null;
  came: number;
};

/**
 * Merges two records of one person, both of whom have had a place at this
 * Circle. Kept: the one with an email (links in emails already sent carry
 * its id), or else the one who's come more often; the other's places,
 * history and details move to it, and links with its id still work
 * (people_merged). Their fuller name is kept.
 */
export async function mergePeople(
  db: D1Database,
  circle: Circle,
  ids: [number, number],
  actor: string,
): Promise<{ ok: true; keptId: number } | Problem> {
  if (ids[0] === ids[1]) return problem("That's the same record already.");
  const atCircle = new Set((await circlePeople(db, circle)).map((p) => p.id));
  if (!ids.every((id) => atCircle.has(id)))
    return problem("Only people who've come to your Circle can be matched.");
  const rows = await Promise.all(
    ids.map((id) =>
      db
        .prepare(
          `SELECT id, name, email, phone, city, city_key AS cityKey,
                  (SELECT COUNT(*) FROM rsvps r WHERE r.person_id = people.id AND r.attended = 1) AS came
             FROM people WHERE id = ?`,
        )
        .bind(id)
        .first<PersonRow>(),
    ),
  );
  if (!rows[0] || !rows[1]) return problem("One of them isn't on record.");
  const [keep, drop] =
    !!rows[0].email !== !!rows[1].email
      ? rows[0].email
        ? [rows[0], rows[1]]
        : [rows[1], rows[0]]
      : rows[0].came >= rows[1].came
        ? [rows[0], rows[1]]
        : [rows[1], rows[0]];
  const name =
    nameKey(drop.name).length > nameKey(keep.name).length
      ? drop.name
      : keep.name;

  // Where both have a place at the same gathering, the live one stays.
  const rank = (r: string) =>
    `CASE ${r}.status WHEN 'confirmed' THEN 4 WHEN 'pending' THEN 3 WHEN 'waitlist' THEN 2 ELSE 1 END`;
  const { results: losers } = await db
    .prepare(
      `SELECT CASE WHEN ${rank("k")} >= ${rank("d")} THEN d.id ELSE k.id END AS id
         FROM rsvps k JOIN rsvps d ON d.gathering_id = k.gathering_id
        WHERE k.person_id = ?1 AND d.person_id = ?2`,
    )
    .bind(keep.id, drop.id)
    .all<{ id: number }>();
  await db.batch([
    ...losers.flatMap(({ id }) => [
      db
        .prepare("UPDATE email_log SET rsvp_id = NULL WHERE rsvp_id = ?")
        .bind(id),
      db.prepare("DELETE FROM rsvps WHERE id = ?").bind(id),
    ]),
    db
      .prepare("UPDATE rsvps SET person_id = ?1 WHERE person_id = ?2")
      .bind(keep.id, drop.id),
    db
      .prepare(
        `UPDATE rsvps SET invited_by_person_id =
           CASE WHEN person_id = ?1 THEN NULL ELSE ?1 END
          WHERE invited_by_person_id = ?2`,
      )
      .bind(keep.id, drop.id),
    db
      .prepare(
        `DELETE FROM interest WHERE person_id = ?2
            AND EXISTS (SELECT 1 FROM interest i WHERE i.person_id = ?1)`,
      )
      .bind(keep.id, drop.id),
    db
      .prepare("UPDATE interest SET person_id = ?1 WHERE person_id = ?2")
      .bind(keep.id, drop.id),
    db
      .prepare("UPDATE circle_members SET person_id = ?1 WHERE person_id = ?2")
      .bind(keep.id, drop.id),
    // Its email is unique: take it off the old record before the kept one.
    db.prepare("UPDATE people SET email = NULL WHERE id = ?").bind(drop.id),
    db
      .prepare(
        `UPDATE people SET name = ?2, email = COALESCE(email, ?3), phone = COALESCE(phone, ?4),
                city = COALESCE(city, ?5), city_key = COALESCE(city_key, ?6), updated_at = ?7
          WHERE id = ?1`,
      )
      .bind(
        keep.id,
        name,
        drop.email,
        drop.phone,
        drop.city,
        drop.cityKey,
        dbTime(new Date()),
      ),
    db
      .prepare("UPDATE people_merged SET into_id = ?1 WHERE into_id = ?2")
      .bind(keep.id, drop.id),
    db
      .prepare(
        "INSERT OR REPLACE INTO people_merged (from_id, into_id) VALUES (?2, ?1)",
      )
      .bind(keep.id, drop.id),
    db
      .prepare("DELETE FROM people_distinct WHERE a = ?1 OR b = ?1")
      .bind(drop.id),
    db.prepare("DELETE FROM people WHERE id = ?").bind(drop.id),
  ]);
  await audit(db, actor, "person.merged", circle.id, keep.id, {
    from: drop.id,
    name,
  });
  return { ok: true, keptId: keep.id };
}
