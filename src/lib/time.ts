// Times in the database are UTC text, 'YYYY-MM-DDTHH:MM:SSZ'. Pairs think in
// local time ("7pm on the 13th"), so these convert between the two, allowing
// for clocks going forward and back.

/** A time in the database's shape: 'YYYY-MM-DDTHH:MM:SSZ'. */
export const dbTime = (date: Date) =>
  date.toISOString().replace(/\.\d{3}Z$/, "Z");

/** Minutes ahead of UTC in a time zone at a moment, e.g. 60 for London in June. */
export function zoneOffsetMinutes(at: Date, timeZone: string): number {
  const label =
    new Intl.DateTimeFormat("en-GB", { timeZone, timeZoneName: "longOffset" })
      .formatToParts(at)
      .find((part) => part.type === "timeZoneName")?.value ?? "GMT";
  const match = /GMT([+-])(\d{2}):?(\d{2})?/.exec(label);
  if (!match) return 0;
  const minutes = Number(match[2]) * 60 + Number(match[3] ?? 0);
  return match[1] === "-" ? -minutes : minutes;
}

/**
 * A local date and time ('2026-09-11', '19:00') in a time zone, as a database
 * time in UTC ('2026-09-11T18:00:00Z' in London, where it's summer time).
 */
export function localToUtc(
  date: string,
  time: string,
  timeZone: string,
): string {
  const [year, month, day] = date.split("-").map(Number) as [
    number,
    number,
    number,
  ];
  const [hour, minute] = time.split(":").map(Number) as [number, number];
  const asIfUtc = Date.UTC(year, month - 1, day, hour, minute);
  // Guess with the offset at that moment, then correct with the offset at the
  // guess, which matters only within an hour of a clock change.
  let utc = asIfUtc - zoneOffsetMinutes(new Date(asIfUtc), timeZone) * 60_000;
  utc = asIfUtc - zoneOffsetMinutes(new Date(utc), timeZone) * 60_000;
  return dbTime(new Date(utc));
}

/** A local calendar date (YYYY-MM-DD) in a time zone, e.g. today in London. */
export function localDate(at: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone }).format(at);
}

/** A UTC database time's local date, e.g. "Friday 11 December". */
export function describeLocalDate(utc: string, timeZone: string): string {
  return dayOf(describeLocal(utc, timeZone));
}

/** The day of a describeLocal text: "Friday 11 December, 7pm" → "Friday 11 December". */
export const dayOf = (when: string) => when.split(", ")[0]!;

/** The time of a describeLocal text: "Friday 11 December, 7pm" → "7pm". */
export const timeOf = (when: string) => when.split(", ")[1] ?? "";

/** A calendar date (YYYY-MM-DD) as "1 January", without the weekday. */
export function dayAndMonth(date: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  }).format(new Date(`${date}T12:00:00Z`));
}

/**
 * A UTC database time as people say it locally, e.g. "Friday 11 December,
 * 7pm" or "Friday 11 December, 7:30pm".
 */
export function describeLocal(utc: string, timeZone: string): string {
  const at = new Date(utc);
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone,
      weekday: "long",
      day: "numeric",
      month: "long",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    })
      .formatToParts(at)
      .map((p) => [p.type, p.value]),
  );
  const minutes = parts["minute"] === "00" ? "" : `:${parts["minute"]}`;
  const ampm = (parts["dayPeriod"] ?? "").toLowerCase().replace(/\./g, "");
  return `${parts["weekday"]} ${parts["day"]} ${parts["month"]}, ${parts["hour"]}${minutes}${ampm}`;
}

/** A UTC database time's local clock time, e.g. "19:00", for form fields. */
export function localTime(utc: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(utc));
}

/** HQ works in UK time. */
export const HQ_TIME_ZONE = "Europe/London";

/**
 * A time stored in the database, as HQ reads it: "Thursday 10 December,
 * 9am" in UK time. Takes both shapes the database stores: ours
 * ('2026-12-10T09:00:00Z') and SQLite's own default ('2026-12-10 09:00:00',
 * in UTC, e.g. created_at in audit_log and email_log).
 */
export const describeForHq = (stored: string) =>
  describeLocal(stored.replace(" ", "T").replace(/Z?$/, "Z"), HQ_TIME_ZONE);
