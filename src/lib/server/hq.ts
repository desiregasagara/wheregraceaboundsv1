// HQ's tools (/admin), for the day-to-day requests that would otherwise need a
// developer (docs/ROADMAP.md, "Keeping it low-maintenance"): start a Circle,
// pause one, edit who leads it, sign someone out everywhere, pass people
// waiting in a city to a Pair, and read the scheduled jobs' status and the
// change log. Every change is recorded in audit_log, like the Pairs' own.

import { cityKey } from "../city";
import { checkPlace } from "./circle-place";
import { MONTHS, WEEKDAYS, WEEKS } from "../schedule";
import { dbTime, HQ_TIME_ZONE } from "../time";
import { audit, problem, type Problem } from "./audit";
import { looksLikeEmail, normalizeEmail } from "./auth";
import { render } from "./email-layout";
import {
  alreadyInvited,
  checkNewPair,
  uniqueSlug,
  welcomeNewPair,
} from "./growth";
import { HOURLY_STALE_AFTER_HOURS } from "./jobs";
import { deliver, DEFAULT_COUNTRY, type Deps } from "./places";
import { skipGathering, upcomingGatherings, type Circle } from "./workspace";
import { pairEmailsOf } from "./sql";

type Rhythm = {
  week: string;
  weekday: string;
  time: string;
  pausedMonths?: readonly string[] | null | undefined;
};

type StartInput = {
  name: string;
  area: string;
  city: string;
  country: string;
  timezone: string;
  pairNames: string;
  email1: string;
  email2: string;
  /** The Circle that started it, if a Pair's (its slug); "" for HQ's own. */
  parentSlug: string;
};

/**
 * Starts a Circle as HQ: pending until one of its Pair signs in, like a
 * commissioned one, and emailed the same welcome. With no parent it's a
 * first-generation Circle; with one, the parent's rhythm is copied, as when
 * its Pair commissions. Otherwise it starts on the default rhythm (the
 * homepage's schedule in Sanity), which the Pair can change in Settings.
 */
export async function startCircle(
  deps: Deps,
  input: StartInput,
  defaultRhythm: Rhythm,
  actor: string,
): Promise<{ ok: true; slug: string } | Problem> {
  const { db } = deps;
  const checked = checkNewPair(input);
  if (!checked.ok) return checked;
  const invited = await alreadyInvited(db, checked.emails);
  if (invited) return invited;
  const place = checkPlace({
    city: input.city,
    country: input.country || DEFAULT_COUNTRY,
    timezone: input.timezone || HQ_TIME_ZONE,
  });
  if (!place.ok) return place;
  const { city, country, timezone } = place;
  if (input.area.trim().length > 60)
    return problem("The area can be up to 60 characters.");

  let parent: {
    id: string;
    week: string | null;
    weekday: string | null;
    time: string | null;
    pausedMonths: string | null;
    capacity: number;
  } | null = null;
  if (input.parentSlug) {
    parent = await db
      .prepare(
        `SELECT id, rhythm_week AS week, rhythm_weekday AS weekday, rhythm_time AS time,
                rhythm_paused_months AS pausedMonths, capacity
           FROM circles WHERE slug = ?`,
      )
      .bind(input.parentSlug)
      .first();
    if (!parent) return problem("That Circle to start it from isn't known.");
  }
  const rhythm =
    parent?.week && parent.weekday && parent.time
      ? {
          week: parent.week,
          weekday: parent.weekday,
          time: parent.time,
          pausedMonths: parent.pausedMonths,
        }
      : {
          ...defaultRhythm,
          pausedMonths: defaultRhythm.pausedMonths?.join(",") || null,
        };
  // A rhythm that doesn't fit the database's rules starts the Circle without
  // one: its Pair sets it in Settings.
  const fits =
    (WEEKS as readonly string[]).includes(rhythm.week) &&
    (WEEKDAYS as readonly string[]).includes(rhythm.weekday) &&
    /^([01]\d|2[0-3]):[0-5]\d$/.test(rhythm.time);
  const paused = (rhythm.pausedMonths ?? "")
    .split(",")
    .filter((m) => (MONTHS as readonly string[]).includes(m));

  const name = input.name.trim();
  const pairNames = input.pairNames.trim();
  const slug = await uniqueSlug(db, name);
  const id = crypto.randomUUID();
  await db.batch([
    db
      .prepare(
        `INSERT INTO circles (id, slug, name, area, city, city_key, country, timezone, pair_names,
                              parent_circle_id, rhythm_week, rhythm_weekday, rhythm_time,
                              rhythm_paused_months, capacity, status, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`,
      )
      .bind(
        id,
        slug,
        name,
        input.area.trim() || null,
        city,
        cityKey(city),
        country,
        timezone,
        pairNames,
        parent?.id ?? null,
        fits ? rhythm.week : null,
        fits ? rhythm.weekday : null,
        fits ? rhythm.time : null,
        fits && paused.length ? paused.join(",") : null,
        parent?.capacity ?? 14,
        actor,
      ),
    ...checked.emails.map((email) =>
      db
        .prepare(
          `INSERT INTO circle_members (circle_id, email, role, invited_by, person_id)
           VALUES (?, ?, 'pair', ?, (SELECT id FROM people WHERE email = ?))`,
        )
        .bind(id, email, actor, email),
    ),
  ]);
  for (const to of checked.emails) {
    welcomeNewPair(deps, {
      to,
      replyTo: actor,
      name,
      pairNames,
      city,
      by: null,
    });
  }
  await audit(db, actor, "circle.started", id, slug, {
    name,
    city,
    parent: input.parentSlug || null,
    emails: checked.emails,
  });
  return { ok: true, slug };
}

