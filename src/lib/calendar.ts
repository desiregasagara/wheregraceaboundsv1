// An "add to calendar" file (iCalendar, .ics) for one gathering, linked from
// guests' emails. It has the date, time, Circle and area, never the address:
// that still arrives by email two days before.

export type CalendarEvent = {
  /** The gathering's id, e.g. "cambridge-2027-01-08". */
  id: string;
  /** UTC, as in the database: "2027-01-08T19:00:00Z". */
  startsAt: string;
  circleName: string;
  pairNames: string;
  /** The area, e.g. "Romsey", or else the city. */
  where: string;
  siteUrl: string;
};

/** How long a gathering is set to last in the calendar. */
const HOURS = 3;

/** "2027-01-08T19:00:00Z" as iCalendar's UTC form, "20270108T190000Z". */
const icsTime = (utc: string) => utc.replace(/[-:]/g, "").replace(/\.\d+/, "");

/** Escapes text for iCalendar (backslash, comma, semicolon, new lines). */
const icsText = (value: string) =>
  value
    .replace(/\\/g, "\\\\")
    .replace(/[,;]/g, (c) => `\\${c}`)
    .replace(/\r?\n/g, "\\n");

export function calendarFile(e: CalendarEvent, now: Date): string {
  const end = new Date(Date.parse(e.startsAt) + HOURS * 3_600_000)
    .toISOString()
    .replace(/\.\d{3}Z$/, "Z");
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Where Grace Abounds//Gatherings//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${e.id}@wheregraceabounds.com`,
    `DTSTAMP:${icsTime(now.toISOString())}`,
    `DTSTART:${icsTime(e.startsAt)}`,
    `DTEND:${icsTime(end)}`,
    `SUMMARY:${icsText(`Where Grace Abounds: ${e.circleName}`)}`,
    `LOCATION:${icsText(`${e.where} (the address arrives by email two days before)`)}`,
    `DESCRIPTION:${icsText(`Your hosts for the evening are ${e.pairNames}. The location stays a secret until two days before, when we'll email it to you.`)}`,
    `URL:${e.siteUrl}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  // iCalendar wants CRLF line endings.
  return `${lines.join("\r\n")}\r\n`;
}
