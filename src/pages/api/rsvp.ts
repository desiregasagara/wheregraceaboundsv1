// The homepage form's RSVP (src/scripts/forms.ts sends it here): a place at
// the earliest gathering in the person's city, or a note of their interest.
// Answers with the heading and text to show.
import type { APIRoute } from "astro";
import { getEntry } from "astro:content";
import { loadRsvpWording } from "../../lib/rsvp-content";
import { rsvpResult } from "../../lib/rsvp-result";
import { requestPlace } from "../../lib/server/places";
import { formText, isPerson, placeDeps } from "../../lib/server/requests";

export const prerender = false;

export const POST: APIRoute = async ({ request, locals }) => {
  const form = await request.formData().catch(() => new FormData());
  const name = formText(form, "first_name");
  const wording = await loadRsvpWording();

  // Spam bots fill in the hidden "company" field: show them the usual thanks.
  if (formText(form, "company")) {
    return Response.json(
      rsvpResult({ outcome: "interest", city: "" }, wording, name),
    );
  }
  if (!(await isPerson(form, request))) {
    return Response.json(
      rsvpResult({ outcome: "check_failed" }, wording, name),
      { status: 400 },
    );
  }

  // The site's own country (Site settings); the form only asks for a city.
  const { country } = (await getEntry("site", "main"))!.data;
  const outcome = await requestPlace(placeDeps(locals), {
    name,
    email: formText(form, "email"),
    via: {
      kind: "city",
      city: formText(form, "city"),
      country,
      area: formText(form, "area"),
      night: formText(form, "night"),
    },
  });
  const status = outcome.outcome === "invalid" ? 400 : 200;
  return Response.json(rsvpResult(outcome, wording, name), { status });
};
