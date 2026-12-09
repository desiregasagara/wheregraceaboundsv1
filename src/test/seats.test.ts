import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { cityKey } from "../lib/city";
import { cancelToken } from "../lib/server/links";
import {
  approvePending,
  cancelByToken,
  fillFromWaitlist,
  chooseGathering,
  citiesWithCircles,
  datesOfCircle,
  fullness,
  nightsOfCity,
  gatheringForPerson,
  nextGatheringOfCircle,
  seat,
  upsertPerson,
  type SeatResult,
} from "../lib/server/seats";
import { testDatabase } from "./helpers/d1";

let db: D1Database;
let dispose: () => Promise<void>;

const NOW = new Date("2026-12-01T12:00:00Z");

beforeAll(async () => {
  ({ db, dispose } = await testDatabase());
}, 60_000);
afterAll(() => dispose?.());

// A fresh set of Circles and gatherings for each test.
beforeEach(async () => {
  await db.batch(
    [
      "DELETE FROM rsvps",
      "DELETE FROM gatherings",
      "DELETE FROM people",
      "DELETE FROM circles",
      `INSERT INTO circles (id, slug, name, city, city_key, pair_names, status, created_by) VALUES
         ('romsey', 'romsey', 'Romsey', 'Cambridge', 'cambridge', 'Sam & Hannah', 'active', 'hq'),
         ('mill', 'mill-road', 'Mill Road', 'Cambridge', 'cambridge', 'Ade & Jo', 'active', 'hq'),
         ('resting', 'ely', 'Ely', 'Ely', 'ely', 'Lee & Kim', 'resting', 'hq')`,
      `INSERT INTO gatherings (id, circle_id, starts_at, capacity, status, created_by) VALUES
         ('romsey-dec', 'romsey', '2026-12-11T19:00:00Z', 2, 'open', 'hq'),
         ('mill-dec', 'mill', '2026-12-18T19:00:00Z', 2, 'open', 'hq'),
         ('romsey-past', 'romsey', '2026-11-13T19:00:00Z', 2, 'completed', 'hq'),
         ('ely-dec', 'resting', '2026-12-11T19:00:00Z', 2, 'open', 'hq')`,
    ].map((sql) => db.prepare(sql)),
  );
});

let n = 0;
const person = (name = `Guest ${++n}`) =>
  upsertPerson(
    db,
    { name, email: `${name.replace(/\s/g, "")}@example.com` },
    NOW,
  );

const seatNew = async (
  gatheringId: string,
  source: Parameters<typeof seat>[1]["source"] = "public",
) => seat(db, { gatheringId, personId: await person(), source }, NOW);

const statuses = async (gatheringId: string) =>
  (
    await db
      .prepare("SELECT status FROM rsvps WHERE gathering_id = ? ORDER BY id")
      .bind(gatheringId)
      .all<{ status: string }>()
  ).results.map((r) => r.status);

const SECRET = "test-secret";
const token = (result: SeatResult) =>
  "linkVersion" in result
    ? cancelToken(SECRET, result.rsvpId, result.linkVersion)
    : Promise.resolve("");
const cancel = async (result: SeatResult) =>
  cancelByToken(db, SECRET, await token(result), NOW);

describe("people", () => {
  it("are found by email, however it's typed, and kept up to date", async () => {
    const first = await upsertPerson(
      db,
      { name: "Sam", email: "Sam@Example.com" },
      NOW,
    );
    const again = await upsertPerson(
      db,
      { name: "Sam Taylor", email: " sam@example.com", city: "Cambridge, UK" },
      NOW,
    );
    expect(again).toBe(first);
    expect(
      await db
        .prepare("SELECT name, city, city_key FROM people WHERE id = ?")
        .bind(first)
        .first(),
    ).toEqual({
      name: "Sam Taylor",
      city: "Cambridge, UK",
      city_key: "cambridge",
    });
  });

  it("match cities however they're typed", () => {
    expect(cityKey("  Cambridge, UK ")).toBe("cambridge");
    expect(cityKey("King's Lynn")).toBe("kings lynn");
    expect(cityKey("Malmö")).toBe("malmo");
  });
});

