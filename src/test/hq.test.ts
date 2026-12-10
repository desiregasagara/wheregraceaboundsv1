// HQ's tools (src/lib/server/hq.ts): starting and pausing Circles, editing
// who leads them, signing someone out everywhere, passing people waiting in a
// city to a Pair, the jobs' status and the change log.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { sendAddressEmails } from "../lib/server/address-emails";
import { createSession, sessionEmail } from "../lib/server/auth";
import type { Email } from "../lib/server/email";
import { sendHostBriefs, sendHostDateEmails } from "../lib/server/host-emails";
import {
  actionLabel,
  changeLog,
  describeDetail,
  jobStatus,
  passInterest,
  pauseCircle,
  signedInCounts,
  signOutEverywhere,
  deleteCircle,
  startCircle,
  unpauseCircle,
} from "../lib/server/hq";
import type { Deps } from "../lib/server/places";
import { addMember, changeRole, removeMember } from "../lib/server/team";
import { requestPlace } from "../lib/server/places";
import { sendStillComing } from "../lib/server/still-coming";
import { circleBySlug } from "../lib/server/workspace";
import { testDatabase } from "./helpers/d1";

let db: D1Database;
let dispose: () => Promise<void>;
const NOW = new Date("2026-12-09T20:00:00Z");
const HQ = "hello@example.com";
const RHYTHM = {
  week: "second",
  weekday: "Friday",
  time: "19:00",
  pausedMonths: ["January", "April", "September"],
};

beforeAll(async () => {
  ({ db, dispose } = await testDatabase());
}, 60_000);
afterAll(() => dispose?.());

// Romsey (HQ's, signed in) has a date on the 11th, inside the address
// window, with Ada seated; Mill Road was commissioned by Romsey.
beforeEach(async () => {
  await db.batch(
    [
      "DELETE FROM audit_log",
      "DELETE FROM email_log",
      "DELETE FROM sessions",
      "DELETE FROM login_tokens",
      "DELETE FROM job_runs",
      "DELETE FROM interest",
      "DELETE FROM rsvps",
      "DELETE FROM gatherings",
      "DELETE FROM locations",
      "DELETE FROM circle_members",
      "DELETE FROM people",
      "DELETE FROM circles",
      `INSERT INTO circles (id, slug, name, city, city_key, pair_names, status, created_by,
                            rhythm_week, rhythm_weekday, rhythm_time, capacity)
       VALUES ('romsey', 'romsey', 'Romsey', 'Cambridge', 'cambridge', 'Sam & Hannah', 'active', 'hq',
               'first', 'Thursday', '19:30', 10)`,
      `INSERT INTO circles (id, slug, name, city, city_key, pair_names, status, created_by, parent_circle_id)
       VALUES ('mill', 'mill-road', 'Mill Road', 'Cambridge', 'cambridge', 'Ade & Jo', 'active', 'sam@example.com', 'romsey')`,
      `INSERT INTO circle_members (circle_id, email, name, role, accepted_at) VALUES
         ('romsey', 'sam@example.com', 'Sam', 'pair', '2026-11-01T00:00:00Z'),
         ('romsey', 'hannah@example.com', 'Hannah', 'pair', NULL),
         ('mill', 'ade@example.com', 'Ade', 'pair', '2026-11-01T00:00:00Z')`,
      `INSERT INTO locations (id, circle_id, label, address, is_default, host_name, host_email) VALUES
         (1, 'romsey', 'Usual', '1 Example Street', 1, 'Bea', 'bea@example.com')`,
      `INSERT INTO gatherings (id, circle_id, starts_at, capacity, created_by) VALUES
         ('romsey-2026-12-11', 'romsey', '2026-12-11T19:00:00Z', 10, 'hq'),
         ('romsey-2027-01-07', 'romsey', '2027-01-07T19:30:00Z', 10, 'hq')`,
      `INSERT INTO people (id, name, email) VALUES
         (1, 'Ada Lovelace', 'ada@example.com'), (2, 'Ben', 'ben@example.com'),
         (3, 'Cy', NULL), (4, 'Dee', 'dee@example.com')`,
      `INSERT INTO rsvps (gathering_id, person_id, source, status, created_at) VALUES
         ('romsey-2026-12-11', 1, 'public', 'confirmed', '2026-11-01T00:00:00Z'),
         ('romsey-2027-01-07', 2, 'public', 'confirmed', '2026-11-01T00:00:00Z')`,
      `INSERT INTO interest (person_id, city, city_key, country) VALUES
         (2, 'Ely', 'ely', 'GB'), (3, 'Ely', 'ely', 'GB'), (4, 'Ely', 'ely', 'GB')`,
    ].map((sql) => db.prepare(sql)),
  );
});

