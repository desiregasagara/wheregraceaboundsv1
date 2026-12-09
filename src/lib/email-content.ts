// HQ's email wording from Sanity (Studio → Email wording), over the standard
// wording. Used by the live site when it sends emails.
import { getEntry } from "astro:content";
import { emailWording, type EmailWording } from "./email-wording";

export async function loadEmailWording(): Promise<EmailWording> {
  const entry = await getEntry("email", "main");
  return emailWording((entry?.data ?? {}) as Record<string, string | null>);
}
