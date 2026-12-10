// The thank-you to each guest who came, the morning after (hourly job,
// jobs.ts): once their gathering is completed and the Pair has marked them
// as having come, within a week. With the evening's photos if the Pair has
// added a link (gatherings.photos_url). Not for guests the Pair chose not to
// email about it (rsvps.email_thanks), or while HQ has paused the Circle.

import { dbTime } from "../time";
import { thanksEmail } from "./guest-emails";
import { deliver, wordingFor, type Deps } from "./places";

/** How long after a gathering its guests can still be thanked. */
const THANK_WITHIN_DAYS = 7;

export async function sendGuestThanks(
  deps: Deps,
  pause?: () => Promise<void>,
): Promise<number> {
  const { db, now } = deps;
  const { results } = await db
    .prepare(
      `SELECT r.id AS rsvpId, p.name, p.email, g.starts_at AS startsAt,
              g.photos_url AS photosUrl, c.timezone AS timeZone, c.slug,
              c.name AS circleName, c.pair_names AS pairNames
         FROM rsvps r
         JOIN people p ON p.id = r.person_id
         JOIN gatherings g ON g.id = r.gathering_id
         JOIN circles c ON c.id = g.circle_id
        WHERE g.status = 'completed' AND g.starts_at > ?1
          AND r.attended = 1 AND r.thanks_sent_at IS NULL AND r.email_thanks
          AND p.email IS NOT NULL AND c.status != 'paused'
        ORDER BY g.starts_at, r.id`,
    )
    .bind(dbTime(new Date(now.getTime() - THANK_WITHIN_DAYS * 86_400_000)))
    .all<{
      rsvpId: number;
      name: string;
      email: string;
      startsAt: string;
      photosUrl: string | null;
      timeZone: string;
      slug: string;
      circleName: string;
      pairNames: string;
    }>();

  const wording = await wordingFor(deps);
  let sent = 0;
  for (const guest of results) {
    // Claimed first, so overlapping runs can't thank anyone twice.
    const claimed = await db
      .prepare(
        "UPDATE rsvps SET thanks_sent_at = ? WHERE id = ? AND thanks_sent_at IS NULL",
      )
      .bind(dbTime(now), guest.rsvpId)
      .run();
    if (!claimed.meta.changes) continue;
    if (sent > 0) await pause?.();
    await deliver(
      deps,
      "thanks",
      {
        to: guest.email,
        ...thanksEmail(
          {
            ...guest,
            againUrl: `${deps.siteUrl}/c/${guest.slug}`,
            concernEmail: deps.concernEmail,
            sentAt: now,
          },
          wording,
        ),
      },
      guest.rsvpId,
    );
    sent++;
  }
  return sent;
}
