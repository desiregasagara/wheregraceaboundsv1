import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  headingDate,
  importStatements,
  parseCsv,
  planImport,
} from "../lib/attendance-import";
import { testDatabase } from "./helpers/d1";

const TEMPLATE = readFileSync(
  join(import.meta.dirname, "../../docs/templates/attendance.csv"),
  "utf8",
);

describe("reading a sheet", () => {
  it("handles quotes, commas in names, Windows line endings and Excel's marker", () => {
    expect(parseCsv('﻿name,email\r\n"Taylor, Sam",sam@x.com\r\n\r\n')).toEqual([
      ["name", "email"],
      ["Taylor, Sam", "sam@x.com"],
    ]);
    expect(parseCsv('a,"say ""hi"""\n')).toEqual([["a", 'say "hi"']]);
  });

  it("reads dates in either order, and nothing else", () => {
    expect(headingDate("2026-09-11")).toBe("2026-09-11");
    expect(headingDate("11/09/2026")).toBe("2026-09-11"); // UK: day first
    expect(headingDate("31/02/2026")).toBeNull();
    expect(headingDate("email")).toBeNull();
  });

  it("turns the template into people and the dates they came", () => {
    const plan = planImport(TEMPLATE);
    expect(plan.dates).toEqual(["2026-09-11", "2026-10-09", "2026-11-13"]);
    expect(plan.warnings).toEqual([]);
    expect(plan.people).toContainEqual({
      name: "Jo Okafor",
      email: null,
      broughtBy: "Sam Taylor",
      attended: ["2026-10-09", "2026-11-13"],
    });
  });

  it("notes anything odd instead of guessing", () => {
    const plan = planImport(
      [
        "Name,Email,Brought by,2026-09-11,2026-10-09",
        "Sam,not-an-email,,x,maybe",
        ",nobody@x.com,,x,x",
        "Ade,ade@x.com,Someone Else,yes,",
        "Ade Two,ADE@x.com,,x,x",
      ].join("\n"),
    );
    expect(plan.warnings).toEqual([
      'Row 2 (Sam): "not-an-email" isn\'t an email, left out.',
      'Row 2 (Sam), 2026-10-09: "maybe" isn\'t a mark like x or yes; counted as not there.',
      "Row 3: no name, skipped.",
      "Row 5 (Ade Two): ade@x.com is on two rows, skipped.",
      'Ade: brought by "Someone Else", who isn\'t on the sheet; left out.',
    ]);
    expect(plan.people.map((p) => [p.name, p.email, p.attended])).toEqual([
      ["Sam", null, ["2026-09-11"]],
      ["Ade", "ade@x.com", ["2026-09-11"]],
    ]);
  });

  it("leaves out dates that haven't happened yet", () => {
    const plan = planImport(
      "name,2026-11-13,2026-12-11\nSam,x,x",
      new Date("2026-11-20T12:00:00Z"),
    );
    expect(plan.dates).toEqual(["2026-11-13"]);
    expect(plan.people[0]!.attended).toEqual(["2026-11-13"]);
    expect(plan.warnings).toEqual([
      "2026-12-11 hasn't happened yet; that column is left out.",
    ]);
  });

  it("explains a sheet it can't use", () => {
    expect(() => planImport("email,2026-09-11\nx@y.com,x")).toThrow(/"name"/);
    expect(() => planImport("name,email\nSam,s@x.com")).toThrow(/dates/);
  });
});

describe("importing into the database", () => {
  let db: D1Database;
  let dispose: () => Promise<void>;

  const run = async (csv: string, create = false) => {
    const sql = importStatements(planImport(csv), {
      circleSlug: "romsey",
      time: "19:00",
      timeZone: "Europe/London",
      createCircle: create
        ? {
            name: "Romsey Living Room",
            city: "Cambridge",
            pairNames: "Sam & Hannah",
          }
        : undefined,
    });
    await db.batch(sql.map((s) => db.prepare(s)));
  };

  const count = async (table: string) =>
    (await db
      .prepare(`SELECT COUNT(*) AS n FROM ${table}`)
      .first<{ n: number }>())!.n;

  beforeAll(async () => {
    ({ db, dispose } = await testDatabase());
  }, 60_000);
  afterAll(() => dispose?.());

  it("creates the Circle, its past gatherings, people and visits", async () => {
    await run(TEMPLATE, true);
    expect(await count("circles")).toBe(1);
    expect(await count("gatherings")).toBe(3);
    expect(await count("people")).toBe(4);
    expect(await count("rsvps")).toBe(10);

    const september = await db
      .prepare(
        "SELECT starts_at, status, origin FROM gatherings ORDER BY starts_at LIMIT 1",
      )
      .first();
    expect(september).toEqual({
      starts_at: "2026-09-11T18:00:00Z", // 7pm in summer time
      status: "completed",
      origin: "backfill",
    });
  });

  it("adds nobody twice when run again", async () => {
    await run(TEMPLATE, true);
    expect(await count("gatherings")).toBe(3);
    expect(await count("people")).toBe(4);
    expect(await count("rsvps")).toBe(10);
  });

  it("records who brought whom, on their first visit", async () => {
    const row = await db
      .prepare(
        `SELECT g.starts_at, b.name AS brought_by
           FROM rsvps r JOIN people p ON p.id = r.person_id
           JOIN people b ON b.id = r.invited_by_person_id
           JOIN gatherings g ON g.id = r.gathering_id
          WHERE p.name = 'Jo Okafor'`,
      )
      .all();
    expect(row.results).toEqual([
      { starts_at: "2026-10-09T18:00:00Z", brought_by: "Sam Taylor" },
    ]);
  });

  it("gives a name-only person their email later, rather than a second record", async () => {
    await run("name,email,2026-08-14\nJo Okafor,jo@example.com,x");
    const jo = await db
      .prepare(
        "SELECT COUNT(*) AS n, MAX(email) AS email FROM people WHERE name = 'Jo Okafor'",
      )
      .first();
    expect(jo).toEqual({ n: 1, email: "jo@example.com" });
  });

  it("works out the regulars: at least 3 of the Circle's last 6", async () => {
    const { results } = await db
      .prepare(
        `SELECT p.name, a.times_attended, a.of_last_6, a.is_regular
           FROM attendance a JOIN people p ON p.id = a.person_id
          ORDER BY p.name`,
      )
      .all();
    expect(results).toEqual([
      { name: "Hannah Taylor", times_attended: 3, of_last_6: 3, is_regular: 1 },
      { name: "Jo Okafor", times_attended: 3, of_last_6: 3, is_regular: 1 },
      { name: "Priya Shah", times_attended: 2, of_last_6: 2, is_regular: 0 },
      { name: "Sam Taylor", times_attended: 3, of_last_6: 3, is_regular: 1 },
    ]);
  });

  it("survives names with quotes in them", async () => {
    await run("name,2026-09-11\nO'Brien; DROP TABLE people,x");
    expect(
      await db
        .prepare("SELECT name FROM people WHERE name LIKE 'O''Brien%'")
        .first(),
    ).toEqual({ name: "O'Brien; DROP TABLE people" });
  });
});