/** The gathering a new person in a city would get from the homepage. */
const cityFor = async (city: string, now: Date) =>
  gatheringForPerson(
    db,
    { city, country: "GB", personId: await person() },
    now,
  );

describe("finding a gathering", () => {
  it("gives a city's earliest gathering with a free chair", async () => {
    expect(await cityFor("cambridge", NOW)).toBe("romsey-dec");
    await seatNew("romsey-dec");
    await seatNew("romsey-dec");
    // Romsey is full, so the next Cambridge gathering with room.
    expect(await cityFor("Cambridge", NOW)).toBe("mill-dec");
  });

  it("falls back to the earliest gathering's waitlist when all are full", async () => {
    for (const id of ["romsey-dec", "romsey-dec", "mill-dec", "mill-dec"])
      await seatNew(id);
    expect(await cityFor("cambridge", NOW)).toBe("romsey-dec");
  });

  it("skips resting Circles, past gatherings and other cities", async () => {
    expect(await cityFor("Ely", NOW)).toBeNull();
    expect(await cityFor("Leeds", NOW)).toBeNull();
    expect(
      await cityFor("cambridge", new Date("2026-12-19T00:00:00Z")),
    ).toBeNull();
  });

  it("finds a Circle's next gathering for its share link", async () => {
    expect(await nextGatheringOfCircle(db, "mill-road", NOW)).toBe("mill-dec");
    expect(await nextGatheringOfCircle(db, "ely", NOW)).toBeNull();
  });
});

describe("seating", () => {
  it("seats people until the room is full, then waitlists", async () => {
    expect((await seatNew("romsey-dec")).outcome).toBe("seated");
    expect((await seatNew("romsey-dec")).outcome).toBe("seated");
    expect((await seatNew("romsey-dec")).outcome).toBe("waitlisted");
    expect(await statuses("romsey-dec")).toEqual([
      "confirmed",
      "confirmed",
      "waitlist",
    ]);
  });

  it("never gives the last chair to two people pressing at once", async () => {
    const results = await Promise.all(
      Array.from({ length: 6 }, () => seatNew("romsey-dec")),
    );
    expect(results.filter((r) => r.outcome === "seated")).toHaveLength(2);
    expect(results.filter((r) => r.outcome === "waitlisted")).toHaveLength(4);
  });

  it("keeps someone's place when they sign up twice", async () => {
    const id = await person("Twice");
    const first = await seat(
      db,
      { gatheringId: "romsey-dec", personId: id, source: "public" },
      NOW,
    );
    const second = await seat(
      db,
      { gatheringId: "romsey-dec", personId: id, source: "public" },
      NOW,
    );
    expect(second).toEqual({
      outcome: "already",
      rsvpId: first.outcome === "seated" ? first.rsvpId : -1,
      status: "confirmed",
    });
    expect(await statuses("romsey-dec")).toEqual(["confirmed"]);
  });

  it("lets the Pair seat someone past capacity, and marks it", async () => {
    await seatNew("romsey-dec");
    await seatNew("romsey-dec");
    const extra = await seat(
      db,
      {
        gatheringId: "romsey-dec",
        personId: await person(),
        source: "pair_added",
        pastCapacity: true,
      },
      NOW,
    );
    expect(extra).toMatchObject({ outcome: "seated", overCapacity: true });
  });

  it("refuses gatherings that are past, closed or unknown", async () => {
    expect((await seatNew("romsey-past")).outcome).toBe("closed");
    expect((await seatNew("nope")).outcome).toBe("closed");
    const late = await seat(
      db,
      { gatheringId: "romsey-dec", personId: await person(), source: "public" },
      new Date("2026-12-11T19:30:00Z"),
    );
    expect(late.outcome).toBe("closed");
  });

  it("records who brought a friend", async () => {
    const sam = await person("Sam");
    const jo = await person("Jo");
    await seat(
      db,
      {
        gatheringId: "romsey-dec",
        personId: jo,
        source: "friend_link",
        invitedByPersonId: sam,
      },
      NOW,
    );
    expect(
      await db
        .prepare(
          "SELECT invited_by_person_id AS by FROM rsvps WHERE person_id = ?",
        )
        .bind(jo)
        .first(),
    ).toEqual({ by: sam });
  });
});

