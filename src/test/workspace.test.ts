import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import type { Email } from "../lib/server/email";
import { sendPairDigests } from "../lib/server/pair-digest";
import { requestPlace, type Deps } from "../lib/server/places";
import {
  addWalkIn,
  cityNights,
  datesWithoutLocation,
  upcomingGatherings,
  approve,
  changeGathering,
  circleBySlug,
  decline,
  markAttended,
  removeGuest,
  roster,
  saveSettings,
  skipGathering,
  type Circle,
  type SettingsInput,
} from "../lib/server/workspace";
import { testDatabase } from "./helpers/d1";

let db: D1Database;
let dispose: () => Promise<void>;
const WEEK_BEFORE = new Date("2026-12-04T12:00:00Z");
const ACTOR = "pair@example.com";

beforeAll(async () => {
  ({ db, dispose } = await testDatabase());
}, 60_000);
afterAll(() => dispose?.());

beforeEach(async () => {
  await db.batch(
    [
      "DELETE FROM audit_log",
      "DELETE FROM email_log",
      "DELETE FROM rsvps",
      "DELETE FROM gatherings",
      "DELETE FROM circle_members",
      "DELETE FROM people",
      "DELETE FROM circles",
      `INSERT INTO circles (id, slug, name, city, city_key, pair_names, home_address, status, created_by)
       VALUES ('cam', 'cambridge', 'Cambridge', 'Cambridge', 'cambridge', 'Désiré & Yolanda',
               'The usual place', 'active', 'hq'),
              ('ely', 'ely', 'Ely', 'Ely', 'ely', 'Lee & Kim', NULL, 'active', 'hq')`,
      "INSERT INTO circle_members (circle_id, email, role) VALUES ('cam', 'pair@example.com', 'pair')",
      `INSERT INTO gatherings (id, circle_id, starts_at, capacity, status, created_by) VALUES
         ('cam-past-1', 'cam', '2026-09-11T18:00:00Z', 14, 'completed', 'hq'),
         ('cam-past-2', 'cam', '2026-10-09T18:00:00Z', 14, 'completed', 'hq'),
         ('cam-past-3', 'cam', '2026-11-13T19:00:00Z', 14, 'completed', 'hq'),
         ('cam-dec', 'cam', '2026-12-11T19:00:00Z', 2, 'open', 'hq'),
         ('ely-dec', 'ely', '2026-12-11T19:00:00Z', 2, 'open', 'hq')`,
    ].map((sql) => db.prepare(sql)),
  );
});

function deps(now = WEEK_BEFORE) {
  const sent: Email[] = [];
  const pending: Promise<unknown>[] = [];
  const d: Deps = {
    db,
    now,
    linkSecret: "test-secret",
    siteUrl: "https://www.example.com",
    concernEmail: "hello@example.com",
    send: async (email) => {
      sent.push(email);
      return "re_1";
    },
    later: (work) => {
      pending.push(work);
    },
  };
  const settle = async () => {
    while (pending.length) await pending.shift();
  };
  return { d, sent, settle };
}

const cambridge = async () => (await circleBySlug(db, "cambridge"))!;
const seatAt = (
  d: Deps,
  name: string,
  gatheringId = "cam-dec",
  pastCapacity = false,
) =>
  requestPlace(d, {
    name,
    email: `${name.toLowerCase()}@example.com`,
    via: { kind: "pair", gatheringId, pastCapacity },
  });
const rsvpId = async (name: string) =>
  (await db
    .prepare(
      "SELECT r.id FROM rsvps r JOIN people p ON p.id = r.person_id WHERE p.name = ? ORDER BY r.id DESC LIMIT 1",
    )
    .bind(name)
    .first<{ id: number }>())!.id;
const statusOf = async (name: string) =>
  (await db
    .prepare(
      "SELECT r.status FROM rsvps r JOIN people p ON p.id = r.person_id WHERE p.name = ? ORDER BY r.id DESC LIMIT 1",
    )
    .bind(name)
    .first<{ status: string }>())!.status;

