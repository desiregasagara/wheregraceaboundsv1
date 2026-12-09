// "Add to calendar" for one gathering, linked from guests' emails: Google
// Calendar and Outlook (their "add event" pages, filled in) and a file
// (iCalendar, .ics) for Apple's calendar and the rest. The date, time and area,
// never the address, which still arrives by email two days before.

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
    `SUMMARY:${icsText("Where Grace Abounds")}`,
    `LOCATION:${icsText(words(e).where)}`,
    `DESCRIPTION:${icsText(words(e).details)}`,
    `URL:${e.siteUrl}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  // iCalendar wants CRLF line endings.
  return `${lines.join("\r\n")}\r\n`;
}

const isoUtc = (ms: number) =>
  new Date(ms).toISOString().replace(/\.\d{3}Z$/, "Z");

/** The event's words, the same in every calendar. */
const words = (e: CalendarEvent) => ({
  title: "Where Grace Abounds",
  where: `${e.where} (the address arrives by email two days before)`,
  details: `Your hosts for the evening are ${e.pairNames}. The location stays a secret until two days before, when we'll email it to you.\n\n${e.siteUrl}`,
});

/** Google Calendar's "add event" page, filled in. */
export function googleCalendarUrl(e: CalendarEvent): string {
  const start = Date.parse(e.startsAt);
  const w = words(e);
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: w.title,
    dates: `${icsTime(isoUtc(start))}/${icsTime(isoUtc(start + HOURS * 3_600_000))}`,
    details: w.details,
    location: w.where,
  });
  return `https://calendar.google.com/calendar/render?${params}`;
}

/** Outlook's "new event" page (Outlook.com and Microsoft 365), filled in. */
export function outlookCalendarUrl(e: CalendarEvent): string {
  const start = Date.parse(e.startsAt);
  const w = words(e);
  const params = new URLSearchParams({
    path: "/calendar/action/compose",
    rru: "addevent",
    subject: w.title,
    startdt: isoUtc(start),
    enddt: isoUtc(start + HOURS * 3_600_000),
    body: w.details,
    location: w.where,
  });
  return `https://outlook.live.com/calendar/0/deeplink/compose?${params}`;
}

/** The links guests' emails offer: each opens their own calendar, filled in. */
export const calendarLinks = (siteUrl: string, gatheringId: string) => ({
  google: `${siteUrl}/calendar/add/google/${gatheringId}`,
  outlook: `${siteUrl}/calendar/add/outlook/${gatheringId}`,
  other: `${siteUrl}/calendar/${gatheringId}.ics`,
});