function deps(now = NOW) {
  const sent: Email[] = [];
  const pending: Promise<unknown>[] = [];
  const d: Deps = {
    db,
    now,
    linkSecret: "s",
    siteUrl: "https://www.example.com",
    concernEmail: HQ,
    send: async (email) => {
      sent.push(email);
      return "re_1";
    },
    later: (work) => {
      pending.push(work);
    },
  };
  return {
    d,
    sent,
    settle: async () => {
      while (pending.length) await pending.shift();
    },
  };
}
const circle = async (slug: string) => (await circleBySlug(db, slug))!;
const lastAudit = () =>
  db
    .prepare(
      "SELECT actor_email AS actor, action, circle_id AS circleId, subject, detail FROM audit_log ORDER BY id DESC",
    )
    .first<Record<string, string | null>>();

const start = {
  name: "Ely Living Room",
  area: "",
  city: "Ely",
  country: "",
  timezone: "",
  pairNames: "Kim & Lee",
  email1: " Kim@Example.com ",
  email2: "lee@example.com",
  parentSlug: "",
};

describe("starting a Circle", () => {
  it("creates a first-generation Circle, pending, on the default rhythm, and welcomes its Pair", async () => {
    const { d, sent, settle } = deps();
    const result = await startCircle(d, start, RHYTHM, HQ);
    expect(result).toEqual({ ok: true, slug: "ely-living-room" });
    await settle();
    const row = await db
      .prepare(
        `SELECT c.status, c.city_key, c.country, c.timezone, c.parent_circle_id, c.rhythm_week,
                c.rhythm_weekday, c.rhythm_time, c.rhythm_paused_months, c.created_by, cg.generation
           FROM circles c JOIN circle_generations cg ON cg.circle_id = c.id
          WHERE c.slug = 'ely-living-room'`,
      )
      .first();
    expect(row).toEqual({
      status: "pending",
      city_key: "ely",
      country: "GB",
      timezone: "Europe/London",
      parent_circle_id: null,
      rhythm_week: "second",
      rhythm_weekday: "Friday",
      rhythm_time: "19:00",
      rhythm_paused_months: "January,April,September",
      created_by: HQ,
      generation: 1,
    });
    expect(sent.map((e) => e.to)).toEqual([
      "kim@example.com",
      "lee@example.com",
    ]);
    expect(sent[0]).toMatchObject({
      subject: "Ely Living Room is ready for you",
      replyTo: HQ,
    });
    expect(sent[0]!.text).toContain("We'd love you to lead a new Circle");
    expect(sent[0]!.text).toContain("Just reply to this email to reach us");
    expect(await lastAudit()).toMatchObject({
      actor: HQ,
      action: "circle.started",
      subject: "ely-living-room",
    });
  });

  it("goes live when its Pair first signs in", async () => {
    const { d } = deps();
    await startCircle(d, start, RHYTHM, HQ);
    await createSession(db, "kim@example.com");
    expect((await circle("ely-living-room")).status).toBe("active");
  });

  it("can be started from a Pair's Circle, copying its rhythm, a generation down", async () => {
    const { d } = deps();
    const result = await startCircle(
      d,
      { ...start, name: "Romsey Two", city: "Cambridge", parentSlug: "romsey" },
      RHYTHM,
      HQ,
    );
    expect(result).toEqual({ ok: true, slug: "romsey-two" });
    const row = await db
      .prepare(
        `SELECT c.parent_circle_id AS parent, c.rhythm_week AS week, c.rhythm_time AS time,
                c.capacity, cg.generation
           FROM circles c JOIN circle_generations cg ON cg.circle_id = c.id
          WHERE c.slug = 'romsey-two'`,
      )
      .first();
    expect(row).toEqual({
      parent: "romsey",
      week: "first",
      time: "19:30",
      capacity: 10,
      generation: 2,
    });
  });

  it("gives each Circle its own share link", async () => {
    const { d } = deps();
    await startCircle(d, { ...start, name: "Romsey" }, RHYTHM, HQ);
    expect((await circle("romsey-2")).city).toBe("Ely");
  });

  it("refuses what it can't use", async () => {
    const { d, sent } = deps();
    const tries: [Partial<typeof start>, string][] = [
      [{ name: "" }, "Please name the new Circle."],
      [{ pairNames: "" }, "Please give the new Pair's names."],
      [{ email1: "nope", email2: "" }, "at least one email"],
      [{ email2: "kim@example.com" }, "two different emails"],
      [{ city: "" }, "Please give the city"],
      [{ city: "!!!" }, "Please give the city"],
      [{ country: "GBR" }, "Please choose the country."],
      [{ timezone: "Mars/Olympus" }, "Please choose the time zone."],
      [{ parentSlug: "nowhere" }, "isn't known"],
    ];
    for (const [change, message] of tries) {
      const result = await startCircle(d, { ...start, ...change }, RHYTHM, HQ);
      expect(result.ok).toBe(false);
      expect(!result.ok && result.problem).toContain(message);
    }
    expect(sent).toEqual([]);
    const n = await db
      .prepare("SELECT COUNT(*) AS n FROM circles")
      .first<{ n: number }>();
    expect(n?.n).toBe(2);
  });

  it("starts without a rhythm if the default doesn't fit", async () => {
    const { d } = deps();
    await startCircle(d, start, { ...RHYTHM, time: "7pm" }, HQ);
    const c = await circle("ely-living-room");
    expect([c.rhythmWeek, c.rhythmTime, c.pausedMonths]).toEqual([
      null,
      null,
      [],
    ]);
  });
});

