// Signs this browser out (a form post from /circle or /admin).
import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { endSession, sessionCookieName } from "../lib/server/auth";
import { isSecure, sessionToken } from "../lib/server/viewer";

export const prerender = false;

export const POST: APIRoute = async ({ cookies, url, redirect }) => {
  await endSession(env.DB, sessionToken(cookies, url));
  cookies.delete(sessionCookieName(isSecure(url)), { path: "/" });
  return redirect("/sign-in?signed_out", 303);
};
