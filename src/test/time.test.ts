import { describe, expect, it } from "vitest";

import { dbTime, localToUtc, zoneOffsetMinutes } from "../lib/time";

describe("localToUtc", () => {
  it("allows for British Summer Time", () => {
    expect(localToUtc("2026-09-11", "19:00", "Europe/London")).toBe(
      "2026-09-11T18:00:00Z",
    );
    expect(localToUtc("2026-11-13", "19:00", "Europe/London")).toBe(
      "2026-11-13T19:00:00Z",
    );
  });

  it("is right on the days the clocks change", () => {
    // 2027: forward on 28 March, back on 31 October.
    expect(localToUtc("2027-03-28", "19:00", "Europe/London")).toBe(
      "2027-03-28T18:00:00Z",
    );
    expect(localToUtc("2027-10-31", "19:00", "Europe/London")).toBe(
      "2027-10-31T19:00:00Z",
    );
  });

  it("works for Circles in other time zones", () => {
    expect(localToUtc("2026-12-11", "19:30", "America/New_York")).toBe(
      "2026-12-12T00:30:00Z",
    );
    expect(
      zoneOffsetMinutes(new Date("2026-06-01T12:00:00Z"), "Asia/Kolkata"),
    ).toBe(330);
  });

  it("writes times in the database's shape", () => {
    expect(dbTime(new Date("2026-12-11T19:00:00.123Z"))).toBe(
      "2026-12-11T19:00:00Z",
    );
  });
});