describe("pausing a Circle", () => {
  it("holds its address, host and Still coming? emails, takes no guests, and lets it meet again", async () => {
    const { d, sent, settle } = deps();
    const result = await pauseCircle(
      d,
      await circle("romsey"),
      { cancelUpcoming: false },
      HQ,
    );
    expect(result).toEqual({ ok: true, cancelled: 0 });
    expect((await circle("romsey")).status).toBe("paused");

    // Nothing goes out about its evenings while it's paused.
    expect(await sendAddressEmails(d)).toBe(0);
    expect(await sendHostDateEmails(d)).toBe(0);
    expect(await sendHostBriefs(d)).toBe(0);
    const weekBefore = deps(new Date("2026-12-31T20:00:00Z"));
    expect(await sendStillComing(weekBefore.d)).toBe(0);
    // And nobody new is seated there.
    const share = await requestPlace(d, {
      name: "Eve",
      email: "eve@example.com",
      via: { kind: "circle", slug: "romsey" },
    });
    expect(share.outcome).not.toBe("seated");
    await settle();
    expect(sent.filter((e) => e.to === "ada@example.com")).toEqual([]);

    // Unpaused: the held address email goes out on the next run.
    expect(await unpauseCircle(db, await circle("romsey"), HQ)).toEqual({
      ok: true,
      status: "active",
    });
    expect(await sendAddressEmails(d)).toBe(1);
    expect(sent.at(-1)!.to).toBe("ada@example.com");
    expect(sent.at(-1)!.text).toContain("1 Example Street");
    expect(await lastAudit()).toMatchObject({ action: "circle.unpaused" });
  });

  it("can cancel its upcoming dates, telling their guests", async () => {
    const { d, sent, settle } = deps();
    const result = await pauseCircle(
      d,
      await circle("romsey"),
      { cancelUpcoming: true },
      HQ,
    );
    expect(result).toEqual({ ok: true, cancelled: 2 });
    await settle();
    expect(sent.map((e) => e.to).sort()).toEqual([
      "ada@example.com",
      "ben@example.com",
    ]);
    const { results } = await db
      .prepare(
        "SELECT status FROM gatherings WHERE circle_id = 'romsey' ORDER BY starts_at",
      )
      .all<{ status: string }>();
    expect(results.map((r) => r.status)).toEqual(["cancelled", "cancelled"]);
    expect(await lastAudit()).toMatchObject({
      action: "circle.paused",
      detail: JSON.stringify({ was: "active", cancelled: 2 }),
    });
  });

  it("goes back to pending if its Pair never signed in", async () => {
    await db
      .prepare(
        "UPDATE circle_members SET accepted_at = NULL WHERE circle_id = 'mill'",
      )
      .run();
    const { d } = deps();
    await pauseCircle(
      d,
      await circle("mill-road"),
      { cancelUpcoming: false },
      HQ,
    );
    expect(await unpauseCircle(db, await circle("mill-road"), HQ)).toEqual({
      ok: true,
      status: "pending",
    });
  });

  it("isn't paused twice, or unpaused when it isn't paused", async () => {
    const { d } = deps();
    expect(await unpauseCircle(db, await circle("romsey"), HQ)).toMatchObject({
      ok: false,
    });
    await pauseCircle(d, await circle("romsey"), { cancelUpcoming: false }, HQ);
    expect(
      await pauseCircle(
        d,
        await circle("romsey"),
        { cancelUpcoming: false },
        HQ,
      ),
    ).toMatchObject({ ok: false, problem: "It's paused already." });
  });
});