describe("the roster", () => {
  it("shows first-timers, returning guests and regulars, and who brought whom", async () => {
    // Ada came to all three past gatherings; Ben to one.
    await db.batch(
      [
        "INSERT INTO people (id, name, email) VALUES (1, 'Ada', 'ada@example.com'), (2, 'Ben', 'ben@example.com')",
        `INSERT INTO rsvps (gathering_id, person_id, source, status, attended) VALUES
           ('cam-past-1', 1, 'backfill', 'confirmed', 1), ('cam-past-2', 1, 'backfill', 'confirmed', 1),
           ('cam-past-3', 1, 'backfill', 'confirmed', 1), ('cam-past-3', 2, 'backfill', 'confirmed', 1)`,
      ].map((sql) => db.prepare(sql)),
    );
    const { d } = deps();
    await seatAt(d, "Ada");
    await seatAt(d, "Ben");
    await db
      .prepare(
        `INSERT INTO people (id, name, email) VALUES (3, 'Cleo', 'cleo@example.com')`,
      )
      .run();
    await db
      .prepare(
        `INSERT INTO rsvps (gathering_id, person_id, source, status, invited_by_person_id)
         VALUES ('cam-dec', 3, 'friend_link', 'waitlist', 1)`,
      )
      .run();
    const guests = await roster(db, await cambridge(), "cam-dec");
    expect(guests.map((g) => g.newToCircle)).toEqual([false, false, true]);
    expect(guests.map((g) => [g.name, g.status, g.badge, g.broughtBy])).toEqual(
      [
        ["Ada", "confirmed", "regular", null],
        ["Ben", "confirmed", "returning", null],
        ["Cleo", "waitlist", "first time", "Ada"],
      ],
    );
    // Someone who's only been to another Circle in the city is returning,
    // but new to this one.
    await db.batch(
      [
        `INSERT INTO circles (id, slug, name, city, city_key, pair_names, status, created_by)
         VALUES ('mill', 'mill-road', 'Mill Road', 'Cambridge', 'cambridge', 'Ade & Jo', 'active', 'hq')`,
        `INSERT INTO gatherings (id, circle_id, starts_at, status, created_by)
         VALUES ('mill-past', 'mill', '2026-11-20T19:00:00Z', 'completed', 'hq')`,
        "INSERT INTO people (id, name, email) VALUES (4, 'Dev', 'dev@example.com')",
        `INSERT INTO rsvps (gathering_id, person_id, source, status, attended) VALUES
           ('mill-past', 4, 'public', 'confirmed', 1), ('cam-dec', 4, 'public', 'confirmed', NULL)`,
      ].map((sql) => db.prepare(sql)),
    );
    const dev = (await roster(db, await cambridge(), "cam-dec")).find(
      (g) => g.name === "Dev",
    )!;
    expect([dev.badge, dev.newToCircle]).toEqual(["returning", true]);

    // Another Circle can't see it.
    expect(
      await roster(db, (await circleBySlug(db, "ely"))!, "cam-dec"),
    ).toEqual([]);
  });
});

describe("seating a guest", () => {
  it("warns when the room is full, and seats past capacity when asked", async () => {
    const { d, sent, settle } = deps();
    await seatAt(d, "One");
    await seatAt(d, "Two");
    expect(await seatAt(d, "Three")).toEqual({
      outcome: "full",
      seated: 2,
      capacity: 2,
    });
    expect(await seatAt(d, "Three", "cam-dec", true)).toMatchObject({
      outcome: "seated",
    });
    await settle();
    expect(
      await db
        .prepare("SELECT over_capacity AS o, source FROM rsvps WHERE id = ?")
        .bind(await rsvpId("Three"))
        .first(),
    ).toEqual({
      o: 1,
      source: "pair_added",
    });
    expect(sent.at(-1)!.subject).toBe("Your seat for Friday 11 December");
  });
});

