// The homepage form's "which evening?" choice, once a city is typed
// (src/scripts/forms.ts): the city's next two evenings, each marked "filling"
// or "full" without numbers. Nothing about where Circles meet.
import type { APIRoute } from "astro";
import { getEntry } from "astro:content";
import { env } from "cloudflare:workers";
import { nightsOfCity } from "../../lib/server/seats";

export const prerender = false;

export const GET: APIRoute = async ({ url }) => {
  const city = (url.searchParams.get("city") ?? "").trim().slice(0, 80);
  const { country } = (await getEntry("site", "main"))!.data;
  const nights = city ? await nightsOfCity(env.DB, city, country) : [];
  return Response.json(
    { nights },
    // A short cache keeps typing snappy; how full an evening is can lag a
    // minute, which is fine for a label.
    { headers: { "Cache-Control": "public, max-age=60" } },
  );
};