describe("editing who leads a Circle", () => {
  const team = async (id = "romsey") =>
    (
      await db
        .prepare(
          "SELECT email, role, person_id AS personId FROM circle_members WHERE circle_id = ? ORDER BY email",
        )
        .bind(id)
        .all()
    ).results;

  it("adds someone, linked to their attendance, and emails them", async () => {
    const { d, sent, settle } = deps();
    expect(
      await addMember(
        d,
        await circle("romsey"),
        { email: " ADA@example.com", name: "Ada Lovelace", role: "apprentice" },
        HQ,
      ),
    ).toEqual({ ok: true });
    await settle();
    expect(await team()).toContainEqual({
      email: "ada@example.com",
      role: "apprentice",
      personId: 1,
    });
    expect(sent[0]).toMatchObject({
      to: "ada@example.com",
      subject: "Welcome to the team at Romsey",
      replyTo: HQ,
    });
    expect(sent[0]!.text).toContain("You're now an apprentice at Romsey");
    expect(sent[0]!.text).toContain("Hi Ada,");
    // Not twice; not without a real email or role.
    expect(
      await addMember(
        d,
        await circle("romsey"),
        { email: "ada@example.com", name: "", role: "pair" },
        HQ,
      ),
    ).toMatchObject({ ok: false });
    expect(
      await addMember(
        d,
        await circle("romsey"),
        { email: "x", name: "", role: "pair" },
        HQ,
      ),
    ).toMatchObject({ ok: false });
    expect(
      await addMember(
        d,
        await circle("romsey"),
        { email: "z@example.com", name: "", role: "boss" },
        HQ,
      ),
    ).toMatchObject({ ok: false });
  });

  it("changes roles and removes people, but never the last of the Pair", async () => {
    const romsey = await circle("romsey");
    expect(
      await changeRole(
        db,
        romsey,
        { email: "hannah@example.com", role: "apprentice" },
        HQ,
      ),
    ).toEqual({ ok: true });
    expect(await lastAudit()).toMatchObject({
      action: "member.role_changed",
      subject: "hannah@example.com",
    });
    // Sam is now the only one of the Pair.
    expect(
      await changeRole(
        db,
        romsey,
        { email: "sam@example.com", role: "apprentice" },
        HQ,
      ),
    ).toMatchObject({ ok: false });
    expect(await removeMember(db, romsey, "sam@example.com", HQ)).toMatchObject(
      {
        ok: false,
      },
    );
    expect(await removeMember(db, romsey, "hannah@example.com", HQ)).toEqual({
      ok: true,
    });
    expect(
      await removeMember(db, romsey, "hannah@example.com", HQ),
    ).toMatchObject({
      ok: false,
    });
    expect(await team()).toEqual([
      { email: "sam@example.com", role: "pair", personId: null },
    ]);
  });
});

