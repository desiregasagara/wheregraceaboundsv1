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
  const deps = placeDeps(locals);
  const keepPosted = form.has("keepPosted");
  const outcome = await requestPlace(deps, {
    name,
    email: formText(form, "email"),
    keepPosted,
    via: {
      kind: "city",
      city: formText(form, "city"),
      country,
      night: formText(form, "night"),
    },
  });
  const status = outcome.outcome === "invalid" ? 400 : 200;
  // With Kit's API key set, the mailing list is joined from our own email:
  // the page then doesn't send them to Kit itself (no second email).
  const emailed = ["seated", "waitlisted", "pending", "interest"].includes(
    outcome.outcome,
  );
  return Response.json(
    {
      ...rsvpResult(outcome, wording, name),
      updatesByEmail: Boolean(deps.updatesByEmail && keepPosted && emailed),
    },
    { status },
  );
};
