// Works out the next gathering from the repeating schedule set in Sanity
// (Homepage → Next gathering), e.g. "the second Friday of each month, except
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
  seatsTotal: number;
  pausedMonths?: string[] | null | undefined;
  /** Changes for one particular date: seats left, or cancelled. */
  sessionUpdates?:
    | {
        date: string;
        seatsLeft?: number | null | undefined;
        cancelled?: boolean | null | undefined;
      }[]
    | null
    | undefined;
};

export type Gathering = {
  /** YYYY-MM-DD */
  isoDate: string;
  /** e.g. "Friday, November 13th" */
  date: string;
  time: string;
  seatsLeft: number;
  seatsTotal: number;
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
 * The next gathering on or after `today`. A gathering stays "next" for the whole
 * of its day, and the following one takes over the day after.
 */
export function nextGathering(schedule: Schedule, today: Date): Gathering {
  const todayIso = iso(today);
  const paused = new Set(schedule.pausedMonths ?? []);
  const updates = new Map(
    (schedule.sessionUpdates ?? []).map((u) => [u.date, u]),
  );

  // Look up to two years ahead; a schedule with every month paused is a mistake.
  for (let i = 0; i < 24; i++) {
    const year = today.getUTCFullYear();
    const month = today.getUTCMonth() + i;
    const day = dayInMonth(year, month, schedule);
    const dayIso = iso(day);
    if (dayIso < todayIso) continue;
    if (paused.has(MONTHS[day.getUTCMonth()]!)) continue;
    const update = updates.get(dayIso);
    if (update?.cancelled) continue;

    return {
      isoDate: dayIso,
      date: `${WEEKDAYS[day.getUTCDay()]}, ${MONTHS[day.getUTCMonth()]} ${ordinal(day.getUTCDate())}`,
      time: schedule.time,
      seatsLeft: update?.seatsLeft ?? schedule.seatsTotal,
      seatsTotal: schedule.seatsTotal,
    };
  }
  throw new Error(
    "No gathering found in the next two years. Check the schedule in Sanity (Homepage → Next gathering): are all months paused?",
  );
}
