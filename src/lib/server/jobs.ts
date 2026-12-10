// The scheduled jobs, run by the Worker's crons (src/worker.ts).
//
// Hourly, in order: open dates from each Circle's rhythm, close gatherings that
// have started, send the 48-hour address emails and the Pairs' "who's coming"
// emails, complete finished gatherings, release new Circles and email those
// walking with them, clear expired sign-ins. Each step only does what's due and not yet done, so an
// hour that fails is caught up by the next, and one step failing doesn't stop
// the others.
//
// Failures are never silent (docs/ROADMAP.md, "Keeping it low-maintenance"):
// each run is recorded in job_runs (shown on /admin), a failing step emails HQ
// (at most every 6 hours for the same problem), and the daily run emails HQ if
// the hourly job hasn't succeeded for 3 hours.

import { dbTime } from "../time";
import { parseEmailList } from "./auth";
import { sendAddressEmails } from "./address-emails";
import { sendEmail, type Email, type EmailSettings } from "./email";
import {
  clearExpiredSignIns,
  closeStarted,
  completeFinished,
  openRhythmDates,
} from "./gathering-jobs";
import { linkSecret } from "./links";
import { sendPairDigests } from "./pair-digest";
import { forgetOldContent, logEmail } from "./email-log";
import { textToHtml } from "./email-layout";
import { EMAIL_WORDING } from "../email-wording";
import { seatFromOpenedChairs, type Deps } from "./places";
import { sendWalkWithEmails } from "./walk-with-jobs";
import { sendGuestThanks } from "./thanks-emails";
import { sendStillComing } from "./still-coming";
import {
  sendHostBriefs,
  sendHostDateEmails,
  sendHostThanks,
} from "./host-emails";

const ALERT_EVERY_HOURS = 6;
/** How long without a successful hourly run before HQ is told (and /admin says "late"). */
export const HOURLY_STALE_AFTER_HOURS = 3;

type Job = { name: string; run: () => Promise<unknown> };

export function emailSettings(env: Env): EmailSettings {
  return {
    apiKey: env.RESEND_API_KEY,
    from: env.EMAIL_FROM,
    dev: import.meta.env.DEV,
  };
}

/** Emails everyone in HQ_EMAILS, and logs it. */
async function emailHq(env: Env, subject: string, text: string) {
  const settings = emailSettings(env);
  for (const to of parseEmailList(env.HQ_EMAILS)) {
    const email = {
      to,
      subject: `[Where Grace Abounds] ${subject}`,
      text,
      html: textToHtml(subject, text),
    };
    const providerId = await sendEmail(email, settings);
    await logEmail(
      env.DB,
      { kind: "hq_alert", email, providerId },
      new Date(),
    ).catch(console.error);
  }
}

/** Notes a job's success or failure; true if HQ should be emailed about it. */
async function record(db: D1Database, job: string, now: Date, error?: string) {
  const at = dbTime(now);
  if (!error) {
    await db
      .prepare(
        `INSERT INTO job_runs (job, last_success_at) VALUES (?1, ?2)
         ON CONFLICT (job) DO UPDATE SET last_success_at = ?2`,
      )
      .bind(job, at)
      .run();
    return false;
  }
  const previous = await db
    .prepare("SELECT last_error, last_error_at FROM job_runs WHERE job = ?")
    .bind(job)
    .first<{ last_error: string | null; last_error_at: string | null }>();
  await db
    .prepare(
      `INSERT INTO job_runs (job, last_error, last_error_at) VALUES (?1, ?2, ?3)
       ON CONFLICT (job) DO UPDATE SET last_error = ?2, last_error_at = ?3`,
    )
    .bind(job, error, at)
    .run();
  const recentSame =
    previous?.last_error === error &&
    previous.last_error_at !== null &&
    now.getTime() - new Date(previous.last_error_at).getTime() <
      ALERT_EVERY_HOURS * 3_600_000;
  return !recentSame;
}

/**
 * HQ's email wording from Sanity. If it can't be read, the standard wording,
 * so an address email is never held up by it.
 */
