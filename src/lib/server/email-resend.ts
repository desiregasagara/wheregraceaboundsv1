// HQ's "Resend" on an email in the log. Most emails are sent again as they
// were. An address email is sent again through the address email itself, so
// the guest gets the location as it is now (and only while it's due).
import { dbTime } from "../time";
import { problem, type Problem } from "./audit";
import { emailById } from "./email-log";
import {
  deliver,
  sendAddressesSoon,
  withinAddressWindow,
  type Deps,
} from "./places";

export async function resendEmail(
  deps: Deps,
  id: number,
): Promise<{ ok: true; note: string } | Problem> {
  const e = await emailById(deps.db, id);
  if (!e) return problem("That email isn't in the log.");

  if (e.kind === "address" || e.kind === "address_changed") {
    const place = await deps.db
      .prepare(
        `SELECT g.starts_at AS startsAt FROM rsvps r
           JOIN gatherings g ON g.id = r.gathering_id
          WHERE r.id = ? AND r.status = 'confirmed' AND g.status = 'open'
            AND g.starts_at > ?`,
      )
      .bind(e.rsvpId, dbTime(deps.now))
      .first<{ startsAt: string }>();
    if (!place)
      return problem(
        "That gathering has happened, or they no longer have a place.",
      );
    if (!withinAddressWindow(deps, place.startsAt))
      return problem(
        "It isn't due yet: the address goes out by itself two days before.",
      );
    await deps.db
      .prepare("UPDATE rsvps SET address_sent_at = NULL WHERE id = ?")
      .bind(e.rsvpId)
      .run();
    sendAddressesSoon(deps);
    return { ok: true, note: "The address is being sent again, as it is now." };
  }

  if (!e.html && !e.text) {
    return problem(
      e.kind === "sign_in"
        ? "Sign-in emails aren't kept, so they can't be sent again. They can sign in again instead."
        : "What it said is no longer kept, so it can't be sent again.",
    );
  }
  deps.later(
    deliver(
      deps,
      e.kind,
      {
        to: e.to,
        subject: e.subject ?? "",
        text: e.text ?? "",
        ...(e.html && { html: e.html }),
      },
      e.rsvpId,
    ),
  );
  return { ok: true, note: "Sent again. It's at the top of the log." };
}
