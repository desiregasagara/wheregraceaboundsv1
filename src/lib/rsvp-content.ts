// The RSVP wording for a page: Sanity's, over the standard wording.
import { getEntry } from "astro:content";
import { rsvpWording, type RsvpWording } from "./rsvp-wording";

export async function loadRsvpWording(): Promise<RsvpWording> {
  const entry = await getEntry("rsvp", "main");
  return rsvpWording((entry?.data ?? {}) as Record<string, string | null>);
}