const loadWording = () =>
  import("../email-content")
    .then((m) => m.loadEmailWording())
    .catch((err: unknown) => {
      console.error("Couldn't load the email wording", err);
      return EMAIL_WORDING;
    });

/**
 * What hourly steps that seat people and email them need (as a page has),
 * with a way to wait for their emails before the step counts as done.
 */
function jobDeps(env: Env, now: Date) {
  const settings = emailSettings(env);
  const pending: Promise<unknown>[] = [];
  const deps: Deps = {
    db: env.DB,
    now,
    linkSecret: linkSecret(env.LINK_SECRET, settings.dev),
    siteUrl: env.SITE_URL.replace(/\/$/, ""),
    concernEmail: parseEmailList(env.HQ_EMAILS)[0] ?? "",
    send: (email, key) => sendEmail(email, settings, key),
    later: (work) => {
      pending.push(work);
    },
    loadWording,
  };
  const settle = async () => {
    while (pending.length) await pending.shift();
  };
  return { deps, settle };
}

/** Resend allows a few emails a second. */
const pause = () => new Promise<void>((resolve) => setTimeout(resolve, 600));

export async function runHourlyJobs(env: Env, now: Date): Promise<void> {
  const db = env.DB;
  const settings = emailSettings(env);
  const jobs: Job[] = [
    { name: "open-rhythm-dates", run: () => openRhythmDates(db, now) },
    { name: "close-started", run: () => closeStarted(db, now) },
    {
      // Two days before, chairs kept for invites open to the website: anyone
      // waiting gets one (before the address emails, so they get it too).
      name: "seat-from-opened-chairs",
      run: async () => {
        const { deps, settle } = jobDeps(env, now);
        const seated = await seatFromOpenedChairs(deps);
        await settle();
        return seated;
      },
    },
    {
      name: "address-emails",
      run: () =>
        sendAddressEmails({
          db,
          now,
          linkSecret: linkSecret(env.LINK_SECRET, settings.dev),
          siteUrl: env.SITE_URL.replace(/\/$/, ""),
          concernEmail: parseEmailList(env.HQ_EMAILS)[0] ?? "",
          send: (email: Email, key: string) => sendEmail(email, settings, key),
          // Resend allows a few emails a second.
          pause: () => new Promise((resolve) => setTimeout(resolve, 600)),
          loadWording,
        }),
    },
    {
      // Hosts: a date set at their home, two days before, the morning after.
      name: "host-emails",
      run: async () => {
        const { deps, settle } = jobDeps(env, now);
        const sent =
          (await sendHostDateEmails(deps)) +
          (await sendHostBriefs(deps)) +
          (await sendHostThanks(deps));
        await settle();
        return sent;
      },
    },
    {
      name: "still-coming-emails",
      run: async () => {
        const { deps, settle } = jobDeps(env, now);
        const sent = await sendStillComing(deps, pause);
        await settle();
        return sent;
      },
    },
    {
      name: "pair-digests",
      run: () =>
        sendPairDigests({
          db,
          now,
          siteUrl: env.SITE_URL.replace(/\/$/, ""),
          send: (email: Email, key: string) => sendEmail(email, settings, key),
        }),
    },
    { name: "complete-finished", run: () => completeFinished(db, now) },
    {
      // After completing gatherings: thank those who came (thanks-emails.ts).
      name: "guest-thanks",
      run: async () => {
        const { deps, settle } = jobDeps(env, now);
        const sent = await sendGuestThanks(deps, pause);
        await settle();
        return sent;
      },
    },
    {
      // After completing gatherings: release new Circles that have held
      // enough, and email those walking with them (walk-with-jobs.ts).
      name: "walk-with",
      run: async () => {
        const { deps, settle } = jobDeps(env, now);
        const sent = await sendWalkWithEmails(deps);
        await settle();
        return sent;
      },
    },
    { name: "clear-expired-sign-ins", run: () => clearExpiredSignIns(db, now) },
    // Emails' content is kept 30 days (address emails 6 months).
    { name: "forget-old-email-content", run: () => forgetOldContent(db, now) },
  ];

  for (const job of jobs) {
    try {
      await job.run();
      await record(db, job.name, now);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error(`Hourly job "${job.name}" failed: ${message}`);
      try {
        if (await record(db, job.name, now, message)) {
          await emailHq(
            env,
            `The "${job.name}" job failed`,
            `The hourly job "${job.name}" failed at ${dbTime(now)}:\n\n${message}\n\nIt will try again next hour. The README's runbook says what to check.`,
          );
        }
      } catch (alertErr) {
        console.error("Couldn't record or report the failure", alertErr);
      }
    }
  }
  await record(db, "hourly", now).catch((err: unknown) =>
    console.error("Hourly jobs: database unreachable", err),
  );
}

