// The cities with a Circle, for the homepage form's city suggestions
// (src/scripts/forms.ts asks once, when the city box is first used). Names
// only; people elsewhere can still type their own city.
import type { APIRoute } from "astro";
import { getEntry } from "astro:content";
import { env } from "cloudflare:workers";
import { citiesWithCircles } from "../../lib/server/seats";

export const prerender = false;

export const GET: APIRoute = async () => {
  const { country } = (await getEntry("site", "main"))!.data;
  return Response.json(
    { cities: await citiesWithCircles(env.DB, country) },
    // New Circles are rare; an hour's cache is plenty.
    { headers: { "Cache-Control": "public, max-age=3600" } },
  );
};
