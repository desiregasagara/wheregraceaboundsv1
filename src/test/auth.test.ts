import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  LOGIN_LINKS_PER_WINDOW,
  createLoginToken,
  createSession,
  endAllSessions,
  endSession,
  looksLikeEmail,
  maySignIn,
  parseEmailList,
  redeemLoginToken,
  sessionEmail,
} from "../lib/server/auth";
import { fingerprint, randomToken } from "../lib/server/tokens";
import { dbTime } from "../lib/time";
import { testDatabase } from "./helpers/d1";

let db: D1Database;
let dispose: () => Promise<void>;

const NOW = new Date("2026-12-01T12:00:00Z");
const later = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);

beforeAll(async () => {
  ({ db, dispose } = await testDatabase());
  await db.batch([
    db.prepare(
      `INSERT INTO circles (id, slug, name, city, city_key, pair_names, created_by)
       VALUES ('c1', 'romsey', 'Romsey', 'Cambridge', 'cambridge', 'Sam & Hannah', 'hq@example.com')`,
    ),
    db.prepare(
      "INSERT INTO circle_members (circle_id, email) VALUES ('c1', 'sam@example.com')",
    ),
  ]);
}, 60_000);

afterAll(() => dispose?.());

describe("who may sign in", () => {
  it("allows Circle members and HQ, nobody else", async () => {
    const hq = ["hq@example.com"];
    expect(await maySignIn(db, "sam@example.com", hq)).toBe(true);
    expect(await maySignIn(db, "hq@example.com", hq)).toBe(true);
    expect(await maySignIn(db, "stranger@example.com", hq)).toBe(false);
  });

  it("checks email shape and parses the HQ list", () => {
    expect(looksLikeEmail("sam@example.com")).toBe(true);
    expect(looksLikeEmail("sam@example")).toBe(false);
    expect(looksLikeEmail("not an email")).toBe(false);
    expect(parseEmailList(" A@x.com, ,b@y.org ")).toEqual([
      "a@x.com",
      "b@y.org",
    ]);
  });
});

describe("sign-in links", () => {
  it("works once", async () => {
    const token = (await createLoginToken(db, "sam@example.com", NOW))!;
    expect(await redeemLoginToken(db, token, later(1))).toBe("sam@example.com");
    expect(await redeemLoginToken(db, token, later(2))).toBeNull();
  });

  it("can't be used twice even when pressed twice at once", async () => {
    const token = (await createLoginToken(db, "sam@example.com", later(20)))!;
    const results = await Promise.all([
      redeemLoginToken(db, token, later(21)),
      redeemLoginToken(db, token, later(21)),
    ]);
    expect(results.filter(Boolean)).toHaveLength(1);
  });

  it("expires after 15 minutes", async () => {
    const token = (await createLoginToken(db, "sam@example.com", later(40)))!;
    expect(await redeemLoginToken(db, token, later(56))).toBeNull();
  });

  it("rejects made-up links", async () => {
    expect(await redeemLoginToken(db, randomToken(), NOW)).toBeNull();
    expect(await redeemLoginToken(db, "", NOW)).toBeNull();
  });

  it("stores only a fingerprint of the secret", async () => {
    const token = (await createLoginToken(db, "sam@example.com", later(60)))!;
    const row = await db
      .prepare("SELECT token_hash FROM login_tokens WHERE token_hash = ?")
      .bind(await fingerprint(token))
      .first();
    expect(row).not.toBeNull();
    const plain = await db
      .prepare("SELECT 1 FROM login_tokens WHERE token_hash = ?")
      .bind(token)
      .first();
    expect(plain).toBeNull();
  });

  it(`limits each email to ${LOGIN_LINKS_PER_WINDOW} links per 15 minutes`, async () => {
    const start = later(120);
    for (let i = 0; i < LOGIN_LINKS_PER_WINDOW; i++) {
      expect(await createLoginToken(db, "flood@example.com", start)).not.toBe(
        null,
      );
    }
    expect(await createLoginToken(db, "flood@example.com", start)).toBeNull();
    // Another inbox isn't affected, and the limit lifts after the window.
    expect(await createLoginToken(db, "sam@example.com", start)).not.toBe(null);
    expect(
      await createLoginToken(db, "flood@example.com", later(136)),
    ).not.toBeNull();
  });
});

describe("sessions", () => {
  it("signs in, and the first sign-in accepts the invitation and activates the Circle", async () => {
    const token = await createSession(db, "sam@example.com", NOW);
    expect(await sessionEmail(db, token, later(1))).toBe("sam@example.com");

    const circle = await db
      .prepare("SELECT status FROM circles WHERE id = 'c1'")
      .first();
    const member = await db
      .prepare(
        "SELECT accepted_at FROM circle_members WHERE email = 'sam@example.com'",
      )
      .first();
    expect(circle).toEqual({ status: "active" });
    expect(member).toEqual({ accepted_at: dbTime(NOW) });
  });

  it("doesn't reactivate a Circle HQ has paused", async () => {
    await db.prepare("UPDATE circles SET status = 'paused'").run();
    await createSession(db, "sam@example.com", NOW);
    const circle = await db.prepare("SELECT status FROM circles").first();
    expect(circle).toEqual({ status: "paused" });
  });

  it("expires after 30 days", async () => {
    const token = await createSession(db, "sam@example.com", NOW);
    expect(await sessionEmail(db, token, later(29 * 24 * 60))).not.toBeNull();
    expect(await sessionEmail(db, token, later(30 * 24 * 60 + 1))).toBeNull();
  });

  it("signs out one browser, or everywhere", async () => {
    const phone = await createSession(db, "sam@example.com", NOW);
    const laptop = await createSession(db, "sam@example.com", NOW);
    await endSession(db, phone);
    expect(await sessionEmail(db, phone, NOW)).toBeNull();
    expect(await sessionEmail(db, laptop, NOW)).toBe("sam@example.com");
    await endAllSessions(db, "sam@example.com");
    expect(await sessionEmail(db, laptop, NOW)).toBeNull();
  });

  it("rejects a missing or made-up session", async () => {
    expect(await sessionEmail(db, undefined, NOW)).toBeNull();
    expect(await sessionEmail(db, randomToken(), NOW)).toBeNull();
  });
});