/**
 * Pauses a Circle (HQ only), e.g. while a concern is looked into. While
 * paused it takes no new guests, opens no dates, and nothing goes out about
 * its coming evenings: no address emails, "Still coming?", or the host's
 * emails before a date (each is sent if it's still due once unpaused). Its Pair
 * can still sign in and see it. Optionally its upcoming dates are skipped
 * too, and their guests told (the Pair's "skip this date").
 */
export async function pauseCircle(
  deps: Deps,
  circle: Circle,
  input: { cancelUpcoming: boolean },
  actor: string,
): Promise<{ ok: true; cancelled: number } | Problem> {
  if (circle.status === "paused") return problem("It's paused already.");
  const { db } = deps;
  await db
    .prepare("UPDATE circles SET status = 'paused' WHERE id = ?")
    .bind(circle.id)
    .run();
  let cancelled = 0;
  if (input.cancelUpcoming) {
    for (const g of await upcomingGatherings(db, circle, deps.now)) {
      if (
        new Date(g.startsAt) > deps.now &&
        (await skipGathering(deps, circle, g.id, actor))
      )
        cancelled++;
    }
  }
  await audit(db, actor, "circle.paused", circle.id, circle.slug, {
    was: circle.status,
    cancelled,
  });
  return { ok: true, cancelled };
}

/**
 * Lets a paused Circle meet again: active if one of its Pair has signed in,
 * otherwise pending as before. Anything held while it was paused (an address
 * email that's due, say) goes out on the next hourly run.
 */
export async function unpauseCircle(
  db: D1Database,
  circle: Circle,
  actor: string,
): Promise<{ ok: true; status: string } | Problem> {
  if (circle.status !== "paused") return problem("It isn't paused.");
  const signedIn = await db
    .prepare(
      "SELECT 1 FROM circle_members WHERE circle_id = ? AND accepted_at IS NOT NULL",
    )
    .bind(circle.id)
    .first();
  const status = signedIn ? "active" : "pending";
  await db
    .prepare("UPDATE circles SET status = ? WHERE id = ? AND status = 'paused'")
    .bind(status, circle.id)
    .run();
  await audit(db, actor, "circle.unpaused", circle.id, circle.slug, {
    status,
  });
  return { ok: true, status };
}

/**
 * Signs an email out of every browser, and cancels any sign-in links not yet
 * used, e.g. when a phone is lost. They can sign in again with a new link, if
 * they're still allowed to.
 */