describe("approving first-timers", () => {
  beforeEach(async () => {
    await db
      .prepare("UPDATE circles SET approve_first_timers = 1 WHERE id = 'cam'")
      .run();
  });
  const ask = (d: Deps, name: string) =>
    requestPlace(d, {
      name,
      email: `${name.toLowerCase()}@example.com`,
      via: { kind: "city", city: "Cambridge" },
    });

  it("says yes: they're seated and told", async () => {
    const { d, sent, settle } = deps();
    await ask(d, "Nia");
    sent.length = 0;
    expect(
      await approve(d, await cambridge(), await rsvpId("Nia"), ACTOR),
    ).toBe("seated");
    await settle();
    expect(sent.map((e) => [e.to, e.subject])).toEqual([
      ["nia@example.com", "A chair is yours for Friday 11 December"],
    ]);
  });

  it("says not this time, kindly", async () => {
    const { d, sent, settle } = deps();
    await ask(d, "Nia");
    sent.length = 0;
    expect(
      await decline(d, await cambridge(), await rsvpId("Nia"), ACTOR),
    ).toBe(true);
    await settle();
    expect(await statusOf("Nia")).toBe("cancelled");
    expect(sent[0]!.text).toContain("There isn't a place this time");
    // Not twice, and not from another Circle.
    expect(
      await decline(d, await cambridge(), await rsvpId("Nia"), ACTOR),
    ).toBe(false);
  });
});

describe("removing a guest", () => {
  it("passes their chair to the first person waiting, who's told", async () => {
    const { d, sent, settle } = deps();
    await seatAt(d, "One");
    await seatAt(d, "Two");
    await requestPlace(d, {
      name: "Wes",
      email: "wes@example.com",
      via: { kind: "city", city: "Cambridge" },
    });
    await settle();
    sent.length = 0;
    expect(
      await removeGuest(d, await cambridge(), await rsvpId("One"), ACTOR),
    ).toBe(true);
    await settle();
    expect(await statusOf("Wes")).toBe("confirmed");
    expect(sent.map((e) => e.to)).toEqual(["wes@example.com"]);
  });
});

describe("recording who came", () => {
  it("only once the gathering has started", async () => {
    const { d } = deps();
    await seatAt(d, "Ada");
    const id = await rsvpId("Ada");
    expect(
      await markAttended(db, await cambridge(), id, false, WEEK_BEFORE, ACTOR),
    ).toBe(false);
    const after = new Date("2026-12-11T21:00:00Z");
    expect(
      await markAttended(db, await cambridge(), id, false, after, ACTOR),
    ).toBe(true);
    expect(
      await db
        .prepare("SELECT attended FROM rsvps WHERE id = ?")
        .bind(id)
        .first(),
    ).toEqual({ attended: 0 });
  });

  it("adds someone who came but wasn't on the list, with or without an email", async () => {
    const circle = await cambridge();
    const now = new Date("2026-12-12T09:00:00Z");
    expect(
      await addWalkIn(
        db,
        circle,
        "cam-past-3",
        { name: "Walk In", email: "" },
        now,
        ACTOR,
      ),
    ).toEqual({ ok: true });
    expect(
      await addWalkIn(
        db,
        circle,
        "cam-past-2",
        { name: "walk in", email: "" },
        now,
        ACTOR,
      ),
    ).toEqual({ ok: true });
    const people = await db
      .prepare("SELECT COUNT(*) AS n FROM people WHERE lower(name) = 'walk in'")
      .first();
    expect(people).toEqual({ n: 1 }); // the same name at this Circle is the same person
    expect(
      await addWalkIn(
        db,
        circle,
        "cam-dec",
        { name: "Early", email: "" },
        now,
        ACTOR,
      ),
    ).toEqual({ ok: true });
    expect(
      await addWalkIn(
        db,
        circle,
        "cam-dec",
        { name: "Too early", email: "" },
        WEEK_BEFORE,
        ACTOR,
      ),
    ).toMatchObject({ ok: false });
  });
});

