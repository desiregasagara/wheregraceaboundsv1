// Resend tells the site what happened to each email (delivered, delayed,
// bounced, marked as spam) by calling /api/resend-webhook. Each call is signed
// (Svix, with RESEND_WEBHOOK_SECRET), so nobody else can fake one. The status
// goes on the email's line in the log; if an email about an upcoming
// gathering bounces, its Pair is told, since that guest may never get the
// address; if an invitation to lead or help lead a Circle bounces, whoever
// sent it is told, since that person can't sign in until it's corrected.

import { dbTime, describeLocal } from "../time";
import { render } from "./email-layout";
import { deliver, type Deps } from "./places";
import { INVITATION_KINDS } from "./team";

/** How far a signed timestamp may be from now (replay protection). */
const TOLERANCE_SECONDS = 5 * 60;

const base64ToBytes = (value: string) =>
  Uint8Array.from(atob(value), (c) => c.charCodeAt(0));

/** Whether a webhook call really came from Resend. */
export async function verifyWebhook(
  secret: string,
  headers: {
    id: string | null;
    timestamp: string | null;
    signature: string | null;
  },
  body: string,
  now: Date,
): Promise<boolean> {
  const { id, timestamp, signature } = headers;
  if (!id || !timestamp || !signature) return false;
  const seconds = Number(timestamp);
  if (
    !Number.isFinite(seconds) ||
    Math.abs(now.getTime() / 1000 - seconds) > TOLERANCE_SECONDS
  )
    return false;
  const key = await crypto.subtle.importKey(
    "raw",
    base64ToBytes(secret.replace(/^whsec_/, "")),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signed = new Uint8Array(
    await crypto.subtle.sign(
      "HMAC",
      key,
      new TextEncoder().encode(`${id}.${timestamp}.${body}`),
    ),
  );
  const expected = btoa(String.fromCharCode(...signed));
  // The header can hold several signatures: "v1,<sig> v1,<sig>".
  return signature
    .split(" ")
    .some((part) => part.startsWith("v1,") && equal(part.slice(3), expected));
}

/** Compares without stopping at the first difference. */
function equal(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export type EmailStatus = "delivered" | "delayed" | "bounced" | "complained";

const STATUS: Record<string, EmailStatus> = {
  "email.delivered": "delivered",
  "email.delivery_delayed": "delayed",
  "email.bounced": "bounced",
  "email.complained": "complained",
};

/** Which status wins when events arrive out of order: problems stay shown. */
const RANK: Record<EmailStatus, number> = {
  delayed: 1,
  delivered: 2,
  bounced: 3,
  complained: 3,
};

export type WebhookEvent = {
  type: string;
  created_at?: string;
  data?: {
    email_id?: string;
    bounce?: { message?: string; subType?: string; type?: string };
  };
};

/**
 * Records what happened to an email. Returns the status recorded, or null if
 * the event isn't one we keep, or the email isn't in the log.
 */
export async function recordEvent(
  deps: Deps,
  event: WebhookEvent,
): Promise<EmailStatus | null> {
  const status = STATUS[event.type];
  const providerId = event.data?.email_id;
  if (!status || !providerId) return null;
  const { db, now } = deps;
  const row = await db
    .prepare(
      `SELECT e.id, e.kind, e.to_email AS "to", e.status, e.rsvp_id AS rsvpId
         FROM email_log e WHERE e.provider_id = ? ORDER BY e.id DESC LIMIT 1`,
    )
    .bind(providerId)
    .first<{
      id: number;
      kind: string;
      to: string;
      status: EmailStatus | null;
      rsvpId: number | null;
    }>();
  if (!row) return null;
  if (row.status && RANK[row.status] > RANK[status]) return row.status;

  const detail = event.data?.bounce?.message ?? null;
  await db
    .prepare(
      "UPDATE email_log SET status = ?, status_at = ?, status_detail = ? WHERE id = ?",
    )
    .bind(status, event.created_at ?? dbTime(now), detail, row.id)
    .run();

  if (status === "bounced" && row.status !== "bounced") {
    if (row.rsvpId) await tellPairOfBounce(deps, row.rsvpId, row.to);
    else if ((INVITATION_KINDS as readonly string[]).includes(row.kind))
      await tellInviterOfBounce(deps, row.to);
  }
  return status;
}

/** Tells a gathering's Pair that a guest's email bounced, if it's still to come. */
async function tellPairOfBounce(deps: Deps, rsvpId: number, to: string) {
  const g = await deps.db
    .prepare(
      `SELECT p.name, g.id AS gatheringId, g.starts_at AS startsAt, c.timezone,
              c.slug, c.name AS circleName,
              (SELECT group_concat(m.email) FROM circle_members m
                WHERE m.circle_id = c.id AND m.role = 'pair') AS pairEmails
         FROM rsvps r JOIN people p ON p.id = r.person_id
         JOIN gatherings g ON g.id = r.gathering_id
         JOIN circles c ON c.id = g.circle_id
        WHERE r.id = ? AND r.status = 'confirmed' AND g.status = 'open'
          AND g.starts_at > ?`,
    )
    .bind(rsvpId, dbTime(deps.now))
    .first<{
      name: string;
      gatheringId: string;
      startsAt: string;
      timezone: string;
      slug: string;
      circleName: string;
      pairEmails: string | null;
    }>();
  if (!g?.pairEmails) return;
  const when = describeLocal(g.startsAt, g.timezone);
  const email = render({
    subject: `${g.name}'s emails aren't arriving`,
    heading: `We can't reach ${g.name}`,
    blocks: [
      {
        p: `Our emails to ${g.name} (${to}) are bouncing, so they may not get the location for ${when}.`,
      },
      {
        p: "If you can, reach them another way, or check the address with them.",
      },
      {
        button: "Open your roster",
        url: `${deps.siteUrl}/circle/${g.slug}/${g.gatheringId}`,
      },
    ],
  });
  for (const pair of g.pairEmails.split(",")) {
    await deliver(deps, "pair_bounce", { to: pair, ...email }, null);
  }
}

/**
 * Tells whoever invited someone to a Circle's team that the invitation
 * bounced, while that person still hasn't signed in, with the Circle's Team
 * page, where it can be corrected or sent again.
 */
async function tellInviterOfBounce(deps: Deps, to: string) {
  const { results } = await deps.db
    .prepare(
      `SELECT DISTINCT m.invited_by AS inviter, c.name, c.slug
         FROM circle_members m JOIN circles c ON c.id = m.circle_id
        WHERE m.email = ? AND m.accepted_at IS NULL
          AND m.invited_by IS NOT NULL AND m.invited_by != m.email`,
    )
    .bind(to)
    .all<{ inviter: string; name: string; slug: string }>();
  for (const r of results) {
    const email = render({
      subject: `Your invitation to ${to} didn't arrive`,
      heading: "That invitation didn't arrive",
      blocks: [
        {
          p: `Your invitation for ${to} to sign in to ${r.name} bounced, so they can't sign in yet. The address may have a typo, or be one they no longer use.`,
        },
        { p: "You can correct it, or send it again, on its Team page." },
        {
          button: "Open its Team page",
          url: `${deps.siteUrl}/circle/${r.slug}/team`,
        },
      ],
    });
    await deliver(
      deps,
      "invite_bounce",
      { to: r.inviter, replyTo: deps.concernEmail, ...email },
      null,
    );
  }
}
