// The list of pages search engines should index, at /sitemap.xml (linked from
// public/robots.txt). New Sanity text pages are added automatically.
import type { APIRoute } from "astro";
import { getCollection } from "astro:content";

export const GET: APIRoute = async ({ site }) => {
  const pages = await getCollection("pages");
  const urls: { path: string; updated?: string }[] = [
    { path: "/" },
    ...pages.map((page) => ({
      path: `/${page.id}/`,
      updated: page.data.updated,
    })),
  ];

  const entries = urls.map(({ path, updated }) =>
    [
      "  <url>",
      `    <loc>${new URL(path, site).href}</loc>`,
      ...(updated ? [`    <lastmod>${updated}</lastmod>`] : []),
      "  </url>",
    ].join("\n"),
  );

  return new Response(
    [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
      ...entries,
      "</urlset>",
      "",
    ].join("\n"),
    { headers: { "Content-Type": "application/xml" } },
  );
};