export async function signOutEverywhere(
  db: D1Database,
  emailInput: string,
  actor: string,
  now: Date,
): Promise<{ ok: true; sessions: number } | Problem> {
  const email = normalizeEmail(emailInput);
  if (!looksLikeEmail(email)) return problem("Please give their email.");
  const [sessions] = await db.batch([
    db.prepare("DELETE FROM sessions WHERE email = ?").bind(email),
    db
      .prepare(
        "UPDATE login_tokens SET used_at = ? WHERE email = ? AND used_at IS NULL",
      )
      .bind(dbTime(now), email),
  ]);
  const n = sessions!.meta.changes ?? 0;
  await audit(db, actor, "signed_out_everywhere", null, email, {
    sessions: n,
  });
  return { ok: true, sessions: n };
}

/** How many browsers each email is signed in on, now. */
export async function signedInCounts(
  db: D1Database,
  emails: string[],
  now: Date,
): Promise<Map<string, number>> {
  if (!emails.length) return new Map();
  const { results } = await db
    .prepare(
      `SELECT email, COUNT(*) AS n FROM sessions
        WHERE expires_at > ? AND email IN (${emails.map(() => "?").join(", ")})
        GROUP BY email`,
    )
    .bind(dbTime(now), ...emails)
    .all<{ email: string; n: number }>();
  return new Map(results.map((r) => [r.email, r.n]));
}

/**
 * Passes the people waiting in a city (who asked for a seat where there was
 * no gathering for them) to a Pair who can invite them: one email to the
 * Circle's Pair with each person's name and email, replies to HQ. Each person
 * is passed once; HQ sees to whom, and when.
 */
export async function passInterest(
  deps: Deps,
  input: { country: string; cityKey: string; circleSlug: string },
  actor: string,
): Promise<{ ok: true; passed: number; circleName: string } | Problem> {
  const { db, now } = deps;
  const circle = await db
    .prepare(
      `SELECT id, slug, name, city, pair_names AS pairNames,
              ${pairEmailsOf("circles")} AS pairEmails
         FROM circles WHERE slug = ? AND status = 'active'`,
    )
    .bind(input.circleSlug)
    .first<{
      id: string;
      slug: string;
      name: string;
      city: string;
      pairNames: string;
      pairEmails: string | null;
    }>();
  if (!circle?.pairEmails)
    return problem(
      "Please choose an active Circle with a Pair to pass them to.",
    );
  const { results: waiting } = await db
    .prepare(
      `SELECT i.person_id AS personId, i.city, p.name, p.email
         FROM interest i JOIN people p ON p.id = i.person_id
        WHERE i.country = ? AND i.city_key = ? AND i.passed_at IS NULL
          AND p.email IS NOT NULL
        ORDER BY i.created_at`,
    )
    .bind(input.country, input.cityKey)
    .all<{ personId: number; city: string; name: string; email: string }>();
  if (!waiting.length)
    return problem("Everyone waiting there has been passed to a Pair already.");
  const city = waiting[0]!.city;

  // Marked first, so a second press (or two HQ people at once) can't send the
  // same people twice; anyone already marked meanwhile is left out.
  const marked = await db
    .prepare(
      `UPDATE interest SET passed_to_circle_id = ?, passed_at = ?
        WHERE passed_at IS NULL
          AND person_id IN (${waiting.map(() => "?").join(", ")})
        RETURNING person_id AS personId`,
    )
    .bind(circle.id, dbTime(now), ...waiting.map((w) => w.personId))
    .all<{ personId: number }>();
  const ids = new Set(marked.results.map((m) => m.personId));
  const people = waiting.filter((w) => ids.has(w.personId));
  if (!people.length)
    return problem("Everyone waiting there has been passed to a Pair already.");

  for (const to of circle.pairEmails.split(",")) {
    deps.later(
      deliver(
        deps,
        "interest_passed",
        {
          to,
          replyTo: actor,
          ...render({
            subject: `${people.length === 1 ? "Someone" : `${people.length} people`} waiting in ${city}`,
            heading: `Waiting in ${city}`,
            blocks: [
              { p: `Dear ${circle.pairNames},` },
              {
                p: `${people.length === 1 ? "This person" : "These people"} asked for a seat at a gathering in ${city}, and we thought of you. Would you invite them? Your Circle's link takes them straight to your next dates.`,
              },
              { lines: people.map((p) => `${p.name}: ${p.email}`) },
              {
                link: "Your Circle's link",
                url: `${deps.siteUrl}/c/${circle.slug}`,
              },
              {
                p: "If they're too far away, reply and let us know, and we'll think again.",
              },
              {
                small:
                  "Please keep their details to inviting them, and don't share them further.",
              },
            ],
          }),
        },
        null,
      ),
    );
  }
  await audit(
    db,
    actor,
    "interest.passed",
    circle.id,
    `${input.country}/${input.cityKey}`,
    { city, people: people.length },
  );
  return { ok: true, passed: people.length, circleName: circle.name };
}

