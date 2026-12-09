// What the homepage form can offer once a city is typed (src/scripts/forms.ts):
// the areas of the city that have a Circle, for the optional "where in the
// city?" choice, and its next evenings, for "which evening?", each marked
// "filling" or "full" without numbers. Only area names: never locations.
import type { APIRoute } from "astro";
import { getEntry } from "astro:content";
import { env } from "cloudflare:workers";
import { areasOfCity, nightsOfCity } from "../../lib/server/seats";

export const prerender = false;

export const GET: APIRoute = async ({ url }) => {
  const city = (url.searchParams.get("city") ?? "").trim().slice(0, 80);
  const { country } = (await getEntry("site", "main"))!.data;
  const area = (url.searchParams.get("area") ?? "").trim().slice(0, 60) || null;
  const [areas, nights] = city
    ? await Promise.all([
        areasOfCity(env.DB, city, country),
        nightsOfCity(env.DB, city, country, area),
      ])
    : [[], []];
  return Response.json(
    { areas, nights },
    // A short cache keeps typing snappy; how full an evening is can lag a
    // minute, which is fine for a label.
    { headers: { "Cache-Control": "public, max-age=60" } },
  );
};
