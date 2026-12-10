// The same person recorded twice (people-merge.ts): spotting lookalike
// names, asking, and joining the records so their history stays together.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import {
  currentPersonId,
  lookalikes,
  lookalikesFor,
  looksAlike,
  markDistinct,
  mergePeople,
} from "../lib/server/people-merge";
import { circleBySlug } from "../lib/server/workspace";
import { testDatabase } from "./helpers/d1";

let db: D1Database;
let dispose: () => Promise<void>;

beforeAll(async () => {
  ({ db, dispose } = await testDatabase());
}, 60_000);
afterAll(() => dispose?.());

// Romsey met twice in the autumn. Dorothy Smith came both times (from the
// attendance history: no email). Tonight the Pair seated "Dorothy" with her
// email for the next evening. Dot Jones came once; Ely's Dora came to Ely.
beforeEach(async () => {
  await db.batch(
    [
      "DELETE FROM people_merged",
      "DELETE FROM people_distinct",
      "DELETE FROM email_log",
      "DELETE FROM interest",
      "DELETE FROM rsvps",
      "DELETE FROM gatherings",
      "DELETE FROM circle_members",
      "DELETE FROM people",
      "DELETE FROM circles",
      `INSERT INTO circles (id, slug, name, city, city_key, pair_names, status, created_by) VALUES
         ('romsey', 'romsey', 'Romsey', 'Cambridge', 'cambridge', 'Sam & Hannah', 'active', 'hq'),
         ('ely', 'ely', 'Ely', 'Ely', 'ely', 'Kit', 'active', 'hq')`,
      `INSERT INTO gatherings (id, circle_id, starts_at, capacity, status, created_by) VALUES
         ('r-oct', 'romsey', '2026-10-09T18:00:00Z', 10, 'completed', 'hq'),
         ('r-nov', 'romsey', '2026-11-13T19:00:00Z', 10, 'completed', 'hq'),
         ('r-dec', 'romsey', '2026-12-11T19:00:00Z', 10, 'open', 'hq'),
         ('e-nov', 'ely', '2026-11-13T19:00:00Z', 10, 'completed', 'hq')`,
      `INSERT INTO people (id, name, email, phone) VALUES
         (1, 'Dorothy Smith', NULL, '07700 900001'),
         (2, 'Dorothy', 'dorothy@example.com', NULL),
         (3, 'Dot Jones', 'dot@example.com', NULL),
         (4, 'Dora', 'dora@example.com', NULL),
         (5, 'Ben', 'ben@example.com', NULL)`,
      `INSERT INTO rsvps (gathering_id, person_id, source, status, attended, invited_by_person_id) VALUES
         ('r-oct', 1, 'backfill', 'confirmed', 1, NULL),
         ('r-nov', 1, 'backfill', 'confirmed', 1, NULL),
         ('r-nov', 3, 'public', 'confirmed', 1, NULL),
         ('r-nov', 5, 'friend_link', 'confirmed', 1, 1),
         ('r-dec', 2, 'pair_added', 'confirmed', NULL, NULL),
         ('e-nov', 4, 'public', 'confirmed', 1, NULL)`,
    ].map((sql) => db.prepare(sql)),
  );
});

const romsey = async () => (await circleBySlug(db, "romsey"))!;

describe("spotting the same person", () => {
  it("matches names that look alike, but not others", () => {
    expect(looksAlike("Dorothy", "Dorothy Smith")).toBe(true);
    expect(looksAlike("dorothy smith", "Dorothy  Smith")).toBe(true);
    expect(looksAlike("Dorothy S", "Dorothy Smith")).toBe(true);
    expect(looksAlike("Désiré", "Desire")).toBe(true);
    expect(looksAlike("Dorothy Smith", "Dorothy Jones")).toBe(false);
    expect(looksAlike("Dot", "Dorothy")).toBe(false);
    expect(looksAlike("", "Dorothy")).toBe(false);
  });

  it("suggests people who've come to this Circle, most familiar first", async () => {
    const like = await lookalikes(db, await romsey(), "Dorothy", {
      email: "new@example.com",
    });
    // Dorothy Smith (twice) before tonight's Dorothy; never Ely's Dora.
    expect(like.map((p) => p.name)).toEqual(["Dorothy Smith", "Dorothy"]);
    expect(like[0]).toMatchObject({ timesInCity: 2, email: null });
    // Not the person themselves, nor anyone with the email being added.
    expect(
      (
        await lookalikes(db, await romsey(), "Dorothy", {
          email: "dorothy@example.com",
        })
      ).map((p) => p.id),
    ).toEqual([1]);
  });

  it("asks about guests on the list, and stops asking once told they're different", async () => {
    const circle = await romsey();
    const guests = [{ personId: 2, name: "Dorothy" }];
    expect(
      (await lookalikesFor(db, circle, guests)).get(2)!.map((p) => p.id),
    ).toEqual([1]);
    await markDistinct(db, 2, 1);
    expect((await lookalikesFor(db, circle, guests)).get(2)).toBeUndefined();
  });
});

describe("joining two records of one person", () => {
  it("keeps the one with an email, with all their evenings, details and fuller name", async () => {
    const result = await mergePeople(
      db,
      await romsey(),
      [1, 2],
      "sam@example.com",
    );
    expect(result).toEqual({ ok: true, keptId: 2 });
    expect(
      await db.prepare("SELECT * FROM people WHERE id IN (1, 2)").all(),
    ).toMatchObject({
      results: [
        {
          id: 2,
          name: "Dorothy Smith",
          email: "dorothy@example.com",
          phone: "07700 900001",
        },
      ],
    });
    const { results } = await db
      .prepare(
        "SELECT gathering_id AS g FROM rsvps WHERE person_id = 2 ORDER BY gathering_id",
      )
      .all<{ g: string }>();
    expect(results.map((r) => r.g)).toEqual(["r-dec", "r-nov", "r-oct"]);
    // Ben was brought by her: still true.
    expect(
      await db
        .prepare(
          "SELECT invited_by_person_id AS by FROM rsvps WHERE person_id = 5",
        )
        .first(),
    ).toEqual({ by: 2 });
    // Links already emailed with the old record's id still find her.
    expect(await currentPersonId(db, 1)).toBe(2);
    expect(await currentPersonId(db, 3)).toBe(3);
    const logged = await db
      .prepare("SELECT action FROM audit_log WHERE action = 'person.merged'")
      .first();
    expect(logged).toEqual({ action: "person.merged" });
  });

  it("keeps the live place where both had one at the same gathering", async () => {
    await db
      .prepare(
        "INSERT INTO rsvps (gathering_id, person_id, source, status) VALUES ('r-dec', 1, 'public', 'cancelled')",
      )
      .run();
    await mergePeople(db, await romsey(), [2, 1], "sam@example.com");
    const { results } = await db
      .prepare("SELECT status FROM rsvps WHERE gathering_id = 'r-dec'")
      .all<{ status: string }>();
    expect(results).toEqual([{ status: "confirmed" }]);
  });

  it("only joins people who've come to this Circle", async () => {
    expect(
      await mergePeople(db, await romsey(), [2, 4], "sam@example.com"),
    ).toMatchObject({ ok: false });
    expect(
      await db.prepare("SELECT COUNT(*) AS n FROM people").first(),
    ).toEqual({ n: 5 });
  });
});