/** The scheduled jobs, in the order they run, and what each does. */
const JOBS: { name: string; label: string; everyHours: number }[] = [
  { name: "hourly", label: "The hourly run, as a whole", everyHours: 1 },
  {
    name: "open-rhythm-dates",
    label: "Opening dates from rhythms",
    everyHours: 1,
  },
  {
    name: "close-started",
    label: "Closing gatherings that have started",
    everyHours: 1,
  },
  {
    name: "seat-from-opened-chairs",
    label: "Seating the waitlist from opened chairs",
    everyHours: 1,
  },
  {
    name: "address-emails",
    label: "Address emails, two days before",
    everyHours: 1,
  },
  { name: "host-emails", label: "Emails to hosts", everyHours: 1 },
  {
    name: "still-coming-emails",
    label: "“Still coming?”, a week before",
    everyHours: 1,
  },
  {
    name: "pair-digests",
    label: "The Pairs' email two days before",
    everyHours: 1,
  },
  {
    name: "complete-finished",
    label: "Completing gatherings, the day after",
    everyHours: 1,
  },
  {
    name: "guest-thanks",
    label: "Thanking guests who came, the morning after",
    everyHours: 1,
  },
  {
    name: "walk-with",
    label: "Releasing new Circles, and emailing their Mentor Pairs",
    everyHours: 1,
  },
  {
    name: "clear-expired-sign-ins",
    label: "Clearing expired sign-ins",
    everyHours: 1,
  },
  {
    name: "forget-old-email-content",
    label: "Clearing old email copies",
    everyHours: 1,
  },
  {
    name: "daily-rebuild",
    label: "Rebuilding the site, daily at 05:00",
    everyHours: 24,
  },
];

type JobState = "ok" | "failing" | "late" | "never";
type JobStatus = {
  name: string;
  label: string;
  state: JobState;
  lastSuccessAt: string | null;
  lastError: string | null;
  lastErrorAt: string | null;
};

/**
 * When each scheduled job last worked, and whether it's in trouble: failing
 * (its last run failed), late (no success for a while: 3 hours for the hourly
 * steps, as the daily check uses, and 26 for the daily rebuild), or never run.
 */
export async function jobStatus(
  db: D1Database,
  now: Date,
): Promise<JobStatus[]> {
  const { results } = await db
    .prepare(
      `SELECT job, last_success_at AS lastSuccessAt, last_error AS lastError,
              last_error_at AS lastErrorAt FROM job_runs`,
    )
    .all<{
      job: string;
      lastSuccessAt: string | null;
      lastError: string | null;
      lastErrorAt: string | null;
    }>();
  const byName = new Map(results.map((r) => [r.job, r]));
  const known = new Set(JOBS.map((j) => j.name));
  const all = [
    ...JOBS,
    // A job added to jobs.ts but not to JOBS still shows, by its name.
    ...results
      .filter((r) => !known.has(r.job))
      .map((r) => ({ name: r.job, label: r.job, everyHours: 1 })),
  ];
  return all.map((job) => {
    const run = byName.get(job.name);
    const lastSuccessAt = run?.lastSuccessAt ?? null;
    const lastErrorAt = run?.lastErrorAt ?? null;
    const lateAfter =
      (job.everyHours === 1 ? HOURLY_STALE_AFTER_HOURS : 26) * 3_600_000;
    const state: JobState =
      lastErrorAt && (!lastSuccessAt || lastErrorAt >= lastSuccessAt)
        ? "failing"
        : !lastSuccessAt
          ? "never"
          : now.getTime() - new Date(lastSuccessAt).getTime() > lateAfter
            ? "late"
            : "ok";
    return {
      name: job.name,
      label: job.label,
      state,
      lastSuccessAt,
      lastError: state === "failing" ? (run?.lastError ?? null) : null,
      lastErrorAt,
    };
  });
}

