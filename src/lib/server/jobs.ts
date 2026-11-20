// The hourly gathering jobs, run by the Worker's cron (src/worker.ts).
//
// Every job is safe to run more than once and to miss a run: each one looks for
// work that is due and not yet done, so an hour that fails is caught up by the
// next. Each run is recorded in job_runs, shown on /admin. Planned (see
// docs/ROADMAP.md, Phase 6):
// - send the address to every confirmed guest within 48 hours who hasn't had it
// - close RSVPs when a gathering starts; mark it completed the next day and
//   remove the host's address
// - email HQ when a job fails

import { dbTime } from "../time";

type Job = { name: string; run: (env: Env, now: Date) => Promise<void> };

const JOBS: Job[] = [];

/** Notes a job's success or failure in job_runs. */
async function record(db: D1Database, job: string, now: Date, error?: unknown) {
  const at = dbTime(now);
  const statement = error
    ? db
        .prepare(
          `INSERT INTO job_runs (job, last_error, last_error_at) VALUES (?1, ?2, ?3)
           ON CONFLICT (job) DO UPDATE SET last_error = ?2, last_error_at = ?3`,
        )
        .bind(job, String(error), at)
    : db
        .prepare(
          `INSERT INTO job_runs (job, last_success_at) VALUES (?1, ?2)
           ON CONFLICT (job) DO UPDATE SET last_success_at = ?2`,
        )
        .bind(job, at);
  await statement.run();
}

export async function runHourlyJobs(env: Env, now: Date): Promise<void> {
  // One job failing doesn't stop the others.
  for (const job of JOBS) {
    try {
      await job.run(env, now);
      await record(env.DB, job.name, now);
    } catch (err) {
      console.error(`Hourly job "${job.name}" failed`, err);
      await record(env.DB, job.name, now, err).catch(console.error);
    }
  }
  await record(env.DB, "hourly", now).catch((err: unknown) =>
    console.error("Hourly jobs: database unreachable", err),
  );
}
