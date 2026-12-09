import { describe, expect, it } from "vitest";

import {
  calendarFile,
  googleCalendarUrl,
  outlookCalendarUrl,
} from "../lib/calendar";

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
    // Never the Circle's name, which guests don't see.
    expect(file).toContain("SUMMARY:Where Grace Abounds\r\n");
    expect(file).not.toContain("by the river");
    expect(file).toContain(
      "LOCATION:Romsey (the address arrives by email two days before)",
    );
    expect(file.endsWith("END:VCALENDAR\r\n")).toBe(true);
  });

  const event = {
    id: "cambridge-2027-01-08",
    startsAt: "2027-01-08T19:00:00Z",
    circleName: "Romsey, by the river",
    pairNames: "Des & Yolanda",
    where: "Romsey",
    siteUrl: "https://www.example.com",
  };

  it("opens Google Calendar and Outlook with the evening filled in", () => {
    const google = new URL(googleCalendarUrl(event));
    expect(google.origin + google.pathname).toBe(
      "https://calendar.google.com/calendar/render",
    );
    expect(google.searchParams.get("dates")).toBe(
      "20270108T190000Z/20270108T220000Z",
    );
    expect(google.searchParams.get("text")).toBe("Where Grace Abounds");
    expect(google.searchParams.get("location")).toContain("Romsey");
    const outlook = new URL(outlookCalendarUrl(event));
    expect(outlook.searchParams.get("startdt")).toBe("2027-01-08T19:00:00Z");
    expect(outlook.searchParams.get("enddt")).toBe("2027-01-08T22:00:00Z");
  });
});