/** What each change in the log was, in words. */
const ACTIONS: Record<string, string> = {
  signed_in: "Signed in",
  signed_out_everywhere: "Signed out everywhere",
  "attendance.imported": "Past sign-in sheet imported",
  "circle.started": "Circle started by HQ",
  "circle.commissioned": "New Pair commissioned",
  "circle.paused": "Circle paused",
  "circle.unpaused": "Circle unpaused",
  "circle.settings_saved": "Settings saved",
  "circle.moved": "Where it meets changed",
  "circle.deleted": "Deleted (it had never met)",
  "circle.invite_chairs": "Chairs kept for invites changed",
  "member.added": "Added to the team",
  "member.removed": "Taken off the team",
  "member.role_changed": "Role changed",
  "member.apprentice_added": "Made an apprentice",
  "member.email_changed": "Sign-in email changed",
  "circle.released": "Released early from being walked with",
  "circle.released_after_gatherings": "Released after its first gatherings",
  "circle.walk_with_extended": "Walked with for longer",
  "member.invitation_resent": "Invitation sent again",
  "host.invited": "Invited to host",
  "interest.passed": "People waiting passed to a Pair",
  "gathering.added": "Date added",
  "gathering.changed": "Date changed",
  "gathering.skipped": "Date skipped",
  "gathering.photos": "Photos link changed",
  "person.merged": "Two records of one person joined",
  "guests.change_of_place_queued": "Change of place sent to guests",
  "gathering.skipped_ahead": "Date skipped ahead",
  "gathering.unskipped": "Skipped date brought back",
  "guest.approved": "Newcomer approved",
  "guest.declined": "Newcomer declined",
  "guest.removed": "Guest removed",
  "guest.walked_in": "Walk-in added",
  "guest.came": "Marked as came",
  "guest.did_not_come": "Marked as didn't come",
  "guest.session_added": "Missed session added",
  "guests.messaged": "Guests messaged",
  "location.added": "Location added",
  "location.changed": "Location changed",
  "location.removed": "Location removed",
  "locations.forgotten": "Locations deleted (resting)",
};
export const actionLabel = (action: string) => ACTIONS[action] ?? action;

export const CHANGES_PAGE = 50;

type Change = {
  id: number;
  actor: string;
  action: string;
  circleSlug: string | null;
  circleName: string | null;
  subject: string | null;
  detail: string | null;
  createdAt: string;
};

type ChangeFilter = {
  /** A Circle's slug, or "" for all. */
  circle: string;
  /** Part of who made the change, or "". */
  actor: string;
  /** Show changes older than this id (the next page). */
  before: number | null;
};

/** The change log, newest first, a page at a time. */
export async function changeLog(
  db: D1Database,
  filter: ChangeFilter,
): Promise<Change[]> {
  const where: string[] = [];
  const binds: (string | number)[] = [];
  if (filter.circle) {
    where.push("c.slug = ?");
    binds.push(filter.circle);
  }
  if (filter.actor.trim()) {
    where.push("instr(a.actor_email, ?) > 0");
    binds.push(filter.actor.trim().toLowerCase());
  }
  if (filter.before) {
    where.push("a.id < ?");
    binds.push(filter.before);
  }
  const { results } = await db
    .prepare(
      `SELECT a.id, a.actor_email AS actor, a.action, c.slug AS circleSlug,
              c.name AS circleName, a.subject, a.detail, a.created_at AS createdAt
         FROM audit_log a LEFT JOIN circles c ON c.id = a.circle_id
        ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
        ORDER BY a.id DESC LIMIT ${CHANGES_PAGE}`,
    )
    .bind(...binds)
    .all<Change>();
  return results;
}

