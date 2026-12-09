import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { openRhythmDates } from "../lib/server/gathering-jobs";
import {
  openEarly,
  planAhead,
  skipAhead,
  unskip,
} from "../lib/server/planning";
import { circleBySlug } from "../lib/server/workspace";
import { testDatabase } from "./helpers/d1";

let db: D1Database;
let dispose: () => Promise<void>;
const NOW = new Date("2026-12-04T12:00:00Z");
const ACTOR = "pair@example.com";

beforeAll(async () => {
  ({ db, dispose } = await testDatabase());
}, 60_000);
afterAll(() => dispose?.());

beforeEach(async () => {
  await db.batch(
    [
      "DELETE FROM audit_log",
      "DELETE FROM rsvps",
      "DELETE FROM gatherings",
      "DELETE FROM locations",
      "DELETE FROM circles",
      // Second Fridays at 7pm, not meeting in April.
      `INSERT INTO circles (id, slug, name, city, city_key, pair_names, status, created_by,
                            rhythm_week, rhythm_weekday, rhythm_time, rhythm_paused_months, capacity)
       VALUES ('cam', 'cambridge', 'Cambridge', 'Cambridge', 'cambridge', 'Des & Yolanda',
               'active', 'hq', 'second', 'Friday', '19:00', 'April', 12)`,
      `INSERT INTO locations (id, circle_id, label, address, capacity, is_default) VALUES
         (1, 'cam', 'The usual place', '1 Usual Street', 14, 1),
         (2, 'cam', 'Upstairs', '2 Other Street', 10, 0)`,
      // December is open already, as the hourly job would have done.
      `INSERT INTO gatherings (id, circle_id, starts_at, capacity, status, origin, created_by)
       VALUES ('cambridge-2026-12-11', 'cam', '2026-12-11T19:00:00Z', 14, 'open', 'rhythm', 'system')`,
    ].map((sql) => db.prepare(sql)),
  );
});

const cambridge = async () => (await circleBySlug(db, "cambridge"))!;
const plan = async () =>
  (await planAhead(db, await cambridge(), NOW)).map((d) => [d.date, d.state]);

describe("planning ahead", () => {
  it("shows open dates and those the rhythm will open, skipping paused months", async () => {
    expect(await plan()).toEqual([
      ["2026-12-11", "open"],
      ["2027-01-08", "planned"],
      ["2027-02-12", "planned"],
      ["2027-03-12", "planned"],
      // No April.
      ["2027-05-14", "planned"],
    ]);
    const [, january, , march] = await planAhead(db, await cambridge(), NOW);
    // 13 weeks before.
    expect(march!.opens).toBe("around 11 December");
    expect(january).toMatchObject({
      when: "Friday 8 January, 7pm",
      opensOn: "2026-10-09",
      // Due already: the hourly job opens it.
      opens: "within the hour",
      capacity: 14,
      locationLabel: "The usual place",
    });
  });

  it("skips a date ahead of time, so the rhythm never opens it, and brings it back", async () => {
    const c = await cambridge();
    expect(await skipAhead(db, c, "2027-05-14", NOW, ACTOR)).toEqual({
      ok: true,
    });
    expect((await plan())[4]).toEqual(["2027-05-14", "skipped"]);
    // Once it's in range, the hourly job leaves it alone.
    await openRhythmDates(db, new Date("2027-03-01T12:00:00Z"));
    expect(
      await db
        .prepare(
          "SELECT status FROM gatherings WHERE id = 'cambridge-2027-05-14'",
        )
        .first(),
    ).toEqual({ status: "cancelled" });

    // Brought back while still far off, it's planned again.
    expect(await unskip(db, c, "cambridge-2027-05-14", NOW, ACTOR)).toEqual({
      ok: true,
    });
    expect((await plan())[4]).toEqual(["2027-05-14", "planned"]);

    // Brought back once it's due to be open, it opens.
    await skipAhead(db, c, "2027-01-08", NOW, ACTOR);
    await unskip(db, c, "cambridge-2027-01-08", NOW, ACTOR);
    expect((await plan())[1]).toEqual(["2027-01-08", "open"]);
  });

  it("opens a date early, at the location chosen", async () => {
    expect(
      await openEarly(db, await cambridge(), "2027-03-12", "2", NOW, ACTOR),
    ).toEqual({ ok: true, id: "cambridge-2027-03-12" });
    expect(
      await db
        .prepare(
          "SELECT starts_at AS s, capacity AS c, location_id AS l, status FROM gatherings WHERE id = 'cambridge-2027-03-12'",
        )
        .first(),
    ).toEqual({ s: "2027-03-12T19:00:00Z", c: 10, l: 2, status: "open" });
    expect((await plan())[3]).toEqual(["2027-03-12", "open"]);
  });

  it("only acts on dates still to open", async () => {
    const c = await cambridge();
    // Open already, not a rhythm day, and in a paused month.
    for (const date of ["2026-12-11", "2027-01-09", "2027-04-09"]) {
      expect(await skipAhead(db, c, date, NOW, ACTOR)).toMatchObject({
        ok: false,
      });
      expect(await openEarly(db, c, date, "", NOW, ACTOR)).toMatchObject({
        ok: false,
      });
    }
  });

  it("plans nothing for a resting Circle, or one without a rhythm", async () => {
    await db.prepare("UPDATE circles SET status = 'resting'").run();
    expect(await plan()).toEqual([["2026-12-11", "open"]]);
    await db
      .prepare("UPDATE circles SET status = 'active', rhythm_week = NULL")
      .run();
    expect(await plan()).toEqual([["2026-12-11", "open"]]);
  });
});
