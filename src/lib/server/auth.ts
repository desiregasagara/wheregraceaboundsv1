// Signing in to /circle (Pairs) and /admin (HQ) with a link sent by email.
//
// 1. Someone enters their email. If it leads a Circle or is HQ, they're emailed
//    a link holding a random secret. Only a fingerprint (SHA-256) of the secret
//    is stored, and the link works once, within 15 minutes.
// 2. The link opens a page with a "Continue" button. Pressing it (a form post,
//    never the link itself, since email scanners open links) uses up the link
//    and starts a session: another random secret, kept in a cookie scripts
//    can't read, with only its fingerprint stored here.
// 3. Every request then looks up the session, then the person's Circles, in the
//    database, so removing someone from a Circle takes effect immediately.
//
// No passwords are kept. What a signed-in person may do is decided by
// circle_members and HQ_EMAILS.

import { dbTime } from "../time";
import { addMonths, WALK_WITH_MONTHS } from "./discipling";
import { fingerprint, randomToken } from "./tokens";

export const LOGIN_LINK_MINUTES = 15;
export const SESSION_DAYS = 30;
/** Sign-in emails per address per 15 minutes, to stop anyone flooding an inbox. */
export const LOGIN_LINKS_PER_WINDOW = 3;

/** Trims and lowercases an email, the form stored in the database. */
export const normalizeEmail = (email: string) => email.trim().toLowerCase();

/** A loose check, enough to catch typos; the emailed link proves the rest. */
export const looksLikeEmail = (email: string) =>
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 254;

/**
 * The sign-in page with someone's email already filled in, for invitations: a
 * sign-in link of its own would have expired by the time most people open
 * them, and the commonest slip is signing in with a different address from
 * the one invited (which, by design, gets no reply).
 */
export const signInUrl = (siteUrl: string, email: string) =>
  `${siteUrl}/sign-in?email=${encodeURIComponent(email)}`;

/** Splits the HQ_EMAILS setting ("a@x.com, b@y.com") into normalized emails. */
export const parseEmailList = (list: string | undefined) =>
  (list ?? "")
    .split(",")
    .map(normalizeEmail)
    .filter((email) => email.includes("@"));

const addMinutes = (date: Date, minutes: number) =>
  new Date(date.getTime() + minutes * 60_000);

/** Whether an email may sign in at all: it leads a Circle, or it's HQ. */
export async function maySignIn(
  db: D1Database,
  email: string,
  hqEmails: string[],
): Promise<boolean> {
  if (hqEmails.includes(email)) return true;
  const row = await db
    .prepare("SELECT 1 FROM circle_members WHERE email = ? LIMIT 1")
    .bind(email)
    .first();
  return row !== null;
}

/**
 * Creates a sign-in link's secret for an email, or returns null if that email
 * has had too many links recently.
 */
export async function createLoginToken(
  db: D1Database,
  email: string,
  now: Date = new Date(),
): Promise<string | null> {
  const recent = await db
    .prepare(
      "SELECT COUNT(*) AS n FROM login_tokens WHERE email = ? AND created_at > ?",
    )
    .bind(email, dbTime(addMinutes(now, -LOGIN_LINK_MINUTES)))
    .first<{ n: number }>();
  if ((recent?.n ?? 0) >= LOGIN_LINKS_PER_WINDOW) return null;

  const token = randomToken();
  await db
    .prepare(
      "INSERT INTO login_tokens (token_hash, email, expires_at, created_at) VALUES (?, ?, ?, ?)",
    )
    .bind(
      await fingerprint(token),
      email,
      dbTime(addMinutes(now, LOGIN_LINK_MINUTES)),
      dbTime(now),
    )
    .run();
  return token;
}

/**
 * Uses up a sign-in link and returns its email, or null if the link is unknown,
 * expired or already used. One statement, so a link can't be used twice even
 * if it's pressed twice at once.
 */
export async function redeemLoginToken(
  db: D1Database,
  token: string,
  now: Date = new Date(),
): Promise<string | null> {
  if (!token) return null;
  const row = await db
    .prepare(
      `UPDATE login_tokens SET used_at = ?1
        WHERE token_hash = ?2 AND used_at IS NULL AND expires_at > ?1
        RETURNING email`,
    )
    .bind(dbTime(now), await fingerprint(token))
    .first<{ email: string }>();
  return row?.email ?? null;
}

/**
 * Starts a session for an email and returns the cookie's secret. Also marks the
 * person's invitations accepted, and makes any Circle still waiting for its
 * Pair active, since signing in proves the email works (starting the time its
 * commissioning Pair walk with it).
 */