describe("signing someone out everywhere", () => {
  it("ends every session and unused sign-in link for that email only", async () => {
    const a = await createSession(db, "sam@example.com");
    const b = await createSession(db, "sam@example.com");
    const other = await createSession(db, "ade@example.com");
    await db
      .prepare(
        "INSERT INTO login_tokens (token_hash, email, expires_at) VALUES ('h', 'sam@example.com', '2099-01-01T00:00:00Z')",
      )
      .run();
    expect(
      (
        await signedInCounts(db, ["sam@example.com", "ade@example.com"], NOW)
      ).get("sam@example.com"),
    ).toBe(2);

    expect(await signOutEverywhere(db, " Sam@example.com", HQ, NOW)).toEqual({
      ok: true,
      sessions: 2,
    });
    expect(await sessionEmail(db, a)).toBeNull();
    expect(await sessionEmail(db, b)).toBeNull();
    expect(await sessionEmail(db, other)).toBe("ade@example.com");
    const token = await db
      .prepare("SELECT used_at FROM login_tokens WHERE token_hash = 'h'")
      .first<{ used_at: string | null }>();
    expect(token?.used_at).not.toBeNull();
    expect(await lastAudit()).toMatchObject({
      action: "signed_out_everywhere",
      circleId: null,
      subject: "sam@example.com",
    });
    expect(await signOutEverywhere(db, "nope", HQ, NOW)).toMatchObject({
      ok: false,
    });
  });
});

describe("passing people waiting in a city to a Pair", () => {
  it("emails the Pair those with an email, once each", async () => {
    const { d, sent, settle } = deps();
    const result = await passInterest(
      d,
      { country: "GB", cityKey: "ely", circleSlug: "romsey" },
      HQ,
    );
    expect(result).toEqual({ ok: true, passed: 2, circleName: "Romsey" });
    await settle();
    // Both of Romsey's Pair; Cy has no email, so isn't passed.
    expect(sent.map((e) => e.to).sort()).toEqual([
      "hannah@example.com",
      "sam@example.com",
    ]);
    expect(sent[0]).toMatchObject({
      subject: "2 people waiting in Ely",
      replyTo: HQ,
    });
    expect(sent[0]!.text).toContain("Ben: ben@example.com");
    expect(sent[0]!.text).toContain("Dee: dee@example.com");
    expect(sent[0]!.text).toContain("https://www.example.com/c/romsey");
    expect(sent[0]!.text).not.toContain("Cy");
    const { results } = await db
      .prepare(
        "SELECT person_id AS id, passed_to_circle_id AS circle FROM interest ORDER BY person_id",
      )
      .all();
    expect(results).toEqual([
      { id: 2, circle: "romsey" },
      { id: 3, circle: null },
      { id: 4, circle: "romsey" },
    ]);
    // A second press passes nobody again.
    expect(
      await passInterest(
        d,
        { country: "GB", cityKey: "ely", circleSlug: "mill-road" },
        HQ,
      ),
    ).toMatchObject({ ok: false });
    expect(await lastAudit()).toMatchObject({
      action: "interest.passed",
      subject: "GB/ely",
    });
  });

  it("only to an active Circle with a Pair", async () => {
    const { d, sent } = deps();
    await pauseCircle(d, await circle("romsey"), { cancelUpcoming: false }, HQ);
    for (const circleSlug of ["romsey", "nowhere"]) {
      expect(
        await passInterest(
          d,
          { country: "GB", cityKey: "ely", circleSlug },
          HQ,
        ),
      ).toMatchObject({ ok: false });
    }
    expect(sent).toEqual([]);
  });
});

describe("the jobs' status", () => {
  it("says which are working, failing, late or have never run", async () => {
    await db.batch(
      [
        "INSERT INTO job_runs (job, last_success_at) VALUES ('hourly', '2026-12-09T19:05:00Z')",
        `INSERT INTO job_runs (job, last_success_at, last_error, last_error_at)
           VALUES ('address-emails', '2026-12-09T18:05:00Z', 'No key', '2026-12-09T19:05:00Z')`,
        `INSERT INTO job_runs (job, last_success_at, last_error, last_error_at)
           VALUES ('pair-digests', '2026-12-09T19:05:00Z', 'Old', '2026-12-08T19:05:00Z')`,
        "INSERT INTO job_runs (job, last_success_at) VALUES ('close-started', '2026-12-09T10:00:00Z')",
        "INSERT INTO job_runs (job, last_success_at) VALUES ('daily-rebuild', '2026-12-09T05:00:00Z')",
        "INSERT INTO job_runs (job, last_success_at) VALUES ('something-new', '2026-12-09T19:05:00Z')",
      ].map((s) => db.prepare(s)),
    );
    const status = new Map((await jobStatus(db, NOW)).map((j) => [j.name, j]));
    expect(status.get("hourly")!.state).toBe("ok");
    expect(status.get("address-emails")).toMatchObject({
      state: "failing",
      lastError: "No key",
    });
    // An old error, since fixed.
    expect(status.get("pair-digests")).toMatchObject({
      state: "ok",
      lastError: null,
    });
    expect(status.get("close-started")!.state).toBe("late");
    expect(status.get("daily-rebuild")!.state).toBe("ok");
    expect(status.get("host-emails")!.state).toBe("never");
    expect(status.get("something-new")!.label).toBe("something-new");
  });
});

