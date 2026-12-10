import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { loadViewer } from "../lib/server/auth";
import { testDatabase } from "./helpers/d1";

let db: D1Database;
let dispose: () => Promise<void>;

beforeAll(async () => {
  ({ db, dispose } = await testDatabase());
  await db.batch([
    db.prepare(
      `INSERT INTO circles (id, slug, name, city, city_key, pair_names, status, created_by)
       VALUES ('c1', 'romsey', 'Romsey Living Room', 'Cambridge', 'cambridge',
               'Sam & Hannah', 'active', 'hq@example.com')`,
    ),
    db.prepare(
      `INSERT INTO circles (id, slug, name, city, city_key, pair_names, parent_circle_id, created_by)
       VALUES ('c2', 'mill-road', 'Mill Road', 'Cambridge', 'cambridge',
               'Ade & Jo', 'c1', 'sam@example.com')`,
    ),
    db.prepare(
      `INSERT INTO circle_members (circle_id, email) VALUES
         ('c1', 'sam@example.com'), ('c2', 'sam@example.com'),
         ('c2', 'ade@example.com')`,
    ),
    db.prepare(
      `INSERT INTO gatherings (id, circle_id, starts_at, created_by)
       VALUES ('romsey-2026-12-11', 'c1', '2026-12-11T19:00:00Z', 'sam@example.com')`,
    ),
  ]);
}, 60_000);

afterAll(() => dispose?.());

const rsvp = async (email: string) => {
  await db
    .prepare(
      "INSERT INTO people (name, email) VALUES ('Guest', ?) ON CONFLICT DO NOTHING",
    )
    .bind(email)
    .run();
  return db
    .prepare(
      `INSERT INTO rsvps (gathering_id, person_id, source, status)
       VALUES ('romsey-2026-12-11', (SELECT id FROM people WHERE email = ?), 'public', 'confirmed')`,
    )
    .bind(email)
    .run();
};

describe("schema", () => {
  it("defaults: a new Circle waits for its Pair, a gathering opens with 14 chairs", async () => {
    const circle = await db
      .prepare("SELECT status FROM circles WHERE id = 'c2'")
      .first();
    const gathering = await db
      .prepare("SELECT status, capacity, created_at FROM gatherings")
      .first<Record<string, unknown>>();
    expect(circle).toEqual({ status: "pending" });
    expect(gathering).toMatchObject({
      status: "open",
      capacity: 14,
    });
    // Times are stored in the one shape that sorts correctly as text.
    expect(gathering!["created_at"]).toMatch(
      /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/,
    );
  });

  it("allows one place per person per gathering", async () => {
    await rsvp("guest@example.com");
    await expect(rsvp("guest@example.com")).rejects.toThrow(/UNIQUE/);
  });

  it("refuses RSVPs for a gathering that doesn't exist", async () => {
    await expect(
      db
        .prepare(
          `INSERT INTO rsvps (gathering_id, person_id, source, status)
           VALUES ('nope', 1, 'public', 'confirmed')`,
        )
        .run(),
    ).rejects.toThrow(/FOREIGN KEY/);
  });

  it("refuses unknown statuses and sources, and an empty room", async () => {
    await expect(
      db.prepare("UPDATE circles SET status = 'deleted' WHERE id = 'c1'").run(),
    ).rejects.toThrow(/CHECK/);
    await expect(
      db.prepare("UPDATE rsvps SET source = 'facebook' WHERE id = 1").run(),
    ).rejects.toThrow(/CHECK/);
    await expect(
      db.prepare("UPDATE gatherings SET capacity = 0").run(),
    ).rejects.toThrow(/CHECK/);
  });

  it("keeps one interest row per person", async () => {
    const add = () =>
      db
        .prepare(
          `INSERT INTO interest (person_id, city, city_key) VALUES (1, 'Leeds', 'leeds')
           ON CONFLICT (person_id) DO UPDATE SET city = excluded.city`,
        )
        .run();
    await add();
    await add();
    const row = await db.prepare("SELECT COUNT(*) AS n FROM interest").first();
    expect(row).toEqual({ n: 1 });
  });
});

