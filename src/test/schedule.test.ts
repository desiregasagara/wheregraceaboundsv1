import { describe, expect, it } from "vitest";

import { nextGathering, startsAt, type Schedule } from "../lib/schedule";

const schedule: Schedule = {
  week: "second",
  weekday: "Friday",
  time: "7:30 PM",
  pausedMonths: ["January", "April", "September"],
};
const on = (date: string) => new Date(`${date}T05:00:00Z`);
const next = (today: string, s: Schedule = schedule) =>
  nextGathering(s, on(today)).isoDate;

describe("nextGathering", () => {
  it("finds the second Friday of the month", () => {
    expect(nextGathering(schedule, on("2026-10-29"))).toEqual({
      isoDate: "2026-11-13",
      date: "Friday, November 13th",
      time: "7:30 PM",
    });
  });

  it("keeps showing a gathering on its own day, and moves on the day after", () => {
    expect(next("2026-11-13")).toBe("2026-11-13");
    expect(next("2026-11-14")).toBe("2026-12-11");
  });

  it("skips paused months, including across the new year", () => {
    expect(next("2026-12-12")).toBe("2027-02-12"); // no January
    expect(next("2027-03-13")).toBe("2027-05-14"); // no April
    expect(next("2027-08-14")).toBe("2027-10-08"); // no September
  });

  it("skips a cancelled date", () => {
    const s = {
      ...schedule,
      cancelledDates: ["2026-12-11"],
    };
    expect(next("2026-11-14", s)).toBe("2027-02-12");
  });

  it("supports other weeks and days, including the last one of the month", () => {
    expect(
      next("2026-10-01", { ...schedule, week: "first", weekday: "Sunday" }),
    ).toBe("2026-10-04");
    expect(
      next("2026-10-01", { ...schedule, week: "last", weekday: "Friday" }),
    ).toBe("2026-10-30");
    expect(
      next("2027-02-01", { ...schedule, week: "last", weekday: "Saturday" }),
    ).toBe("2027-02-27");
  });

  it("writes 1st, 2nd, 3rd and 11th–13th correctly", () => {
    const first = { ...schedule, week: "first" as const, pausedMonths: [] };
    expect(nextGathering(first, on("2027-01-01")).date).toBe(
      "Friday, January 1st",
    );
    expect(
      nextGathering({ ...first, weekday: "Saturday" }, on("2027-01-01")).date,
    ).toBe("Saturday, January 2nd");
    expect(
      nextGathering({ ...first, weekday: "Sunday" }, on("2027-01-01")).date,
    ).toBe("Sunday, January 3rd");
    expect(nextGathering(schedule, on("2027-06-01")).date).toBe(
      "Friday, June 11th",
    );
  });

  it("explains the problem if every month is paused", () => {
    const all = {
      ...schedule,
      pausedMonths: [
        "January",
        "February",
        "March",
        "April",
        "May",
        "June",
        "July",
        "August",
        "September",
        "October",
        "November",
        "December",
      ],
    };
    expect(() => nextGathering(all, on("2026-10-29"))).toThrow(
      /all months paused/,
    );
  });
});

describe("startsAt", () => {
  const at = (isoDate: string, time: string) =>
    startsAt({ isoDate, date: "", time }, "Europe/London");

  it("uses GMT in winter and BST in summer", () => {
    expect(at("2026-11-13", "7:30 PM")).toBe("2026-11-13T19:30:00+00:00");
    expect(at("2027-06-11", "7:30 PM")).toBe("2027-06-11T19:30:00+01:00");
  });

  it("reads other ways of writing the time", () => {
    expect(at("2026-11-13", "7pm")).toBe("2026-11-13T19:00:00+00:00");
    expect(at("2026-11-13", "12:15 a.m.")).toBe("2026-11-13T00:15:00+00:00");
    expect(at("2026-11-13", "12 PM")).toBe("2026-11-13T12:00:00+00:00");
  });

  it("falls back to the date when the time can't be read", () => {
    expect(at("2026-11-13", "evening")).toBe("2026-11-13");
  });
});
