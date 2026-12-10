// Movement health for HQ (src/lib/server/health.ts): each Circle's numbers
// and flags, the family tree, network totals and demand by city.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import {
  circlesHealth,
  cityDemand,
  familyTree,
  flagList,
  networkTotals,
  type CircleHealth,
} from "../lib/server/health";
import { dbTime } from "../lib/time";
import { testDatabase } from "./helpers/d1";

let db: D1Database;
let dispose: () => Promise<void>;
const NOW = new Date("2026-12-09T12:00:00Z");

beforeAll(async () => {
  ({ db, dispose } = await testDatabase());
}, 60_000);
afterAll(() => dispose?.());

// Romsey (HQ's) has held three full gatherings and has one coming up. Its
// Pair commissioned Mill Road, which met once in June and has nothing since;
// Mill Road's Pair commissioned Ely, whose Pair hasn't signed in.
// Ada came to all three at Romsey (a regular); Ben came to Romsey and to Mill
// Road (he came back to the city); Cy and Dee came once.
beforeEach(async () => {
  await db.batch(
    [
      "DELETE FROM interest",
      "DELETE FROM rsvps",
      "DELETE FROM gatherings",
      "DELETE FROM circle_members",
      "DELETE FROM people",
      "DELETE FROM circles",
      `INSERT INTO circles (id, slug, name, city, city_key, pair_names, status, created_by, created_at, parent_circle_id) VALUES
         ('romsey', 'romsey', 'Romsey', 'Cambridge', 'cambridge', 'Sam & Hannah', 'active', 'hq', '2026-01-01T00:00:00Z', NULL),
         ('mill', 'mill-road', 'Mill Road', 'Cambridge', 'cambridge', 'Ade & Jo', 'active', 'sam', '2026-05-01T00:00:00Z', 'romsey'),
         ('ely', 'ely', 'Ely', 'Ely', 'ely', 'Kim & Lee', 'pending', 'ade', '2026-11-01T00:00:00Z', 'mill')`,
      `INSERT INTO circle_members (circle_id, email, role) VALUES
         ('romsey', 'sam@example.com', 'pair'), ('romsey', 'hannah@example.com', 'pair'),
         ('romsey', 'ada@example.com', 'apprentice'), ('mill', 'ade@example.com', 'pair')`,
      `INSERT INTO gatherings (id, circle_id, starts_at, capacity, status, created_by) VALUES
         ('m1', 'mill', '2026-06-05T18:00:00Z', 10, 'completed', 'hq'),
         ('g1', 'romsey', '2026-09-11T18:00:00Z', 2, 'completed', 'hq'),
         ('g2', 'romsey', '2026-10-09T18:00:00Z', 2, 'completed', 'hq'),
         ('g3', 'romsey', '2026-11-13T19:00:00Z', 2, 'completed', 'hq'),
         ('g4', 'romsey', '2026-12-11T19:00:00Z', 2, 'open', 'hq')`,
      `INSERT INTO people (id, name, email) VALUES
         (1, 'Ada', 'ada@example.com'), (2, 'Ben', 'ben@example.com'),
         (3, 'Cy', NULL), (4, 'Dee', 'dee@example.com'),
         (5, 'Eve', 'eve@example.com'), (6, 'Fay', 'fay@example.com'),
         (7, 'Gus', NULL), (8, 'Hal', 'hal@example.com')`,
      `INSERT INTO rsvps (gathering_id, person_id, source, status, attended) VALUES
         ('g1', 1, 'public', 'confirmed', 1), ('g1', 2, 'public', 'confirmed', 1),
         ('g2', 1, 'public', 'confirmed', 1), ('g2', 3, 'public', 'confirmed', 1),
         ('g3', 1, 'public', 'confirmed', 1), ('g3', 4, 'public', 'confirmed', 1),
         ('m1', 2, 'public', 'confirmed', 1)`,
      `INSERT INTO interest (person_id, city, city_key, country, passed_to_circle_id, passed_at) VALUES
         (5, 'Ely', 'ely', 'GB', NULL, NULL), (6, 'Ely', 'ely', 'GB', NULL, NULL),
         (7, 'Ely', 'ely', 'GB', NULL, NULL), (8, 'Ely', 'ely', 'GB', 'romsey', '2026-12-01T00:00:00Z')`,
    ].map((sql) => db.prepare(sql)),
  );
});