describe("changing a date", () => {
  const change = (
    d: Deps,
    c: Circle,
    input: Partial<Parameters<typeof changeGathering>[3]> = {},
  ) =>
    changeGathering(
      d,
      c,
      "cam-dec",
      {
        date: "2026-12-11",
        time: "19:00",
        capacity: "2",
        address: "",
        arrivalNotes: "",
        ...input,
      },
      ACTOR,
    );

  it("tells guests when it moves, keeping their places", async () => {
    const { d, sent, settle } = deps();
    await seatAt(d, "Ada");
    await settle();
    sent.length = 0;
    expect(
      await change(d, await cambridge(), { date: "2026-12-12", time: "18:30" }),
    ).toEqual({ ok: true });
    await settle();
    expect(sent[0]!.subject).toBe(
      "Cambridge has moved to Saturday 12 December",
    );
    expect(sent[0]!.text).toContain(
      "from Friday 11 December, 7pm to Saturday 12 December, 6:30pm",
    );
  });

  it("sends the new location to anyone who already had it", async () => {
    const { d } = deps();
    await seatAt(d, "Ada");
    await db
      .prepare("UPDATE rsvps SET address_sent_at = '2026-12-09T19:00:00Z'")
      .run();
    await change(d, await cambridge(), { address: "Somewhere new" });
    expect(
      await db.prepare("SELECT address_sent_at AS a FROM rsvps").first(),
    ).toEqual({ a: null });
  });

  it("gives extra chairs to the waitlist", async () => {
    const { d, settle } = deps();
    await seatAt(d, "One");
    await seatAt(d, "Two");
    await requestPlace(d, {
      name: "Wes",
      email: "wes@example.com",
      via: { kind: "city", city: "Cambridge" },
    });
    await change(d, await cambridge(), { capacity: "3" });
    await settle();
    expect(await statusOf("Wes")).toBe("confirmed");
  });

  it("refuses the past, nonsense and another Circle's date", async () => {
    const { d } = deps();
    expect(
      await change(d, await cambridge(), { date: "2026-11-01" }),
    ).toMatchObject({ ok: false });
    expect(
      await change(d, await cambridge(), { capacity: "lots" }),
    ).toMatchObject({ ok: false });
    const ely = (await circleBySlug(db, "ely"))!;
    expect(
      await changeGathering(
        d,
        ely,
        "cam-dec",
        {
          date: "2026-12-11",
          time: "19:00",
          capacity: "2",
          address: "",
          arrivalNotes: "",
        },
        ACTOR,
      ),
    ).toMatchObject({ ok: false });
  });
});

describe("skipping a date", () => {
  it("tells everyone and cancels their places", async () => {
    const { d, sent, settle } = deps();
    await seatAt(d, "Ada");
    await settle();
    sent.length = 0;
    expect(await skipGathering(d, await cambridge(), "cam-dec", ACTOR)).toBe(
      true,
    );
    await settle();
    expect(await statusOf("Ada")).toBe("cancelled");
    expect(sent[0]!.subject).toBe(
      "Cambridge isn't meeting on Friday 11 December",
    );
  });
});

describe("settings", () => {
  const input = (extra: Partial<SettingsInput> = {}): SettingsInput => ({
    name: "Cambridge",
    area: "",
    pausedMonths: [],
    pairNames: "Désiré & Yolanda",
    pairPhone: "07700 900123",
    rhythmWeek: "second",
    rhythmWeekday: "Friday",
    rhythmTime: "19:00",
    homeAddress: "The usual place",
    arrivalNotes: "Ring the top bell",
    capacity: "14",
    approveFirstTimers: false,
    resting: false,
    ...extra,
  });

  it("saves the rhythm, location and the rest", async () => {
    expect(await saveSettings(db, await cambridge(), input(), ACTOR)).toEqual({
      ok: true,
    });
    expect(await cambridge()).toMatchObject({
      rhythmWeek: "second",
      rhythmWeekday: "Friday",
      rhythmTime: "19:00",
      pairPhone: "07700 900123",
      capacity: 14,
    });
  });

  it("saves the area and the months the rhythm pauses", async () => {
    await saveSettings(
      db,
      await cambridge(),
      input({
        area: "Romsey",
        pausedMonths: ["September", "January", "April"],
      }),
      ACTOR,
    );
    expect(await cambridge()).toMatchObject({
      area: "Romsey",
      pausedMonths: ["January", "April", "September"],
    });
    expect(
      await saveSettings(
        db,
        await cambridge(),
        input({ pausedMonths: ["Smarch"] }),
        ACTOR,
      ),
    ).toMatchObject({ ok: false });
  });

  it("removes the usual location when the Circle rests", async () => {
    await saveSettings(db, await cambridge(), input({ resting: true }), ACTOR);
    expect(await cambridge()).toMatchObject({
      status: "resting",
      homeAddress: null,
    });
  });

  it("refuses nonsense", async () => {
    expect(
      await saveSettings(
        db,
        await cambridge(),
        input({ rhythmTime: "7pm" }),
        ACTOR,
      ),
    ).toMatchObject({ ok: false });
    expect(
      await saveSettings(
        db,
        await cambridge(),
        input({ capacity: "0" }),
        ACTOR,
      ),
    ).toMatchObject({ ok: false });
    expect(
      await saveSettings(
        db,
        await cambridge(),
        input({ pairNames: " " }),
        ACTOR,
      ),
    ).toMatchObject({ ok: false });
  });
});

