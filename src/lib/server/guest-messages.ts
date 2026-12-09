// The Pair writing to everyone at a date (Message guests on a date's page).

import { dayOf, dbTime } from "../time";
import { audit, problem, type Problem } from "./audit";
import { render } from "./email-layout";
import { deliver, type Deps } from "./places";
import {
  gatheringOfCircle,
  roster,
  type Circle,
  type Guest,
} from "./workspace";

/** How many messages a Pair can send about one date in a day. */
export const MESSAGES_PER_DAY = 3;
/** The gap between sends, to stay inside Resend's rate limit. */
const SEND_GAP_MS = 300;

export type GuestMessage = {
  subject: string;
  message: string;
  /** Send to the waitlist too, not only those with a chair. */
  includeWaitlist: boolean;
};

/**
 * Who a message about a date goes to: those with a chair (after the evening,
 * not anyone marked as not having come), and the waitlist if asked. Only
 * people with an email; newcomers still waiting for a yes aren't included.
 */
export function messageRecipients(guests: Guest[], includeWaitlist: boolean) {
  return guests.filter(
    (guest) =>
      guest.email &&
      ((guest.status === "confirmed" && guest.attended !== 0) ||
        (includeWaitlist && guest.status === "waitlist")),
  );
}

/**
 * The Pair writes to everyone at a date, e.g. "bring a dish" or "thank you
 * for coming". Each guest gets their own email in the site's look (nobody sees
 * anyone else's address), greeted by name, with replies going to the Pair
 * member who sent it. Sent one after another, after the page has answered.
 */
export async function messageGuests(
  deps: Deps,
  circle: Circle,
  gatheringId: string,
  input: GuestMessage,
  actor: string,
): Promise<{ ok: true; sent: number } | Problem> {
  const { db } = deps;
  const subject = input.subject.trim();
  const message = input.message.trim().replace(/\r\n/g, "\n");
  if (!subject || subject.length > 120)
    return problem("Please give a subject, up to 120 characters.");
  if (!message || message.length > 5000)
    return problem("Please write a message, up to 5,000 characters.");

  const g = await gatheringOfCircle(db, circle, gatheringId);
  if (!g || g.status === "cancelled")
    return problem("That date isn't going ahead, so there's nobody to tell.");

  const since = dbTime(new Date(deps.now.getTime() - 86_400_000));
  const recent = await db
    .prepare(
      `SELECT COUNT(*) AS n FROM audit_log
        WHERE action = 'guests.messaged' AND subject = ? AND created_at > ?`,
    )
    .bind(gatheringId, since)
    .first<{ n: number }>();
  if ((recent?.n ?? 0) >= MESSAGES_PER_DAY) {
    return problem(
      `You've sent ${MESSAGES_PER_DAY} messages about this date today. Please wait until tomorrow, or reply to guests directly.`,
    );
  }

  const recipients = messageRecipients(
    await roster(db, circle, gatheringId),
    input.includeWaitlist,
  );
  if (!recipients.length) return problem("Nobody with an email to send to.");

  const day = dayOf(g.when);
  const paragraphs = message
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);
  const emails = recipients.map((guest) => ({
    rsvpId: guest.rsvpId,
    email: {
      to: guest.email!,
      replyTo: actor,
      ...render({
        personal: true,
        subject,
        preheader: paragraphs[0]!.slice(0, 120),
        heading: subject,
        blocks: [
          { p: `Hi ${guest.name.split(" ")[0]},` },
          ...paragraphs.map((p) => ({ p })),
          {
            small: `From ${circle.pairNames}, your hosts at ${circle.name} on ${day}. Reply to this email to reach them.`,
          },
        ],
      }),
    },
  }));
  deps.later(
    (async () => {
      for (const [i, { rsvpId, email }] of emails.entries()) {
        if (i > 0) await new Promise((r) => setTimeout(r, SEND_GAP_MS));
        await deliver(deps, "pair_message", email, rsvpId);
      }
    })(),
  );
  await audit(db, actor, "guests.messaged", circle.id, gatheringId, {
    subject,
    sent: emails.length,
    includeWaitlist: input.includeWaitlist,
  });
  return { ok: true, sent: emails.length };
}
