// The hourly job's most important step: 48 hours before each gathering, every
// confirmed guest who hasn't had the address yet is emailed it, however and
// whenever they joined (early, late, off the waitlist, seated by the Pair).
//
// A guest is marked as sent only after their email goes, so a failed send is
// tried again the next hour. Problems (a send failing, a gathering with no
// address) are collected and thrown at the end, so the job is recorded as
// failed and HQ is emailed, without stopping the other guests' emails.

import { dbTime } from "../time";
import type { Email } from "./email";
import { addressEmail } from "./guest-emails";
import { cancelToken, friendToken } from "./links";
import { logEmail, logStatement } from "./email-log";
import { EMAIL_WORDING, type EmailWording } from "../email-wording";
import { pairEmailsOf } from "./sql";

export const ADDRESS_HOURS_BEFORE = 48;
/** At most this many emails per run; the rest go the next hour. */
const BATCH = 100;

export type Sender = (
  email: Email,
  idempotencyKey: string,
) => Promise<string | null>;

type AddressContext = {
  db: D1Database;
  send: Sender;
  linkSecret: string;
  /** e.g. "https://www.wheregraceabounds.com" */
  siteUrl: string;
  concernEmail: string;
  now: Date;
  /** Pause between emails, to stay within the email service's rate limit. */
  pause?: () => Promise<void>;
  /** HQ's email wording from Sanity; without it, the standard wording. */
  loadWording?: () => Promise<EmailWording>;
};

type Due = {
  rsvpId: number;
  linkVersion: number;
  personId: number;
  name: string;
  email: string;
  gatheringId: string;
  startsAt: string;
  timeZone: string;
  circleName: string;
  address: string | null;
  arrivalNotes: string | null;
  pairNames: string;
  pairPhone: string | null;
  pairEmails: string | null;
  /** They had the address, and the place has changed since (migration 0015). */
  changed: number;
  /** Address emails they've been sent for this place before. */
  sentBefore: number;
};

export async function sendAddressEmails(ctx: AddressContext): Promise<number> {
  const { db, now } = ctx;
  const wording = (await ctx.loadWording?.()) ?? EMAIL_WORDING;
  const until = new Date(now.getTime() + ADDRESS_HOURS_BEFORE * 3_600_000);
  const { results } = await db
    .prepare(
      `SELECT r.id AS rsvpId, r.link_version AS linkVersion,
              p.id AS personId, p.name, p.email,
              g.id AS gatheringId, g.starts_at AS startsAt,
              c.timezone AS timeZone, c.name AS circleName,
              CASE WHEN g.location_id IS NOT NULL THEN l.address ELSE dl.address END AS address,
              CASE WHEN g.location_id IS NOT NULL THEN l.arrival_notes ELSE dl.arrival_notes END
                AS arrivalNotes,
                            c.pair_names AS pairNames, c.pair_phone AS pairPhone,
              ${pairEmailsOf()} AS pairEmails,
              r.address_changed AS changed,
              (SELECT COUNT(*) FROM email_log e
                WHERE e.rsvp_id = r.id AND e.kind IN ('address', 'address_changed')
                  AND e.error IS NULL) AS sentBefore
         FROM rsvps r
         JOIN people p ON p.id = r.person_id
         JOIN gatherings g ON g.id = r.gathering_id
         JOIN circles c ON c.id = g.circle_id
         LEFT JOIN locations l ON l.id = g.location_id
         LEFT JOIN locations dl ON dl.circle_id = c.id AND dl.is_default = 1 AND dl.archived_at IS NULL
                WHERE r.status = 'confirmed' AND r.address_sent_at IS NULL AND r.email_updates
          AND p.email IS NOT NULL
          AND g.status IN ('open', 'closed')
          AND g.starts_at > ?1 AND g.starts_at <= ?2
          -- Held while HQ has paused the Circle; sent if it's unpaused in time.
          AND c.status != 'paused'
        ORDER BY g.starts_at, r.id
        LIMIT ${BATCH}`,
    )
    .bind(dbTime(now), dbTime(until))
    .all<Due>();

  const problems = new Set<string>();
  let sent = 0;
  for (const guest of results) {
    if (!guest.address?.trim()) {
      problems.add(
        `${guest.circleName}'s gathering (${guest.gatheringId}) has no location, so its guests can't be told where to go. Choose one on the gathering's page for that Circle.`,
      );
      continue;
    }
    const cancel = await cancelToken(
      ctx.linkSecret,
      guest.rsvpId,
      guest.linkVersion,
    );
    const friend = await friendToken(
      ctx.linkSecret,
      guest.personId,
      guest.gatheringId,
    );
    const { subject, text, html } = addressEmail(
      {
        ...guest,
        address: guest.address,
        cancelUrl: `${ctx.siteUrl}/cancel?t=${cancel}`,
        friendUrl: `${ctx.siteUrl}/g/${guest.gatheringId}?from=${friend}`,
        concernEmail: ctx.concernEmail,
      },
      wording,
      !!guest.changed,
    );
    const kind = guest.changed ? "address_changed" : "address";
    const replyTo = guest.pairEmails?.split(",")[0];
    const email = {
      to: guest.email,
      subject,
      text,
      html,
      ...(replyTo && { replyTo }),
    };

    try {
      if (sent > 0) await ctx.pause?.();
      const providerId = await ctx.send(
        email,
        // The email service ignores a repeat with the same key, so a guest
        // isn't emailed twice if marking them as sent fails. Each send has
        // its own key, so a new place (or HQ's resend) is never taken for
        // a repeat.
        `address-${guest.rsvpId}-${guest.linkVersion}-${guest.sentBefore}`,
      );
      await db.batch([
        db
          .prepare(
            "UPDATE rsvps SET address_sent_at = ?, address_changed = 0 WHERE id = ? AND address_sent_at IS NULL",
          )
          .bind(dbTime(now), guest.rsvpId),
        logStatement(
          db,
          { kind, email, rsvpId: guest.rsvpId, providerId },
          now,
        ),
      ]);
      sent++;
    } catch (err) {
      problems.add(
        `The address email to guest ${guest.rsvpId} failed: ${String(err)}`,
      );
      await logEmail(
        db,
        { kind, email, rsvpId: guest.rsvpId, error: String(err) },
        now,
      ).catch(console.error);
    }
  }

  if (problems.size) {
    throw new Error(
      `Sent ${sent} address email(s), with problems:\n- ${[...problems].join("\n- ")}`,
    );
  }
  return sent;
}
