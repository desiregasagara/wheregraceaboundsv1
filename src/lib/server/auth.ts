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

export const LOGIN_LINK_MINUTES = 15;
export const SESSION_DAYS = 30;
/** Sign-in emails per address per 15 minutes, to stop anyone flooding an inbox. */
export const LOGIN_LINKS_PER_WINDOW = 3;

/** Trims and lowercases an email, the form stored in the database. */
export const normalizeEmail = (email: string) => email.trim().toLowerCase();

/** A loose check, enough to catch typos; the emailed link proves the rest. */
export const looksLikeEmail = (email: string) =>
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 254;

/** Splits the HQ_EMAILS setting ("a@x.com, b@y.com") into normalized emails. */
export const parseEmailList = (list: string | undefined) =>
  (list ?? "")
    .split(",")
    .map(normalizeEmail)
    .filter((email) => email.includes("@"));

export { dbTime };

const addMinutes = (date: Date, minutes: number) =>
  new Date(date.getTime() + minutes * 60_000);

/** 32 random bytes as URL-safe text. */
export function randomToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

/** The SHA-256 fingerprint of a secret, as hex: what the database stores. */
export async function fingerprint(token: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(token),
  );
  return [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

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
 * Pair active, since signing in proves the email works.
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

/** Signs an email out everywhere (used from /admin). */
export async function endAllSessions(db: D1Database, email: string) {
  await db.prepare("DELETE FROM sessions WHERE email = ?").bind(email).run();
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

export type Viewer = {
  email: string;
  isHq: boolean;
  circles: Membership[];
};

/** Everything a signed-in email may manage. */
export async function loadViewer(
  db: D1Database,
  email: string,
  hqEmails: string[],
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
  return { email, isHq: hqEmails.includes(email), circles: results };
}