/**
 * Run daily at 05:00: rebuilds the site through Cloudflare's deploy hook, so
 * the homepage's "next gathering" date moves on the morning after each one.
 * The hook's URL must be the DEPLOY_HOOK_URL *secret*: a plain-text variable
 * added in the dashboard is removed by every deploy (which is how the
 * rebuild silently stopped in November 2026). If it's missing or refused, HQ
 * is emailed, and /admin shows when the last rebuild worked.
 */
export async function runDailyRebuild(env: Env, now: Date): Promise<void> {
  let problem: string | null = null;
  if (!env.DEPLOY_HOOK_URL) {
    problem =
      "The DEPLOY_HOOK_URL secret isn't set, so the site can't rebuild and the homepage's next gathering date won't move on.";
  } else {
    try {
      const res = await fetch(env.DEPLOY_HOOK_URL, { method: "POST" });
      if (!res.ok)
        problem = `Cloudflare's deploy hook refused the rebuild (status ${res.status}).`;
      else console.log(`Daily rebuild requested: ${res.status}`);
    } catch (err) {
      problem = `The deploy hook couldn't be reached: ${String(err)}`;
    }
  }
  try {
    if (!problem) {
      await record(env.DB, "daily-rebuild", now);
      return;
    }
    console.error(`Daily rebuild failed: ${problem}`);
    if (await record(env.DB, "daily-rebuild", now, problem)) {
      await emailHq(
        env,
        "The daily rebuild failed",
        `${problem}\n\nTo fix it: Cloudflare → Workers & Pages → the Worker → Settings → Builds → Deploy hooks: copy the hook's URL (or create one for the main branch), then add it as a secret named DEPLOY_HOOK_URL (Settings → Variables and Secrets → Add → type Secret), or run: npm exec --yes -- wrangler secret put DEPLOY_HOOK_URL --config wrangler.jsonc --env=""`,
      );
    }
  } catch (err) {
    console.error("Couldn't record or report the daily rebuild", err);
  }
}

/**
 * Run daily: emails HQ if the hourly job hasn't succeeded recently, which
 * catches it stopping altogether (when it can't report itself).
 */
export async function checkHourlyJobs(env: Env, now: Date): Promise<void> {
  let last: string | null = null;
  try {
    const row = await env.DB.prepare(
      "SELECT last_success_at FROM job_runs WHERE job = 'hourly'",
    ).first<{ last_success_at: string | null }>();
    last = row?.last_success_at ?? null;
  } catch (err) {
    last = null;
    console.error("Daily check: database unreachable", err);
  }
  const stale =
    !last ||
    now.getTime() - new Date(last).getTime() >
      HOURLY_STALE_AFTER_HOURS * 3_600_000;
  if (!stale) return;
  const message = last
    ? `The hourly job last succeeded at ${last}, more than ${HOURLY_STALE_AFTER_HOURS} hours ago.`
    : "The hourly job has no successful run on record, or the database couldn't be read.";
  console.error(`Daily check: ${message}`);
  await emailHq(
    env,
    "The hourly job has stopped",
    `${message}\n\nAddress emails may not be going out. The README's runbook says what to check.`,
  );
}
