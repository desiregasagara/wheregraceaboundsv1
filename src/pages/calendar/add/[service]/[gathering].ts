// /calendar/add/google/<gathering> and /calendar/add/outlook/<gathering>: from
// a guest's email to their calendar's "add event" page, filled in with the
// gathering as it is now (so a moved date is right). Anything else goes to the
// calendar file.
import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import {
  googleCalendarUrl,
  outlookCalendarUrl,
} from "../../../../lib/calendar";
import { calendarEventFor } from "../../../../lib/server/calendar-event";

export const prerender = false;

export const GET: APIRoute = async ({ params, redirect }) => {
  const id = params["gathering"] ?? "";
  const event = await calendarEventFor(
    env.DB,
    id,
    env.SITE_URL.replace(/\/$/, ""),
  );
  if (!event) return new Response("Not found", { status: 404 });
  const service = params["service"];
  if (service === "google") return redirect(googleCalendarUrl(event), 302);
  if (service === "outlook") return redirect(outlookCalendarUrl(event), 302);
  return redirect(`/calendar/${id}.ics`, 302);
};