describe("approving first-timers", () => {
  beforeEach(async () => {
    await db
      .prepare(
        "UPDATE circles SET approve_first_timers = 1 WHERE id = 'romsey'",
      )
      .run();
  });

  it("holds newcomers from the website for the Pair's yes", async () => {
    const result = await seatNew("romsey-dec", "public");
    expect(result.outcome).toBe("pending");
    expect(
      await approvePending(
        db,
        result.outcome === "pending" ? result.rsvpId : 0,
        "romsey",
        NOW,
      ),
    ).toBe("seated");
  });

  it("doesn't hold people who've come before, or who were invited", async () => {
    const regular = await person("Regular");
    await db
      .prepare(
        `INSERT INTO rsvps (gathering_id, person_id, source, status, attended)
         VALUES ('romsey-past', ?, 'backfill', 'confirmed', 1)`,
      )
      .bind(regular)
      .run();
    expect(
      (
        await seat(
          db,
          { gatheringId: "romsey-dec", personId: regular, source: "public" },
          NOW,
        )
      ).outcome,
    ).toBe("seated");
    expect((await seatNew("romsey-dec", "share_link")).outcome).toBe("seated");
  });

  it("waitlists an approved first-timer if the room filled meanwhile", async () => {
    const pending = await seatNew("romsey-dec", "public");
    await seatNew("romsey-dec", "share_link");
    await seatNew("romsey-dec", "share_link");
    const id = pending.outcome === "pending" ? pending.rsvpId : 0;
    expect(await approvePending(db, id, "romsey", NOW)).toBe("waitlisted");
  });

  it("only lets a Circle's own Pair approve", async () => {
    const pending = await seatNew("romsey-dec", "public");
    const id = pending.outcome === "pending" ? pending.rsvpId : 0;
    expect(await approvePending(db, id, "mill", NOW)).toBeNull();
  });
});

describe("cancelling", () => {
  it("passes a freed chair to the first person waiting", async () => {
    const a = await seatNew("romsey-dec");
    await seatNew("romsey-dec");
    const firstWaiting = await seatNew("romsey-dec");
    await seatNew("romsey-dec");

    const result = await cancel(a);
    expect(result).toMatchObject({
      cancelled: true,
      promotedRsvpId:
        firstWaiting.outcome === "waitlisted" ? firstWaiting.rsvpId : -1,
    });
    expect(await statuses("romsey-dec")).toEqual([
      "cancelled",
      "confirmed",
      "confirmed",
      "waitlist",
    ]);
  });

  it("does nothing the second time, or for an unknown link", async () => {
    const a = await seatNew("romsey-dec");
    expect((await cancel(a)).cancelled).toBe(true);
    expect((await cancel(a)).cancelled).toBe(false);
    expect((await cancelByToken(db, SECRET, "made-up", NOW)).cancelled).toBe(
      false,
    );
    // A real-looking link for another place, signed with the wrong secret.
    const forged = await cancelToken("wrong-secret", 1, 1);
    expect((await cancelByToken(db, SECRET, forged, NOW)).cancelled).toBe(
      false,
    );
  });

  it("doesn't promote anyone when someone leaves the waitlist", async () => {
    await seatNew("romsey-dec");
    await seatNew("romsey-dec");
    const waiting = await seatNew("romsey-dec");
    await seatNew("romsey-dec");
    expect(await cancel(waiting)).toMatchObject({
      promotedRsvpId: null,
    });
  });

  it("doesn't promote while the room is still over capacity", async () => {
    const a = await seatNew("romsey-dec");
    await seatNew("romsey-dec");
    await seat(
      db,
      {
        gatheringId: "romsey-dec",
        personId: await person(),
        source: "pair_added",
        pastCapacity: true,
      },
      NOW,
    );
    await seatNew("romsey-dec"); // waitlisted
    expect(await cancel(a)).toMatchObject({
      promotedRsvpId: null,
    });
  });

  it("lets someone who cancelled come back, with a new cancel link", async () => {
    const id = await person("Returner");
    const first = await seat(
      db,
      { gatheringId: "romsey-dec", personId: id, source: "public" },
      NOW,
    );
    await cancel(first);
    const back = await seat(
      db,
      { gatheringId: "romsey-dec", personId: id, source: "public" },
      NOW,
    );
    expect(back.outcome).toBe("seated");
    expect(await token(back)).not.toBe(await token(first));
    expect((await cancel(first)).cancelled).toBe(false);
  });

  it("fills several chairs at once, when the Pair makes room", async () => {
    await seatNew("romsey-dec");
    await seatNew("romsey-dec");
    await seatNew("romsey-dec");
    await seatNew("romsey-dec");
    await db
      .prepare("UPDATE gatherings SET capacity = 5 WHERE id = 'romsey-dec'")
      .run();
    expect(await fillFromWaitlist(db, "romsey-dec", NOW)).toHaveLength(2);
    expect(await statuses("romsey-dec")).toEqual([
      "confirmed",
      "confirmed",
      "confirmed",
      "confirmed",
    ]);
  });
});