/** The words of a Circle's flags. */
const flagsFor = (...args: Parameters<typeof flagList>) =>
  flagList(...args).map((f) => f.text);

const bySlug = async () =>
  new Map((await circlesHealth(db, NOW)).map((c) => [c.slug, c]));

describe("each Circle's health", () => {
  it("counts gatherings, guests, who came back and regulars, per city", async () => {
    const c = await bySlug();
    expect(c.get("romsey")).toMatchObject({
      generation: 1,
      pairs: 2,
      apprentices: 1,
      held: 3,
      lastHeldAt: "2026-11-13T19:00:00Z",
      nextAt: "2026-12-11T19:00:00Z",
      guests: 4,
      cameBack: 2,
      regulars: 1,
      recentFill: 1,
      keepsFilling: true,
    });
    // Ben came once to Mill Road, but twice to the city: he came back.
    expect(c.get("mill-road")).toMatchObject({
      generation: 2,
      held: 1,
      nextAt: null,
      guests: 1,
      cameBack: 1,
      regulars: 0,
      recentFill: 0.1,
      keepsFilling: false,
    });
    expect(c.get("ely")).toMatchObject({
      generation: 3,
      pairs: 0,
      held: 0,
      guests: 0,
      recentFill: null,
    });
  });

  it("flags what HQ might look at", async () => {
    const c = await bySlug();
    expect(c.get("romsey")!.flags).toEqual([
      "Full 3 times running: ready to multiply",
    ]);
    expect(c.get("mill-road")!.flags).toEqual([
      "Hasn't met for over 75 days: worth checking in with its Pair",
    ]);
    expect(c.get("ely")!.flags).toEqual([
      "Needs a Pair to lead it",
      "Waiting for its Pair to sign in",
    ]);
    const quiet = {
      status: "active" as const,
      pairs: 1,
      keepsFilling: false,
      held: 0,
      lastHeldAt: null,
      nextAt: null,
      noMentor: false,
    };
    expect(flagsFor(quiet, NOW)).toEqual(["Ready for its next date to be set"]);
    expect(flagsFor({ ...quiet, noMentor: true }, NOW)).toEqual([
      "Needs a Mentor Pair: the Circle that started it is paused or has no Pair",
      "Ready for its next date to be set",
    ]);
    expect(flagsFor({ ...quiet, status: "paused" }, NOW)).toEqual([
      "Paused by HQ for now",
    ]);
    // Met recently, nothing open yet: just "no date open".
    expect(
      flagsFor({ ...quiet, held: 1, lastHeldAt: "2026-11-30T19:00:00Z" }, NOW),
    ).toEqual(["Ready for its next date to be set"]);
  });

  it("shows HQ only what's HQ's to act on", async () => {
    const c = await bySlug();
    // Full every time is good news, not a problem.
    expect(c.get("romsey")!.forHq).toEqual([]);
    // Gone quiet: HQ's, whoever started it.
    expect(c.get("mill-road")!.forHq).toEqual(c.get("mill-road")!.flags);
    // No Pair is always HQ's.
    expect(c.get("ely")!.forHq).toContain("Needs a Pair to lead it");
  });

  it("leaves a new Circle's early signs to its Mentor Pair, and gives HQ's own time", async () => {
    await db.batch([
      db
        .prepare(
          `INSERT INTO circles (id, slug, name, city, city_key, pair_names, status, created_by, parent_circle_id, walk_with_until, created_at)
         VALUES ('new-kid', 'new-kid', 'New Kid', 'Cambridge', 'cambridge', 'Bo', 'active', 'x', 'romsey', '2099-01-01T00:00:00Z', '2026-01-01T00:00:00Z'),
                ('hq-new', 'hq-new', 'HQ New', 'Ely', 'ely', 'Cy', 'pending', 'hq', NULL, NULL, ?),
                ('hq-old', 'hq-old', 'HQ Old', 'Ely', 'ely', 'Di', 'pending', 'hq', NULL, NULL, '2026-01-01T00:00:00Z')`,
        )
        .bind(dbTime(NOW)),
      db.prepare(
        `INSERT INTO circle_members (circle_id, email, role) VALUES
           ('new-kid', 'bo@example.com', 'pair'), ('hq-new', 'cy@example.com', 'pair'),
           ('hq-old', 'di@example.com', 'pair')`,
      ),
    ]);
    const c = await bySlug();
    expect(c.get("new-kid")!.flags).toEqual([
      "Ready for its next date to be set",
    ]);
    expect(c.get("new-kid")!.forHq).toEqual([]);
    expect(c.get("hq-new")!.forHq).toEqual([]);
    expect(c.get("hq-old")!.forHq).toEqual(["Waiting for its Pair to sign in"]);
    await db.batch(
      ["new-kid", "hq-new", "hq-old"].flatMap((id) => [
        db.prepare("DELETE FROM circle_members WHERE circle_id = ?").bind(id),
        db.prepare("DELETE FROM circles WHERE id = ?").bind(id),
      ]),
    );
  });

  it("never shows a guest's details", async () => {
    const text = JSON.stringify(await circlesHealth(db, NOW));
    for (const secret of ["Ada", "ben@example.com", "Dee"])
      expect(text).not.toContain(secret);
  });
});