describe("lineage", () => {
  it("numbers each Circle's generation from the Circles HQ started", async () => {
    await db
      .prepare(
        `INSERT INTO circles (id, slug, name, city, city_key, pair_names, parent_circle_id, created_by)
         VALUES ('c3', 'chesterton', 'Chesterton', 'Cambridge', 'cambridge', 'Lee & Kim', 'c2', 'ade@example.com')`,
      )
      .run();
    const { results } = await db
      .prepare(
        "SELECT circle_id, generation FROM circle_generations ORDER BY generation",
      )
      .all();
    expect(results).toEqual([
      { circle_id: "c1", generation: 1 },
      { circle_id: "c2", generation: 2 },
      { circle_id: "c3", generation: 3 },
    ]);
  });
});

describe("loadViewer", () => {
  it("lists every Circle an email leads, and whether it's HQ", async () => {
    const viewer = await loadViewer(db, "sam@example.com", ["hq@example.com"]);
    expect(viewer.isHq).toBe(false);
    expect(viewer.circles.map((c) => [c.slug, c.status, c.role])).toEqual([
      ["mill-road", "pending", "pair"],
      ["romsey", "active", "pair"],
    ]);
  });

  it("gives an unknown email no Circles, and HQ its flag", async () => {
    const viewer = await loadViewer(db, "hq@example.com", ["hq@example.com"]);
    expect(viewer).toEqual({
      email: "hq@example.com",
      isHq: true,
      circles: [],
      mentoring: [],
    });
  });
});

describe("regulars", () => {
  it("came on at least 3 of the city's last 10 gathering nights", async () => {
    // Eleven completed nights in Ely; night 1 is the oldest, 11 the latest.
    const nights = Array.from({ length: 11 }, (_, i) => i + 1);
    await db.batch([
      db.prepare(
        `INSERT INTO circles (id, slug, name, city, city_key, pair_names, status, created_by)
         VALUES ('ely', 'ely', 'Ely', 'Ely', 'ely', 'Lee & Kim', 'active', 'hq')`,
      ),
      ...nights.map((n) =>
        db
          .prepare(
            `INSERT INTO gatherings (id, circle_id, starts_at, status, created_by)
             VALUES (?, 'ely', ?, 'completed', 'hq')`,
          )
          .bind(`ely-${n}`, `2026-01-${String(n).padStart(2, "0")}T19:00:00Z`),
      ),
      db.prepare(
        "INSERT INTO people (name, email) VALUES ('Rae', 'rae@example.com'), ('Old', 'old@example.com')",
      ),
    ]);
    const came = (email: string, n: number) =>
      db
        .prepare(
          `INSERT INTO rsvps (gathering_id, person_id, source, status, attended)
           VALUES (?, (SELECT id FROM people WHERE email = ?), 'backfill', 'confirmed', 1)`,
        )
        .bind(`ely-${n}`, email);
    await db.batch([
      // Nights 2, 3 and 4: the 8th to 10th latest, so within the last 10.
      came("rae@example.com", 2),
      came("rae@example.com", 3),
      came("rae@example.com", 4),
      // Night 1 is the 11th latest, so only two of these count.
      came("old@example.com", 1),
      came("old@example.com", 2),
      came("old@example.com", 3),
    ]);
    const { results } = await db
      .prepare(
        `SELECT p.name, a.of_recent, a.is_regular FROM attendance a
           JOIN people p ON p.id = a.person_id WHERE a.city_key = 'ely' ORDER BY p.name`,
      )
      .all();
    expect(results).toEqual([
      { name: "Old", of_recent: 2, is_regular: 0 },
      { name: "Rae", of_recent: 3, is_regular: 1 },
    ]);
  });
});