export async function createSession(
  db: D1Database,
  email: string,
  now: Date = new Date(),
): Promise<string> {
  const token = randomToken();
  const at = dbTime(now);
  await db.batch([
    db
      .prepare(
        "INSERT INTO sessions (token_hash, email, expires_at, created_at) VALUES (?, ?, ?, ?)",
      )
      .bind(
        await fingerprint(token),
        email,
        dbTime(addMinutes(now, SESSION_DAYS * 24 * 60)),
        at,
      ),
    db
      .prepare(
        "UPDATE circle_members SET accepted_at = ? WHERE email = ? AND accepted_at IS NULL",
      )
      .bind(at, email),
    // A commissioned Circle's walking-with time starts when it goes live.
    db
      .prepare(
        `UPDATE circles SET walk_with_until = ?
          WHERE parent_circle_id IS NOT NULL AND walk_with_until IS NULL
            AND id IN (SELECT circle_id FROM circle_members WHERE email = ?)`,
      )
      .bind(dbTime(addMonths(now, WALK_WITH_MONTHS)), email),
    db
      .prepare(
        `UPDATE circles SET status = 'active'
          WHERE status = 'pending'
            AND id IN (SELECT circle_id FROM circle_members WHERE email = ?)`,
      )
      .bind(email),
    db
      .prepare(
        "INSERT INTO audit_log (actor_email, action) VALUES (?, 'signed_in')",
      )
      .bind(email),
  ]);
  return token;
}

/** The email signed in with a session secret, or null if unknown or expired. */
export async function sessionEmail(
  db: D1Database,
  token: string | undefined,
  now: Date = new Date(),
): Promise<string | null> {
  if (!token) return null;
  const row = await db
    .prepare(
      "SELECT email FROM sessions WHERE token_hash = ? AND expires_at > ?",
    )
    .bind(await fingerprint(token), dbTime(now))
    .first<{ email: string }>();
  return row?.email ?? null;
}

/** Signs one browser out. */
export async function endSession(db: D1Database, token: string | undefined) {
  if (!token) return;
  await db
    .prepare("DELETE FROM sessions WHERE token_hash = ?")
    .bind(await fingerprint(token))
    .run();
}

/**
 * The session cookie's name. The __Host- prefix makes browsers refuse it unless
 * it's secure and for this exact site; local development is plain http.
 */
export const sessionCookieName = (secure: boolean) =>
  secure ? "__Host-wga_session" : "wga_session";

export const sessionCookieOptions = (secure: boolean) => ({
  httpOnly: true,
  secure,
  sameSite: "lax" as const,
  path: "/",
  maxAge: SESSION_DAYS * 24 * 60 * 60,
});

export type Membership = {
  circleId: string;
  role: "pair" | "apprentice";
  slug: string;
  name: string;
  city: string;
  status: string;
  acceptedAt: string | null;
};

/** A Circle someone is walking with, as one of the Pair who commissioned it. */
export type Mentoring = {
  circleId: string;
  slug: string;
  name: string;
  city: string;
  status: string;
  pairNames: string;
  walkWithUntil: string | null;
};

export type Viewer = {
  email: string;
  isHq: boolean;
  circles: Membership[];
  /** Circles their own Circles commissioned, while they walk with them (discipling.ts). */
  mentoring: Mentoring[];
};

/** Everything a signed-in email may manage, or see as a mentor. */
export async function loadViewer(
  db: D1Database,
  email: string,
  hqEmails: string[],
  now: Date = new Date(),
): Promise<Viewer> {
  const { results } = await db
    .prepare(
      `SELECT c.id AS circleId, m.role, c.slug, c.name, c.city, c.status,
              m.accepted_at AS acceptedAt
         FROM circle_members m JOIN circles c ON c.id = m.circle_id
        WHERE m.email = ?
        ORDER BY c.name`,
    )
    .bind(email)
    .all<Membership>();
  // Walked with: pending, or within its time; not if their own Circle is
  // paused (then HQ walks with it), or they're on its team themselves.
  const { results: mentoring } = await db
    .prepare(
      `SELECT c.id AS circleId, c.slug, c.name, c.city, c.status,
              c.pair_names AS pairNames, c.walk_with_until AS walkWithUntil
         FROM circles c
         JOIN circles p ON p.id = c.parent_circle_id AND p.status != 'paused'
         JOIN circle_members m ON m.circle_id = p.id AND m.role = 'pair' AND m.email = ?1
        WHERE (c.status = 'pending' OR c.walk_with_until > ?2)
          AND NOT EXISTS (SELECT 1 FROM circle_members o
                           WHERE o.circle_id = c.id AND o.email = ?1)
        ORDER BY c.name`,
    )
    .bind(email, dbTime(now))
    .all<Mentoring>();
  return { email, isHq: hqEmails.includes(email), circles: results, mentoring };
}
