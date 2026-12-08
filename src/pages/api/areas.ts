// The areas of a city that have a Circle, for the homepage's optional "where
// in the city?" choice (src/scripts/forms.ts asks once a city is typed). Only
// area names: never locations.
import type { APIRoute } from "astro";
import { getEntry } from "astro:content";
import { env } from "cloudflare:workers";
import { areasOfCity } from "../../lib/server/seats";

export const prerender = false;

export const GET: APIRoute = async ({ url }) => {
  const city = (url.searchParams.get("city") ?? "").trim().slice(0, 80);
  const { country } = (await getEntry("site", "main"))!.data;
  const areas = city ? await areasOfCity(env.DB, city, country) : [];
  return Response.json(
    { areas },
    // Areas change rarely; a short cache keeps typing snappy.
    { headers: { "Cache-Control": "public, max-age=300" } },
  );
};
