// The signed-in person for the current request (see auth.ts). Only used by
// pages rendered live, since it reads the Worker's settings and database.
import type { AstroCookies } from "astro";
import { env } from "cloudflare:workers";
import {
  loadViewer,
  parseEmailList,
  sessionCookieName,
  sessionEmail,
  type Viewer,
} from "./auth";

export const hqEmails = () => parseEmailList(env.HQ_EMAILS);

/** Whether the session cookie should be secure: everywhere but local http. */
export const isSecure = (url: URL) => url.protocol === "https:";

export function sessionToken(cookies: AstroCookies, url: URL) {
  return cookies.get(sessionCookieName(isSecure(url)))?.value;
}

export async function currentViewer(
  cookies: AstroCookies,
  url: URL,
): Promise<Viewer | null> {
  const email = await sessionEmail(env.DB, sessionToken(cookies, url));
  return email ? loadViewer(env.DB, email, hqEmails()) : null;
}

/**
 * A safe place to go after signing in: a path on this site only, so a crafted
 * link can't send someone elsewhere.
 */
export function safeNext(next: string | null | undefined, fallback: string) {
  return next &&
    next.startsWith("/") &&
    !next.startsWith("//") &&
    !next.includes("\\")
    ? next
    : fallback;
}
