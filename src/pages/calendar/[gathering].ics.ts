// /calendar/<gathering>.ics: the calendar file for Apple's calendar and
// others, linked from guests' emails (src/lib/calendar.ts). Shown inline, so
// phones offer to add it rather than downloading a file. Date, time and area
// only; never the address.
import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { calendarFile } from "../../lib/calendar";
import { calendarEventFor } from "../../lib/server/calendar-event";

export const prerender = false;

export const GET: APIRoute = async ({ params }) => {
  const event = await calendarEventFor(
    env.DB,
    params["gathering"] ?? "",
    env.SITE_URL.replace(/\/$/, ""),
  );
  if (!event) return new Response("Not found", { status: 404 });
  return new Response(calendarFile(event, new Date()), {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `inline; filename="where-grace-abounds.ics"`,
      "Cache-Control": "public, max-age=300",
    },
  });
};
