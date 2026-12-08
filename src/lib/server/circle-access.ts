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

/**
 * Whether someone may lead the Circle's growth (commission Pairs, make
 * apprentices, invite people to host): its Pair, or HQ. Apprentices can't.
 */
export function leadsCircle(viewer: Viewer, slug: string): boolean {
  return (
    viewer.isHq ||
    viewer.circles.some((c) => c.slug === slug && c.role === "pair")
  );
}

/** The guides someone sees: those for their role in the Circle (HQ sees all). */
export function guideAudiences(viewer: Viewer, slug: string): string[] {
  if (viewer.isHq) return ["pair", "apprentice", "commissioning"];
  const role = viewer.circles.find((c) => c.slug === slug)?.role;
  return role === "pair" ? ["pair", "commissioning"] : ["apprentice"];
}
