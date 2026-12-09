// /calendar/<gathering>.ics: the "add to calendar" file linked from guests'
// emails (src/lib/calendar.ts). Date, time, Circle and area only; never the
// address.
import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { calendarFile } from "../../lib/calendar";
import { gatheringDetails } from "../../lib/server/places";

export const prerender = false;

export const GET: APIRoute = async ({ params }) => {
  const id = params["gathering"] ?? "";
  const g = await gatheringDetails(env.DB, id);
  const status = g
    ? await env.DB.prepare("SELECT status FROM gatherings WHERE id = ?")
        .bind(id)
        .first<{ status: string }>()
    : null;
  if (!g || !status || status.status === "cancelled")
    return new Response("Not found", { status: 404 });
  return new Response(
    calendarFile(
      {
        id: g.id,
        startsAt: g.startsAt,
        circleName: g.circleName,
        pairNames: g.pairNames,
        where: g.area ?? g.city,
        siteUrl: env.SITE_URL.replace(/\/$/, ""),
      },
      new Date(),
    ),
    {
      headers: {
        "Content-Type": "text/calendar; charset=utf-8",
        "Content-Disposition": `attachment; filename="where-grace-abounds.ics"`,
        "Cache-Control": "public, max-age=300",
      },
    },
  );
};
