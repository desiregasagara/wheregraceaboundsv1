// What the RSVP pages and endpoint share: the settings for places.ts, the
// robot check, and reading form fields.
import { env } from "cloudflare:workers";
import { parseEmailList } from "./auth";
import { sendEmail } from "./email";
import { emailSettings } from "./jobs";
import { linkSecret } from "./links";
import type { Deps } from "./places";
import { verifyTurnstile } from "./turnstile";
import { loadEmailWording } from "../email-content";

/** The settings places.ts needs, for this request. */
export function placeDeps(locals: App.Locals): Deps {
  const settings = emailSettings(env);
  return {
    db: env.DB,
    now: new Date(),
    linkSecret: linkSecret(env.LINK_SECRET, settings.dev),
    siteUrl: env.SITE_URL.replace(/\/$/, ""),
    concernEmail: parseEmailList(env.HQ_EMAILS)[0] ?? "",
    send: (email, key) => sendEmail(email, settings, key),
    later: (work) => locals.cfContext.waitUntil(work),
    loadWording: loadEmailWording,
    updatesByEmail: Boolean(env.KIT_API_KEY),
  };
}

/** A trimmed text field from a form. */
export const formText = (form: FormData, name: string) =>
  String(form.get(name) ?? "").trim();

/** Whether a form came from a person: the honeypot is empty and Turnstile passed. */
export async function isPerson(form: FormData, request: Request) {
  if (formText(form, "company")) return false;
  return verifyTurnstile(
    env.TURNSTILE_SECRET_KEY,
    formText(form, "cf-turnstile-response"),
    request.headers.get("cf-connecting-ip") ?? undefined,
  );
}
