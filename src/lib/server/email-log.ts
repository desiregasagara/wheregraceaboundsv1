// The record of every email the site sends, for HQ's email log
// (/admin/emails): who it went to, what kind it was, whether it was sent, and
// for a while what it said. Every sender writes here through logEmail, so the
// log is complete and the rules about keeping content live in one place.

import { dbTime } from "../time";
import type { Email } from "./email";

/** How long an email's content is kept, in days. */
export const KEEP_DAYS = {
  /** Address emails hold the private address: kept at most 6 months. */
  address: 183,
  /** Everything else. */
  other: 30,
} as const;

/** Kinds whose content is never kept: their links would sign someone in. */
const NEVER_KEPT = new Set(["sign_in"]);

export type LogEntry = {
  kind: string;
  email: Pick<Email, "to" | "subject" | "text"> & { html?: string | undefined };
  rsvpId?: number | null;
  /** Resend's id, if it was sent. */
  providerId?: string | null;
  /** Why it failed, if it did. */
  error?: string | null;
};

/** Keeps the content until (UTC), or null if it isn't kept at all. */
export function contentUntil(kind: string, now: Date): string | null {
  if (NEVER_KEPT.has(kind)) return null;
  const days = kind === "address" ? KEEP_DAYS.address : KEEP_DAYS.other;
  return dbTime(new Date(now.getTime() + days * 86_400_000));
}

/** The statement recording one email (so it can join a batch). */
export function logStatement(db: D1Database, entry: LogEntry, now: Date) {
  const until = contentUntil(entry.kind, now);
  return db
    .prepare(
      `INSERT INTO email_log (rsvp_id, kind, to_email, provider_id, error,
                              subject, html, text, content_until)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      entry.rsvpId ?? null,
      entry.kind,
      entry.email.to,
      entry.providerId ?? null,
      entry.error ?? null,
      entry.email.subject,
      until ? (entry.email.html ?? null) : null,
      until ? entry.email.text : null,
      until,
    );
}

export async function logEmail(db: D1Database, entry: LogEntry, now: Date) {
  await logStatement(db, entry, now).run();
}

/** Removes content past its time, keeping who, what and when. */
export async function forgetOldContent(db: D1Database, now: Date) {
  const { meta } = await db
    .prepare(
      `UPDATE email_log SET html = NULL, text = NULL, content_until = NULL
        WHERE content_until IS NOT NULL AND content_until <= ?`,
    )
    .bind(dbTime(now))
    .run();
  return meta.changes ?? 0;
}

export type LoggedEmail = {
  id: number;
  kind: string;
  to: string;
  subject: string | null;
  sent: boolean;
  error: string | null;
  /** From Resend: delivered, delayed, bounced or complained (spam). */
  status: string | null;
  statusAt: string | null;
  statusDetail: string | null;
  createdAt: string;
  circleName: string | null;
  circleSlug: string | null;
  gatheringId: string | null;
};

export type EmailFilter = {
  /** Part of the recipient's address. */
  to?: string;
  kind?: string;
  status?: "failed" | "bounced" | "";
  /** Newest first, a page at a time. */
  before?: number | null;
};

export const PAGE_SIZE = 50;

const columns = `e.id, e.kind, e.to_email AS "to", e.subject, e.error IS NULL AS sent,
  e.error, e.status, e.status_at AS statusAt, e.status_detail AS statusDetail,
  e.created_at AS createdAt, c.name AS circleName, c.slug AS circleSlug,
  g.id AS gatheringId`;
const joins = `email_log e
  LEFT JOIN rsvps r ON r.id = e.rsvp_id
  LEFT JOIN gatherings g ON g.id = r.gathering_id
  LEFT JOIN circles c ON c.id = g.circle_id`;

/** The log, newest first, filtered by recipient, kind or status. */
export async function listEmails(
  db: D1Database,
  filter: EmailFilter,
): Promise<LoggedEmail[]> {
  const to = filter.to?.trim().toLowerCase() || null;
  const { results } = await db
    .prepare(
      `SELECT ${columns} FROM ${joins}
        WHERE (?1 IS NULL OR instr(lower(e.to_email), ?1) > 0)
          AND (?2 IS NULL OR e.kind = ?2)
          AND (?3 IS NULL OR (?3 = 'failed' AND e.error IS NOT NULL)
               OR (?3 = 'bounced' AND e.status IN ('bounced', 'complained')))
          AND (?4 IS NULL OR e.id < ?4)
        ORDER BY e.id DESC LIMIT ?5`,
    )
    .bind(
      to,
      filter.kind || null,
      filter.status || null,
      filter.before ?? null,
      PAGE_SIZE,
    )
    .all<LoggedEmail>();
  return results.map((e) => ({ ...e, sent: Boolean(e.sent) }));
}

/** The kinds of email in the log, for the filter. */
export async function emailKinds(db: D1Database): Promise<string[]> {
  const { results } = await db
    .prepare("SELECT DISTINCT kind FROM email_log ORDER BY kind")
    .all<{ kind: string }>();
  return results.map((r) => r.kind);
}

/** What an email's status says, in words: "Failed", "Bounced", ... */
export function statusLabel(e: Pick<LoggedEmail, "sent" | "status">) {
  if (!e.sent) return "Failed";
  return (
    {
      delivered: "Delivered",
      delayed: "Delayed",
      bounced: "Bounced",
      complained: "Marked as spam",
    }[e.status ?? ""] ?? "Sent"
  );
}

/** Whether an email's status needs attention. */
export const isProblem = (e: Pick<LoggedEmail, "sent" | "status">) =>
  !e.sent || e.status === "bounced" || e.status === "complained";

/** One email, with its content if it's still kept. */
export async function emailById(db: D1Database, id: number) {
  return db
    .prepare(
      `SELECT ${columns}, e.html, e.text, e.content_until AS contentUntil,
              e.provider_id AS providerId, e.rsvp_id AS rsvpId
         FROM ${joins} WHERE e.id = ?`,
    )
    .bind(id)
    .first<
      LoggedEmail & {
        html: string | null;
        text: string | null;
        contentUntil: string | null;
        providerId: string | null;
        rsvpId: number | null;
      }
    >();
}
