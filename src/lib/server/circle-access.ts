// Which Circle a signed-in person may open in the workspace: one they lead (or
// are an apprentice in), or any Circle for HQ.
import type { Viewer } from "./auth";
import { circleBySlug, type Circle } from "./workspace";

export async function circleForViewer(
  db: D1Database,
  viewer: Viewer,
  slug: string,
): Promise<Circle | null> {
  const member = viewer.circles.some((c) => c.slug === slug);
  if (!member && !viewer.isHq) return null;
  return circleBySlug(db, slug);
}