describe("the change log", () => {
  it("lists changes newest first, by Circle or by who made them, a page at a time", async () => {
    const { d } = deps();
    await pauseCircle(d, await circle("romsey"), { cancelUpcoming: false }, HQ);
    await signOutEverywhere(db, "ade@example.com", HQ, NOW);
    await changeRole(
      db,
      await circle("romsey"),
      { email: "hannah@example.com", role: "apprentice" },
      "sam@example.com",
    );

    const all = await changeLog(db, { circle: "", actor: "", before: null });
    expect(all.map((c) => c.action)).toEqual([
      "member.role_changed",
      "signed_out_everywhere",
      "circle.paused",
    ]);
    expect(all[2]).toMatchObject({
      circleName: "Romsey",
      circleSlug: "romsey",
    });
    expect(
      (await changeLog(db, { circle: "romsey", actor: "", before: null }))
        .length,
    ).toBe(2);
    expect(
      (await changeLog(db, { circle: "", actor: "SAM", before: null })).map(
        (c) => c.action,
      ),
    ).toEqual(["member.role_changed"]);
    expect(
      (await changeLog(db, { circle: "", actor: "", before: all[0]!.id }))
        .length,
    ).toBe(2);
  });

  it("describes changes in words", () => {
    expect(actionLabel("circle.paused")).toBe("Circle paused");
    expect(actionLabel("something.new")).toBe("something.new");
    expect(
      describeDetail(
        JSON.stringify({ role: "pair", emails: ["a", "b"], gone: null }),
      ),
    ).toBe("role: pair · emails: a, b");
    expect(describeDetail("not json")).toBe("not json");
    expect(describeDetail(null)).toBe("");
  });
});

describe("deleting a Circle", () => {
  it("deletes one that never got going, with its dates, places and team, after its name is typed", async () => {
    const { d } = deps();
    const started = await startCircle(d, start, RHYTHM, HQ);
    expect(started.ok).toBe(true);
    const slug = started.ok ? started.slug : "";
    const made = (await circleBySlug(db, slug))!;
    await db.batch([
      db
        .prepare(
          `INSERT INTO gatherings (id, circle_id, starts_at, capacity, status, created_by)
           VALUES ('del-1', ?, '2099-01-01T19:00:00Z', 10, 'open', 'hq')`,
        )
        .bind(made.id),
      db
        .prepare(
          "INSERT INTO locations (circle_id, label, address) VALUES (?, 'Home', '1 Lane')",
        )
        .bind(made.id),
    ]);
    expect(await deleteCircle(db, made, "wrong name", HQ)).toMatchObject({
      ok: false,
    });
    expect(await deleteCircle(db, made, made.name.toUpperCase(), HQ)).toEqual({
      ok: true,
    });
    expect(await circleBySlug(db, slug)).toBeNull();
    const left = await db
      .prepare(
        `SELECT (SELECT COUNT(*) FROM gatherings WHERE circle_id = ?1) +
                (SELECT COUNT(*) FROM locations WHERE circle_id = ?1) +
                (SELECT COUNT(*) FROM circle_members WHERE circle_id = ?1) AS n`,
      )
      .bind(made.id)
      .first<{ n: number }>();
    expect(left!.n).toBe(0);
    const logged = await db
      .prepare(
        "SELECT action FROM audit_log WHERE subject = ? ORDER BY id DESC",
      )
      .bind(slug)
      .first<{ action: string }>();
    expect(logged!.action).toBe("circle.deleted");
  });

  it("keeps one that has met, has sent out Circles, or has people booked", async () => {
    const romsey = (await circleBySlug(db, "romsey"))!;
    expect(await deleteCircle(db, romsey, "Romsey", HQ)).toMatchObject({
      ok: false,
    });
    expect(await circleBySlug(db, "romsey")).not.toBeNull();
  });
});