describe("shuffling guests between a city's Circles", () => {
  const at = (
    id: string,
    startsAt: string,
    hasRoom = 1,
    lastVisit: string | null = null,
  ) => ({
    id,
    startsAt,
    hasRoom,
    lastVisit,
  });

  it("prefers a Circle they've never been to, then the one they've been to least recently", () => {
    expect(
      chooseGathering([
        at("romsey", "2027-02-12T19:00:00Z", 1, "2026-11-13T19:00:00Z"),
        at("mill", "2027-02-12T19:00:00Z", 1, null),
      ]),
    ).toBe("mill");
    expect(
      chooseGathering([
        at("romsey", "2027-02-12T19:00:00Z", 1, "2026-11-13T19:00:00Z"),
        at("mill", "2027-02-12T19:00:00Z", 1, "2026-10-09T18:00:00Z"),
      ]),
    ).toBe("mill");
  });

  it("only looks a week past the soonest gathering with room", () => {
    expect(
      chooseGathering([
        at("soon", "2027-02-12T19:00:00Z", 1, "2026-11-13T19:00:00Z"),
        at("later", "2027-03-12T19:00:00Z", 1, null),
      ]),
    ).toBe("soon");
  });

  it("skips full rooms, and waitlists at the earliest when all are full", () => {
    expect(
      chooseGathering([
        at("full", "2027-02-12T19:00:00Z", 0, null),
        at("room", "2027-02-12T19:00:00Z", 1, "2026-11-13T19:00:00Z"),
      ]),
    ).toBe("room");
    expect(
      chooseGathering([
        at("b", "2027-02-19T19:00:00Z", 0),
        at("a", "2027-02-12T19:00:00Z", 0),
      ]),
    ).toBe("a");
    expect(chooseGathering([])).toBeNull();
  });

  it("sends someone who came to Romsey to Mill Road next time", async () => {
    const regular = await person("Regular Rae");
    await db
      .prepare(
        `INSERT INTO rsvps (gathering_id, person_id, source, status, attended)
         VALUES ('romsey-past', ?, 'public', 'confirmed', 1)`,
      )
      .bind(regular)
      .run();
    expect(
      await gatheringForPerson(
        db,
        { city: "Cambridge", country: "GB", personId: regular },
        NOW,
      ),
    ).toBe("mill-dec");
  });

  it("doesn't mix up cities of the same name in different countries", async () => {
    expect(
      await gatheringForPerson(
        db,
        { city: "Cambridge", country: "US", personId: await person() },
        NOW,
      ),
    ).toBeNull();
  });
});

