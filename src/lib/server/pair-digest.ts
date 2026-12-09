// The Pair's email two days before each gathering: who's coming (with
// first-time / returning / regular badges and who brought them), how many are
// waiting, and a link to the roster. Sent once per gathering, at the same time
// guests get the location.

import { dbTime } from "../time";
import { ADDRESS_HOURS_BEFORE } from "./address-emails";
import type { Email } from "./email";
import { logEmail } from "./email-log";
import { pairDigestEmail } from "./guest-emails";
import { roster, circleBySlug } from "./workspace";

export type DigestContext = {
  db: D1Database;
  send: (email: Email, idempotencyKey: string) => Promise<string | null>;
  siteUrl: string;
  now: Date;
};

export async function sendPairDigests(ctx: DigestContext): Promise<number> {
  const { db, now } = ctx;
  const until = new Date(now.getTime() + ADDRESS_HOURS_BEFORE * 3_600_000);
  const { results: due } = await db
    .prepare(
      `SELECT g.id, g.starts_at AS startsAt, c.slug, c.name AS circleName, c.timezone AS timeZone,
              (SELECT group_concat(m.email) FROM circle_members m
                WHERE m.circle_id = c.id AND m.role = 'pair') AS pairEmails
         FROM gatherings g JOIN circles c ON c.id = g.circle_id
        WHERE g.status IN ('open', 'closed') AND g.pair_digest_sent_at IS NULL
          AND g.starts_at > ?1 AND g.starts_at <= ?2`,
    )
    .bind(dbTime(now), dbTime(until))
    .all<{
      id: string;
      startsAt: string;
      slug: string;
      circleName: string;
      timeZone: string;
      pairEmails: string | null;
    }>();

  let sent = 0;
  const problems: string[] = [];
  for (const g of due) {
    const circle = (await circleBySlug(db, g.slug))!;
    const guests = await roster(db, circle, g.id);
    const email = pairDigestEmail({
      circleName: g.circleName,
      startsAt: g.startsAt,
      timeZone: g.timeZone,
      guests: guests
        .filter((guest) => guest.status === "confirmed")
        .map((guest) => ({
          name: guest.name,
          badge: guest.badge,
          broughtBy: guest.broughtBy,
        })),
      waitlist: guests.filter((guest) => guest.status === "waitlist").length,
      pending: guests.filter((guest) => guest.status === "pending").length,
      rosterUrl: `${ctx.siteUrl}/circle/${g.slug}/${g.id}`,
    });
    const recipients = g.pairEmails?.split(",") ?? [];
    try {
      for (const to of recipients) {
        const providerId = await ctx.send(
          { to, ...email },
          `pair-digest-${g.id}-${to}`,
        );
        await logEmail(
          db,
          { kind: "pair_digest", email: { to, ...email }, providerId },
          now,
        );
      }
      // Marked done even with nobody to email, so it isn't looked at again.
      await db
        .prepare("UPDATE gatherings SET pair_digest_sent_at = ? WHERE id = ?")
        .bind(dbTime(now), g.id)
        .run();
      if (recipients.length) sent++;
    } catch (err) {
      problems.push(`The Pair's email for ${g.id} failed: ${String(err)}`);
    }
  }
  if (problems.length) throw new Error(problems.join("\n"));
  return sent;
}
