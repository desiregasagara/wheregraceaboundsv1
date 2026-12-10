// "Still coming?": a week before a gathering, an email to anyone with a chair
// who booked more than three weeks ahead, the further ahead, the likelier
// plans change. One tap gives the chair up, and the waitlist moves on. If
// they're coming, there's nothing to do. Run by the hourly job.

import { dbTime } from "../time";
import { ADDRESS_HOURS_BEFORE } from "./address-emails";
import { stillComingEmail } from "./guest-emails";
import {
  deliver,
  gatheringDetails,
  placeEmailData,
  wordingFor,
  type Deps,
} from "./places";

/** How long before a gathering it's sent. */
const STILL_COMING_DAYS = 7;
/** Only to places booked at least this long before the gathering. */
const BOOKED_AHEAD_DAYS = 21;

const offset = (at: Date, hours: number) =>
  dbTime(new Date(at.getTime() + hours * 3_600_000));

export async function sendStillComing(
  deps: Deps,
  pause?: () => Promise<void>,
): Promise<number> {
  const { db, now } = deps;
  // Due within a week, but not yet within the address email's two days.
  const { results } = await db
    .prepare(
      `SELECT r.id AS rsvpId, r.link_version AS linkVersion, p.id AS personId,
              p.name, p.email, g.id AS gatheringId
         FROM rsvps r
         JOIN gatherings g ON g.id = r.gathering_id
         JOIN circles c ON c.id = g.circle_id
         JOIN people p ON p.id = r.person_id
        WHERE r.status = 'confirmed' AND r.still_coming_sent_at IS NULL
          AND c.status != 'paused'
                    AND r.address_sent_at IS NULL AND p.email IS NOT NULL AND r.email_updates
          AND g.status = 'open' AND g.starts_at > ?1 AND g.starts_at <= ?2
          AND julianday(g.starts_at) - julianday(r.created_at) > ?3
        ORDER BY g.starts_at, r.id`,
    )
    .bind(
      offset(now, ADDRESS_HOURS_BEFORE),
      offset(now, STILL_COMING_DAYS * 24),
      BOOKED_AHEAD_DAYS,
    )
    .all<{
      rsvpId: number;
      linkVersion: number;
      personId: number;
      name: string;
      email: string;
      gatheringId: string;
    }>();

  const wording = await wordingFor(deps);
  let sent = 0;
  for (const place of results) {
    // Claimed first, so a run that overlaps another can't email them twice.
    const claimed = await db
      .prepare(
        "UPDATE rsvps SET still_coming_sent_at = ? WHERE id = ? AND still_coming_sent_at IS NULL",
      )
      .bind(dbTime(now), place.rsvpId)
      .run();
    if (!claimed.meta.changes) continue;
    const g = (await gatheringDetails(db, place.gatheringId))!;
    const data = await placeEmailData(deps, place, g);
    if (sent > 0) await pause?.();
    await deliver(
      deps,
      "still_coming",
      {
        to: place.email,
        ...stillComingEmail(data, wording),
        ...(g.pairEmails[0] && { replyTo: g.pairEmails[0] }),
      },
      place.rsvpId,
    );
    sent++;
  }
  return sent;
}