describe("the family tree", () => {
  it("puts each Circle under the one that started it, oldest first", async () => {
    const tree = familyTree(await circlesHealth(db, NOW));
    const shape = (nodes: ReturnType<typeof familyTree>): unknown =>
      nodes.map((n) => [n.slug, shape(n.children)]);
    expect(shape(tree)).toEqual([["romsey", [["mill-road", [["ely", []]]]]]]);
  });

  it("shows a Circle whose parent is missing at the top, not nowhere", () => {
    const circle = (id: string, parentId: string | null, createdAt: string) =>
      ({ id, slug: id, name: id, parentId, createdAt }) as CircleHealth;
    const tree = familyTree([
      circle("b", null, "2026-02-01"),
      circle("a", null, "2026-01-01"),
      circle("lost", "gone", "2026-03-01"),
      circle("self", "self", "2026-04-01"),
      circle("a2", "a", "2026-05-01"),
    ]);
    expect(tree.map((n) => n.id)).toEqual(["a", "b", "lost", "self"]);
    expect(tree[0]!.children.map((n) => n.id)).toEqual(["a2"]);
  });
});

describe("the network as a whole", () => {
  it("adds up Circles, gatherings, people, who came back and leaders", async () => {
    const circles = await circlesHealth(db, NOW);
    expect(await networkTotals(db, circles, NOW)).toEqual({
      circles: { pending: 1, active: 2, resting: 0, paused: 0 },
      generations: 3,
      cities: 1,
      held: 4,
      heldLast90Days: 3,
      // Ada, Cy and Dee first came since September; Ben came in June.
      newPeopleLast90Days: 3,
      // Ely, commissioned by Mill Road's Pair in November.
      startedLast90Days: 1,
      commissionedLast90Days: 1,
      releasedLast90Days: 0,
      people: 4,
      cameBack: 2,
      regulars: 1,
      pairs: 3,
      apprentices: 1,
    });
  });

  it("is all zeros with no Circles yet", async () => {
    await db.batch(
      [
        "DELETE FROM interest",
        "DELETE FROM rsvps",
        "DELETE FROM gatherings",
        "DELETE FROM circle_members",
        "DELETE FROM circles",
      ].map((s) => db.prepare(s)),
    );
    const circles = await circlesHealth(db, NOW);
    expect(familyTree(circles)).toEqual([]);
    expect(await networkTotals(db, circles, NOW)).toMatchObject({
      generations: 0,
      held: 0,
      people: 0,
    });
    expect(await cityDemand(db)).toEqual([]);
  });
});

describe("demand by city", () => {
  it("shows who's waiting where, those who can be passed on, and those passed", async () => {
    expect(await cityDemand(db)).toEqual([
      {
        country: "GB",
        cityKey: "ely",
        city: "Ely",
        circles: 1,
        activeCircles: 0,
        waiting: 2,
        waitingNoEmail: 1,
        passed: 1,
      },
      {
        country: "GB",
        cityKey: "cambridge",
        city: "Cambridge",
        circles: 2,
        activeCircles: 2,
        waiting: 0,
        waitingNoEmail: 0,
        passed: 0,
      },
    ]);
  });
});
