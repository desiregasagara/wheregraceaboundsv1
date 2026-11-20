// Works out the next gathering from the repeating schedule set in Sanity
// (Homepage → Gathering dates), e.g. "the second Friday of each month, except
// January, April and September".
//
// The site is rebuilt every morning (see worker/index.js), so the date moves
// on by itself the day after each gathering.

export const WEEKDAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;
export const MONTHS = [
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
] as const;
export const WEEKS = ["first", "second", "third", "fourth", "last"] as const;

export type Schedule = {
  week: (typeof WEEKS)[number];
  weekday: (typeof WEEKDAYS)[number];
  time: string;
  pausedMonths?: string[] | null | undefined;
  /** Dates (YYYY-MM-DD) to skip. */
  cancelledDates?: string[] | null | undefined;
};

export type Gathering = {
  /** YYYY-MM-DD */
  isoDate: string;
  /** e.g. "Friday, November 13th" */
  date: string;
  time: string;
};

const iso = (d: Date) => d.toISOString().slice(0, 10);

function ordinal(n: number) {
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) return `${n}th`;
  return `${n}${({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[n % 10] ?? "th"}`;
}

/** The scheduled day in a given month (dates are handled in UTC throughout). */
function dayInMonth(year: number, month: number, schedule: Schedule): Date {
  const weekday = WEEKDAYS.indexOf(schedule.weekday);
  if (schedule.week === "last") {
    const last = new Date(Date.UTC(year, month + 1, 0));
    const back = (last.getUTCDay() - weekday + 7) % 7;
    return new Date(Date.UTC(year, month, last.getUTCDate() - back));
  }
  const first = new Date(Date.UTC(year, month, 1));
  const offset = (weekday - first.getUTCDay() + 7) % 7;
  return new Date(
    Date.UTC(year, month, 1 + offset + 7 * WEEKS.indexOf(schedule.week)),
  );
}

/**
 * Every date (YYYY-MM-DD) from `from` to `to`, inclusive, that falls on a
 * rhythm such as "the second Friday". Used to open a Circle's gatherings.
 */
export function rhythmDates(
  rhythm: Pick<Schedule, "week" | "weekday">,
  from: string,
  to: string,
): string[] {
  const start = new Date(`${from}T00:00:00Z`);
  const dates: string[] = [];
  for (let i = 0; i < 24; i++) {
    const day = iso(
      dayInMonth(
        start.getUTCFullYear(),
        start.getUTCMonth() + i,
        rhythm as Schedule,
      ),
    );
    if (day > to) break;
    if (day >= from) dates.push(day);
  }
  return dates;
}

/**
 * The next gathering on or after `today`. A gathering stays "next" for the whole
 * of its day, and the following one takes over the day after.
 */
export function nextGathering(schedule: Schedule, today: Date): Gathering {
  const todayIso = iso(today);
  const paused = new Set(schedule.pausedMonths ?? []);
  const cancelled = new Set(schedule.cancelledDates ?? []);

  // Look up to two years ahead; a schedule with every month paused is a mistake.
  for (let i = 0; i < 24; i++) {
    const year = today.getUTCFullYear();
    const month = today.getUTCMonth() + i;
    const day = dayInMonth(year, month, schedule);
    const dayIso = iso(day);
    if (dayIso < todayIso) continue;
    if (paused.has(MONTHS[day.getUTCMonth()]!)) continue;
    if (cancelled.has(dayIso)) continue;

    return {
      isoDate: dayIso,
      date: `${WEEKDAYS[day.getUTCDay()]}, ${MONTHS[day.getUTCMonth()]} ${ordinal(day.getUTCDate())}`,
      time: schedule.time,
    };
  }
  throw new Error(
    "No gathering found in the next two years. Check the schedule in Sanity (Homepage → Gathering dates): are all months paused?",
  );
}

/** Fills a line such as "Next gathering: {date}, {time}" from Sanity. */
export function describeGathering(template: string, gathering: Gathering) {
  return template
    .replaceAll("{date}", gathering.date)
    .replaceAll("{time}", gathering.time);
}

/**
 * When a gathering starts, as an ISO date-time with the offset for `timeZone`
 * (e.g. "2026-11-13T19:30:00+00:00"), for search engines. Falls back to the
 * date alone if the time in Sanity isn't something like "7:30 PM".
 */
export function startsAt(gathering: Gathering, timeZone: string): string {
  const match = /^(\d{1,2})(?:[:.](\d{2}))?\s*([ap])\.?m\.?$/i.exec(
    gathering.time.trim(),
  );
  if (!match) return gathering.isoDate;
  const [, h, m = "00", ampm] = match;
  const hour = (Number(h) % 12) + (ampm!.toLowerCase() === "p" ? 12 : 0);

  // Clocks change in the small hours, so midday gives that day's offset.
  const offset =
    new Intl.DateTimeFormat("en-GB", { timeZone, timeZoneName: "longOffset" })
      .formatToParts(new Date(`${gathering.isoDate}T12:00:00Z`))
      .find((part) => part.type === "timeZoneName")!
      .value.replace("GMT", "") || "+00:00";

  return `${gathering.isoDate}T${String(hour).padStart(2, "0")}:${m}:00${offset}`;
}