/** A change's details in a line, e.g. "role: apprentice · cancelled: 2". */
export function describeDetail(detail: string | null): string {
  if (!detail) return "";
  try {
    const parsed = JSON.parse(detail) as unknown;
    if (!parsed || typeof parsed !== "object") return String(parsed);
    return Object.entries(parsed as Record<string, unknown>)
      .filter(([, v]) => v !== null && v !== undefined && v !== "")
      .map(
        ([k, v]) =>
          `${k}: ${Array.isArray(v) ? v.join(", ") : typeof v === "object" ? JSON.stringify(v) : String(v)}`,
      )
      .join(" · ");
  } catch {
    return detail;
  }
}

/**
 * Deletes a Circle that never got going, e.g. a commission made by mistake,
 * or a Pair who never started: it has never met and sent out no Circles.
 * One that has met stays, since its guests' history (who came, regulars)
 * belongs to the city, and its children need their place in the family
 * tree: pause it, or let it rest, instead. Anyone booked on one of its dates
 * must be told first (pause it, skipping its upcoming dates). Its dates,
 * locations (with their addresses) and team go with it; people who were
 * passed to it are waiting again. HQ types its name to confirm.
 */
export async function deleteCircle(
  db: D1Database,
  circle: Circle,
  confirmName: string,
  actor: string,
): Promise<{ ok: true } | Problem> {
  if (confirmName.trim().toLowerCase() !== circle.name.trim().toLowerCase())
    return problem(`To delete it, type its name, ${circle.name}.`);
  const row = await db
    .prepare(
      `SELECT
         (SELECT COUNT(*) FROM gatherings WHERE circle_id = ?1 AND status = 'completed') AS held,
         (SELECT COUNT(*) FROM circles WHERE parent_circle_id = ?1) AS children,
         (SELECT COUNT(*) FROM rsvps r JOIN gatherings g ON g.id = r.gathering_id
           WHERE g.circle_id = ?1 AND g.status IN ('open', 'closed')
             AND r.status IN ('confirmed', 'waitlist', 'pending')) AS booked`,
    )
    .bind(circle.id)
    .first<{ held: number; children: number; booked: number }>();
  if (row?.held)
    return problem(
      `${circle.name} has met, so it stays: its guests' history belongs to the city. Pause it instead.`,
    );
  if (row?.children)
    return problem(
      `${circle.name}'s Pair have sent out other Circles, so it stays in the family tree. Pause it instead.`,
    );
  if (row?.booked)
    return problem(
      `${row.booked} ${row.booked === 1 ? "person is" : "people are"} booked on its dates. Pause it first, ticking "skip its upcoming dates", so they're told.`,
    );
  const ofCircle = "SELECT id FROM gatherings WHERE circle_id = ?1";
  await db.batch(
    [
      `UPDATE email_log SET rsvp_id = NULL
        WHERE rsvp_id IN (SELECT id FROM rsvps WHERE gathering_id IN (${ofCircle}))`,
      `DELETE FROM rsvps WHERE gathering_id IN (${ofCircle})`,
      "DELETE FROM gatherings WHERE circle_id = ?1",
      "DELETE FROM locations WHERE circle_id = ?1",
      "DELETE FROM circle_members WHERE circle_id = ?1",
      "UPDATE interest SET passed_to_circle_id = NULL, passed_at = NULL WHERE passed_to_circle_id = ?1",
      "DELETE FROM circles WHERE id = ?1",
    ].map((sql) => db.prepare(sql).bind(circle.id)),
  );
  await audit(db, actor, "circle.deleted", circle.id, circle.slug, {
    name: circle.name,
    pairNames: circle.pairNames,
  });
  return { ok: true };
}
