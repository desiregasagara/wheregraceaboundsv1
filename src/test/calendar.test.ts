import { describe, expect, it } from "vitest";

import { calendarFile } from "../lib/calendar";

describe("the add-to-calendar file", () => {
  const file = calendarFile(
    {
      id: "cambridge-2027-01-08",
      startsAt: "2027-01-08T19:00:00Z",
      circleName: "Romsey, by the river",
      pairNames: "Des & Yolanda",
      where: "Romsey",
      siteUrl: "https://www.example.com",
    },
    new Date("2026-12-09T10:00:00Z"),
  );

  it("has the time, the Circle and the area, with CRLF line endings", () => {
    expect(file).toContain("DTSTART:20270108T190000Z\r\n");
    expect(file).toContain("DTEND:20270108T220000Z\r\n");
    expect(file).toContain("UID:cambridge-2027-01-08@wheregraceabounds.com");
    // Commas are escaped.
    expect(file).toContain(
      "SUMMARY:Where Grace Abounds: Romsey\\, by the river",
    );
    expect(file).toContain(
      "LOCATION:Romsey (the address arrives by email two days before)",
    );
    expect(file.endsWith("END:VCALENDAR\r\n")).toBe(true);
  });
});