describe("evenings to choose from", () => {
  it("says how full an evening is, without numbers", () => {
    expect(fullness(5, 14)).toBe("room");
    expect(fullness(11, 14)).toBe("filling"); // 3 left
    expect(fullness(9, 12)).toBe("filling"); // three quarters
    expect(fullness(14, 14)).toBe("full");
    expect(fullness(15, 14)).toBe("full");
  });

  it("adds up a city's Circles for the next two nights", async () => {
    await db.batch([
      db.prepare(
        `INSERT INTO gatherings (id, circle_id, starts_at, capacity, status, created_by) VALUES
           ('mill-dec-11', 'mill', '2026-12-11T19:00:00Z', 14, 'open', 'hq'),
           ('romsey-jan', 'romsey', '2027-01-08T19:00:00Z', 2, 'open', 'hq'),
           ('romsey-feb', 'romsey', '2027-02-12T19:00:00Z', 2, 'open', 'hq')`,
      ),
    ]);
    // Romsey's December is full, but Mill Road has room that night.
    await seatNew("romsey-dec");
    await seatNew("romsey-dec");
    await seatNew("romsey-jan");
    await seatNew("romsey-jan");
    // Only the next two nights: choosing between more is harder.
    expect(await nightsOfCity(db, "Cambridge", "GB", NOW)).toEqual([
      { night: "2026-12-11", label: "Friday 11 December", fullness: "room" },
      { night: "2026-12-18", label: "Friday 18 December", fullness: "filling" },
    ]);
  });

  it("lists a Circle's next dates for its share link", async () => {
    await seatNew("romsey-dec");
    await seatNew("romsey-dec");
    expect(await datesOfCircle(db, "romsey", NOW)).toEqual([
      {
        gatheringId: "romsey-dec",
        when: "Friday 11 December, 7pm",
        fullness: "full",
      },
    ]);
    expect(await datesOfCircle(db, "ely", NOW)).toEqual([]); // resting
  });
});

describe("chairs kept for people the Pair invites", () => {
  // Romsey's December has 2 chairs; keep 1 for invites.
  beforeEach(async () => {
    await db
      .prepare("UPDATE circles SET invite_chairs = 1 WHERE id = 'romsey'")
      .run();
  });

  it("lets the website take only the chairs not kept, and invites any", async () => {
    expect((await seatNew("romsey-dec")).outcome).toBe("seated");
    // The website's one chair is taken: the next from the website waits...
    expect((await seatNew("romsey-dec")).outcome).toBe("waitlisted");
    // ...while someone invited still gets the kept chair.
    expect((await seatNew("romsey-dec", "share_link")).outcome).toBe("seated");
  });

  it("sends the homepage on to a Circle whose website chairs are free", async () => {
    await seatNew("romsey-dec");
    expect(await cityFor("cambridge", NOW)).toBe("mill-dec");
    expect(await nightsOfCity(db, "Cambridge", "GB", NOW)).toMatchObject([
      { night: "2026-12-11", fullness: "full" },
      { night: "2026-12-18" },
    ]);
  });

  it("doesn't give a kept chair to someone from the website who's waiting", async () => {
    await seatNew("romsey-dec"); // the website's chair
    await seatNew("romsey-dec"); // waits
    const invited = await seatNew("romsey-dec", "share_link");
    await cancel(invited);
    expect(await statuses("romsey-dec")).toEqual([
      "confirmed",
      "waitlist",
      "cancelled",
    ]);
    // With nothing kept, the chair is theirs.
    await db.prepare("UPDATE circles SET invite_chairs = 0").run();
    expect(await fillFromWaitlist(db, "romsey-dec", NOW)).toHaveLength(1);
  });

  it("waitlists an approved newcomer when only kept chairs are free", async () => {
    await db
      .prepare(
        "UPDATE circles SET approve_first_timers = 1 WHERE id = 'romsey'",
      )
      .run();
    const first = (await seatNew("romsey-dec")) as { rsvpId: number };
    const second = (await seatNew("romsey-dec")) as { rsvpId: number };
    // The first takes the website's one chair; the kept chair stays free.
    expect(await approvePending(db, first.rsvpId, "romsey", NOW)).toBe(
      "seated",
    );
    expect(await approvePending(db, second.rsvpId, "romsey", NOW)).toBe(
      "waitlisted",
    );
  });
});

describe("city suggestions", () => {
  it("lists the cities with an active Circle, once each", async () => {
    // Romsey and Mill Road are both in Cambridge; Ely is resting.
    expect(await citiesWithCircles(db, "gb")).toEqual(["Cambridge"]);
    expect(await citiesWithCircles(db, "US")).toEqual([]);
  });
});
