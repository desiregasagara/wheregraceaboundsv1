import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import {
  clearExpiredSignIns,
  closeStarted,
  completeFinished,
  openRhythmDates,
} from "../lib/server/gathering-jobs";
import { rhythmDates } from "../lib/schedule";
import { testDatabase } from "./helpers/d1";

let db: D1Database;
let dispose: () => Promise<void>;

beforeAll(async () => {
  ({ db, dispose } = await testDatabase());
}, 60_000);
afterAll(() => dispose?.());

beforeEach(async () => {
  await db.batch(
    [
      "DELETE FROM rsvps",
      "DELETE FROM gatherings",
      "DELETE FROM people",
      "DELETE FROM circles",
      "DELETE FROM login_tokens",
      "DELETE FROM sessions",
      `INSERT INTO circles (id, slug, name, city, city_key, pair_names, status, created_by,
                            rhythm_week, rhythm_weekday, rhythm_time, capacity, home_address)
       VALUES ('romsey', 'romsey', 'Romsey', 'Cambridge', 'cambridge', 'Sam & Hannah', 'active', 'hq',
               'second', 'Friday', '19:00', 12, '1 Example Street'),
              ('ely', 'ely', 'Ely', 'Ely', 'ely', 'Lee & Kim', 'resting', 'hq',
               'first', 'Monday', '19:00', 12, NULL)`,
    ].map((sql) => db.prepare(sql)),
  );
});

const gatherings = async () =>
  (
    await db
      .prepare(
        "SELECT id, starts_at, capacity, status, origin FROM gatherings ORDER BY starts_at",
      )
      .all()
  ).results;

describe("rhythm dates", () => {
  it("lists a rhythm's dates in a range", () => {
    expect(
      rhythmDates(
        { week: "second", weekday: "Friday" },
        "2026-11-14",
        "2027-02-28",
      ),
    ).toEqual(["2026-12-11", "2027-01-08", "2027-02-12"]);
    expect(
      rhythmDates(
        { week: "last", weekday: "Sunday" },
        "2026-11-01",
        "2026-11-30",
      ),
    ).toEqual(["2026-11-29"]);
  });
});

describe("opening dates from each Circle's rhythm", () => {
  it("opens about six weeks ahead, at the right local time, for active Circles only", async () => {
    expect(await openRhythmDates(db, new Date("2026-11-20T12:00:00Z"))).toBe(1);
    expect(await gatherings()).toEqual([
      {
        id: "romsey-2026-12-11",
        starts_at: "2026-12-11T19:00:00Z",
        capacity: 12,
        status: "open",
        origin: "rhythm",
      },
    ]);
    // Later, the next date comes into range; summer dates open at 18:00 UTC.
    await openRhythmDates(db, new Date("2027-05-01T12:00:00Z"));
    expect((await gatherings()).map((g) => g["starts_at"])).toContain(
      "2027-05-14T18:00:00Z",
    );
  });

  it("opens nothing twice, and doesn't reopen a date the Pair skipped", async () => {
    const now = new Date("2026-11-20T12:00:00Z");
    await openRhythmDates(db, now);
    await db.prepare("UPDATE gatherings SET status = 'cancelled'").run();
    expect(await openRhythmDates(db, now)).toBe(0);
    expect(await gatherings()).toHaveLength(1);
  });

  it("skips the months the rhythm pauses", async () => {
    await db
      .prepare(
        "UPDATE circles SET rhythm_paused_months = 'January,April,September' WHERE id = 'romsey'",
      )
      .run();
    await openRhythmDates(db, new Date("2026-12-20T12:00:00Z"));
    // Six weeks from 20 December reaches into February; January is skipped.
    expect((await gatherings()).map((g) => g["id"])).toEqual([]);
    await openRhythmDates(db, new Date("2027-01-05T12:00:00Z"));
    expect((await gatherings()).map((g) => g["id"])).toEqual([
      "romsey-2027-02-12",
    ]);
  });

  it("doesn't open today's gathering once it has started", async () => {
    expect(await openRhythmDates(db, new Date("2026-12-11T19:30:00Z"))).toBe(1);
    expect((await gatherings())[0]).toMatchObject({ id: "romsey-2027-01-08" });
  });
});

describe("after a gathering", () => {
  beforeEach(async () => {
    await db.batch(
      [
        `INSERT INTO gatherings (id, circle_id, starts_at, address, created_by)
         VALUES ('romsey-2026-12-11', 'romsey', '2026-12-11T19:00:00Z', '9 Elsewhere Road', 'hq')`,
        "INSERT INTO people (id, name) VALUES (1, 'Came'), (2, 'No-show'), (3, 'Waiting')",
        `INSERT INTO rsvps (gathering_id, person_id, source, status, attended) VALUES
           ('romsey-2026-12-11', 1, 'public', 'confirmed', NULL),
           ('romsey-2026-12-11', 2, 'public', 'confirmed', 0),
           ('romsey-2026-12-11', 3, 'public', 'waitlist', NULL)`,
      ].map((sql) => db.prepare(sql)),
    );
  });

  it("closes RSVPs once it starts", async () => {
    await closeStarted(db, new Date("2026-12-11T18:59:00Z"));
    expect((await gatherings())[0]).toMatchObject({ status: "open" });
    await closeStarted(db, new Date("2026-12-11T19:00:00Z"));
    expect((await gatherings())[0]).toMatchObject({ status: "closed" });
  });

  it("completes it the next morning: guests count as came unless unticked, and its address goes", async () => {
    await completeFinished(db, new Date("2026-12-11T22:00:00Z")); // too soon
    expect((await gatherings())[0]).toMatchObject({ status: "open" });

    await completeFinished(db, new Date("2026-12-12T08:00:00Z"));
    const g = await db
      .prepare("SELECT status, address, address_purged_at FROM gatherings")
      .first();
    expect(g).toEqual({
      status: "completed",
      address: null,
      address_purged_at: "2026-12-12T08:00:00Z",
    });
    const { results } = await db
      .prepare("SELECT person_id, attended FROM rsvps ORDER BY person_id")
      .all();
    expect(results).toEqual([
      { person_id: 1, attended: 1 },
      { person_id: 2, attended: 0 }, // the Pair's untick stands
      { person_id: 3, attended: null }, // waitlisted, not there
    ]);
    // The Circle's usual home is kept, as the Pair chose.
    expect(
      await db
        .prepare("SELECT home_address FROM circles WHERE id = 'romsey'")
        .first(),
    ).toEqual({
      home_address: "1 Example Street",
    });
  });
});

describe("clearing expired sign-ins", () => {
  it("removes ended links and sessions, and keeps live ones", async () => {
    await db.batch(
      [
        `INSERT INTO login_tokens (token_hash, email, expires_at) VALUES
           ('old', 'a@x.com', '2026-11-01T00:00:00Z'), ('new', 'a@x.com', '2026-12-01T00:00:00Z')`,
        `INSERT INTO sessions (token_hash, email, expires_at) VALUES
           ('old', 'a@x.com', '2026-11-01T00:00:00Z'), ('new', 'a@x.com', '2026-12-30T00:00:00Z')`,
      ].map((sql) => db.prepare(sql)),
    );
    await clearExpiredSignIns(db, new Date("2026-11-20T00:00:00Z"));
    expect(
      await db.prepare("SELECT token_hash FROM login_tokens").all(),
    ).toMatchObject({ results: [{ token_hash: "new" }] });
    expect(
      await db.prepare("SELECT token_hash FROM sessions").all(),
    ).toMatchObject({ results: [{ token_hash: "new" }] });
  });
});
