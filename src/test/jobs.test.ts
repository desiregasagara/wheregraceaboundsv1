import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import {
  checkHourlyJobs,
  runDailyRebuild,
  runHourlyJobs,
} from "../lib/server/jobs";
import { testDatabase } from "./helpers/d1";

let db: D1Database;
let dispose: () => Promise<void>;
let env: Env;

beforeAll(async () => {
  ({ db, dispose } = await testDatabase());
  env = {
    DB: db,
    HQ_EMAILS: "hq@example.com",
    EMAIL_FROM: "WGA <hello@example.com>",
    SITE_URL: "https://www.example.com",
    SITE_ENV: "production",
    RESEND_API_KEY: "re_test",
    LINK_SECRET: "test-secret",
  } as unknown as Env;
  // A gathering 24 hours away whose Circle has no address: the address job fails.
  await db.batch(
    [
      `INSERT INTO circles (id, slug, name, city, city_key, pair_names, status, created_by)
       VALUES ('mill', 'mill-road', 'Mill Road', 'Cambridge', 'cambridge', 'Ade & Jo', 'active', 'hq')`,
      `INSERT INTO gatherings (id, circle_id, starts_at, created_by)
       VALUES ('mill-2026-12-11', 'mill', '2026-12-11T19:00:00Z', 'hq')`,
      "INSERT INTO people (id, name, email) VALUES (1, 'Guest', 'guest@example.com')",
      `INSERT INTO rsvps (gathering_id, person_id, source, status)
       VALUES ('mill-2026-12-11', 1, 'public', 'confirmed')`,
    ].map((sql) => db.prepare(sql)),
  );
}, 60_000);
afterAll(() => dispose?.());
afterEach(() => vi.unstubAllGlobals());

/** Stubs Resend and returns the subjects of emails sent to HQ. */
function stubResend() {
  const fetchMock = vi.fn(async () => Response.json({ id: "re_1" }));
  vi.stubGlobal("fetch", fetchMock);
  return () =>
    fetchMock.mock.calls
      .map((call) =>
        JSON.parse(String((call as unknown as [string, RequestInit])[1].body)),
      )
      .filter((body) => body.to[0] === "hq@example.com")
      .map((body) => body.subject as string);
}

const at = (iso: string) => new Date(iso);

describe("the hourly job", () => {
  it("records each step and emails HQ when one fails, but not every hour", async () => {
    let alerts = stubResend();
    await runHourlyJobs(env, at("2026-12-10T19:00:00Z"));
    expect(alerts()).toEqual([
      '[Where Grace Abounds] The "address-emails" job failed',
    ]);

    const runs = await db
      .prepare(
        "SELECT job, last_success_at, last_error_at FROM job_runs ORDER BY job",
      )
      .all();
    expect(runs.results).toContainEqual({
      job: "address-emails",
      last_success_at: null,
      last_error_at: "2026-12-10T19:00:00Z",
    });
    expect(runs.results).toContainEqual({
      job: "hourly",
      last_success_at: "2026-12-10T19:00:00Z",
      last_error_at: null,
    });
    expect(runs.results).toContainEqual(
      expect.objectContaining({
        job: "open-rhythm-dates",
        last_success_at: "2026-12-10T19:00:00Z",
      }),
    );

    // The same problem an hour later: no second email.
    alerts = stubResend();
    await runHourlyJobs(env, at("2026-12-10T20:00:00Z"));
    expect(alerts()).toEqual([]);

    // Still failing 6 hours on: a reminder.
    alerts = stubResend();
    await runHourlyJobs(env, at("2026-12-11T02:00:00Z"));
    expect(alerts()).toHaveLength(1);
  });
});

describe("the daily check", () => {
  it("emails HQ if the hourly job hasn't succeeded for 3 hours", async () => {
    let alerts = stubResend();
    await checkHourlyJobs(env, at("2026-12-11T04:00:00Z")); // last success 02:00
    expect(alerts()).toEqual([]);

    alerts = stubResend();
    await checkHourlyJobs(env, at("2026-12-11T05:30:00Z"));
    expect(alerts()).toEqual([
      "[Where Grace Abounds] The hourly job has stopped",
    ]);
  });
});

describe("the daily rebuild", () => {
  const hook =
    "https://api.cloudflare.com/client/v4/workers/builds/deploy_hooks/test";

  it("emails HQ when the deploy hook's URL is missing, instead of skipping quietly", async () => {
    const alerts = stubResend();
    await runDailyRebuild(
      { ...env, DEPLOY_HOOK_URL: undefined } as unknown as Env,
      at("2026-12-12T05:00:00Z"),
    );
    expect(alerts()).toEqual([
      "[Where Grace Abounds] The daily rebuild failed",
    ]);
    const run = await db
      .prepare("SELECT last_error FROM job_runs WHERE job = 'daily-rebuild'")
      .first<{ last_error: string }>();
    expect(run!.last_error).toMatch(/DEPLOY_HOOK_URL secret isn't set/);
  });

  it("emails HQ when Cloudflare refuses the rebuild", async () => {
    const calls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        calls.push(String(url));
        if (String(url) === hook) return new Response("nope", { status: 404 });
        return Response.json({ id: "re_1", body: init?.body });
      }),
    );
    await runDailyRebuild(
      { ...env, DEPLOY_HOOK_URL: hook } as Env,
      at("2026-12-13T05:00:00Z"),
    );
    expect(calls).toEqual([hook, "https://api.resend.com/emails"]);
  });

  it("records a rebuild that worked", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ success: true })),
    );
    await runDailyRebuild(
      { ...env, DEPLOY_HOOK_URL: hook } as Env,
      at("2026-12-14T05:00:00Z"),
    );
    expect(
      await db
        .prepare(
          "SELECT last_success_at FROM job_runs WHERE job = 'daily-rebuild'",
        )
        .first(),
    ).toEqual({ last_success_at: "2026-12-14T05:00:00Z" });
  });
});
