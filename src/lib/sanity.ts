// Reads published content from Sanity while the site is being built. Visitors
// never contact Sanity: pages are plain HTML by the time they're served.
import project from "../../sanity.project.json";

const API_VERSION = "2025-02-19";

/**
 * Where Sanity's API lives. `SANITY_API_URL` lets tests point the build at a
 * local stand-in instead of the real project.
 */
export function sanityApiUrl(): string {
  const override = process.env["SANITY_API_URL"];
  if (override) return override.replace(/\/$/, "");
  if (!project.projectId) {
    throw new Error(
      "Sanity isn't connected yet: add the project ID to sanity.project.json.",
    );
  }
  // The live API rather than the CDN, so a build started by a publish sees
  // the change immediately.
  return `https://${project.projectId}.api.sanity.io`;
}

/** Runs a GROQ query against the published content and returns the result. */
export async function sanityQuery<T>(query: string): Promise<T> {
  const url = new URL(
    `${sanityApiUrl()}/v${API_VERSION}/data/query/${project.dataset}`,
  );
  url.searchParams.set("query", query);
  url.searchParams.set("perspective", "published");

  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Sanity query failed (status ${res.status}): ${query}`);
  }
  const { result } = (await res.json()) as { result: T };
  return result;
}
