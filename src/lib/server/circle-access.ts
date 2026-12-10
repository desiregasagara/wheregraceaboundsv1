// Which Circle a signed-in person may open in the workspace, and what they
// may do there: its Pair and apprentices run it; the Pair who commissioned it
// can see it while they walk with it (discipling.ts); HQ can open any Circle.
import type { Viewer } from "./auth";
import { circleBySlug, type Circle } from "./workspace";

/** Whether someone is on a Circle's team (its Pair, or an apprentice). */
export const onTeam = (viewer: Viewer, slug: string) =>
  viewer.circles.some((c) => c.slug === slug);

/** Whether someone is walking with a Circle as its mentor. */
export const mentors = (viewer: Viewer, slug: string) =>
  viewer.mentoring.some((c) => c.slug === slug);

/**
 * Whether someone may only look: they're walking with the Circle, and aren't
 * on its team or HQ. Their changes are refused everywhere in the Circle's
 * workspace but its Team page (src/middleware.ts).
 */
export const onlyMentors = (viewer: Viewer, slug: string) =>
  mentors(viewer, slug) && !onTeam(viewer, slug) && !viewer.isHq;

export async function circleForViewer(
  db: D1Database,
  viewer: Viewer,
  slug: string,
): Promise<Circle | null> {
  if (!onTeam(viewer, slug) && !mentors(viewer, slug) && !viewer.isHq)
    return null;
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

/**
 * Whether someone may change who leads a Circle (add, change roles, remove,
 * correct an email, send an invitation again): while it's walked with, the
 * Pair walking with it; once released, its own Pair. HQ always.
 */
export function managesTeam(
  viewer: Viewer,
  slug: string,
  walking: boolean,
): boolean {
  if (viewer.isHq) return true;
  return walking ? mentors(viewer, slug) : leadsCircle(viewer, slug);
}

/** The guides someone sees: those for their role in the Circle (HQ sees all). */
export function guideAudiences(viewer: Viewer, slug: string): string[] {
  if (viewer.isHq) return ["pair", "apprentice", "commissioning"];
  const role = viewer.circles.find((c) => c.slug === slug)?.role;
  // A mentor is one of the Pair of their own Circle.
  return role === "apprentice" ? ["apprentice"] : ["pair", "commissioning"];
}