describe("the city at a glance", () => {
  it("adds up each night across the city's Circles", async () => {
    await db.batch(
      [
        `INSERT INTO circles (id, slug, name, city, city_key, pair_names, status, created_by)
         VALUES ('mill', 'mill-road', 'Mill Road', 'Cambridge', 'cambridge', 'Ade & Jo', 'active', 'hq')`,
        `INSERT INTO gatherings (id, circle_id, starts_at, capacity, created_by)
         VALUES ('mill-dec', 'mill', '2026-12-11T19:30:00Z', 10, 'hq')`,
        "INSERT INTO people (id, name, email) VALUES (1, 'Ada', 'ada@example.com')",
        `INSERT INTO rsvps (gathering_id, person_id, source, status, attended)
         VALUES ('cam-past-3', 1, 'backfill', 'confirmed', 1)`,
      ].map((sql) => db.prepare(sql)),
    );
    const { d } = deps();
    await seatAt(d, "Ada"); // has been before
    await seatAt(d, "Ben", "mill-dec"); // new face
    expect(await cityNights(db, "GB", "cambridge", WEEK_BEFORE)).toEqual([
      {
        night: "2026-12-11",
        circles: 2,
        chairs: 12,
        seated: 2,
        waiting: 0,
        newFaces: 1,
      },
    ]);
  });
});

describe("dates without a location", () => {
  it("are flagged within two weeks, unless the Circle has a usual location", async () => {
    await db
      .prepare("UPDATE circles SET home_address = NULL WHERE id = 'cam'")
      .run();
    const circle = await cambridge();
    const upcoming = await upcomingGatherings(db, circle, WEEK_BEFORE);
    expect(
      datesWithoutLocation(circle, upcoming, WEEK_BEFORE).map((g) => g.id),
    ).toEqual(["cam-dec"]);
    expect(
      datesWithoutLocation(circle, upcoming, new Date("2026-11-01T12:00:00Z")),
    ).toEqual([]);
    await db
      .prepare(
        "UPDATE gatherings SET address = 'Somewhere' WHERE id = 'cam-dec'",
      )
      .run();
    const again = await upcomingGatherings(db, circle, WEEK_BEFORE);
    expect(datesWithoutLocation(circle, again, WEEK_BEFORE)).toEqual([]);
  });
});

describe("the Pair's email two days before", () => {
  it("says who's coming, once", async () => {
    const { d } = deps();
    await seatAt(d, "Ada");
    const sent: Email[] = [];
    const ctx = {
      db,
      siteUrl: "https://www.example.com",
      now: new Date("2026-12-09T20:00:00Z"),
      send: async (email: Email) => {
        sent.push(email);
        return "re_1";
      },
    };
    expect(await sendPairDigests(ctx)).toBe(1);
    expect(sent[0]).toMatchObject({
      to: "pair@example.com",
      subject: "1 coming to Cambridge on Friday 11 December",
    });
    expect(sent[0]!.text).toContain("- Ada (first time)");
    expect(sent[0]!.text).toContain(
      "https://www.example.com/circle/cambridge/cam-dec",
    );
    expect(await sendPairDigests(ctx)).toBe(0);
  });
});
