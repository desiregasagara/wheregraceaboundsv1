// The gathering behind a calendar link, as calendar.ts needs it, or null if
// it's unknown or skipped. Read fresh each time, so a moved date is right.
import type { CalendarEvent } from "../calendar";
import { gatheringDetails } from "./places";

export async function calendarEventFor(
  db: D1Database,
  gatheringId: string,
  siteUrl: string,
): Promise<CalendarEvent | null> {
  const g = await gatheringDetails(db, gatheringId);
  if (!g) return null;
  const row = await db
    .prepare("SELECT status FROM gatherings WHERE id = ?")
    .bind(gatheringId)
    .first<{ status: string }>();
  if (!row || row.status === "cancelled") return null;
  return {
    id: g.id,
    startsAt: g.startsAt,
    circleName: g.circleName,
    pairNames: g.pairNames,
    where: g.area ?? g.city,
    siteUrl,
  };
}
