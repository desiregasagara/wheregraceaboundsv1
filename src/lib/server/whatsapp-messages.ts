// The messages a Pair can send a guest on WhatsApp ("Send on WhatsApp" on the
// gathering's page): the same words as the emails, in HQ's wording, as links
// that open WhatsApp with them written (../whatsapp.ts). Before the evening:
// their seat, the location, a change of place; after it: thank you.

import { whatsappLink, whatsappNumber } from "../whatsapp";
import { addressEmail, seatedEmail, thanksEmail } from "./guest-emails";
import {
  gatheringDetails,
  placeEmailData,
  wordingFor,
  type Deps,
} from "./places";
import type { Circle } from "./workspace";

type WhatsappMessage = { label: string; url: string };

export async function whatsappMessages(
  deps: Deps,
  circle: Circle,
  gatheringId: string,
  guests: {
    rsvpId: number;
    personId: number;
    name: string;
    phone: string | null;
    attended: number | null;
  }[],
  photosUrl: string | null,
): Promise<Map<number, WhatsappMessage[]>> {
  const found = new Map<number, WhatsappMessage[]>();
  const reachable = guests.flatMap((g) => {
    const number = g.phone ? whatsappNumber(g.phone, circle.country) : null;
    return number ? [{ ...g, number }] : [];
  });
  if (!reachable.length) return found;

  const { db, now } = deps;
  const g = await gatheringDetails(db, gatheringId);
  if (!g) return found;
  const [w, place, versions] = await Promise.all([
    wordingFor(deps),
    db
      .prepare(
        `SELECT CASE WHEN g.location_id IS NOT NULL THEN l.address ELSE dl.address END AS address,
                CASE WHEN g.location_id IS NOT NULL THEN l.arrival_notes ELSE dl.arrival_notes END
                  AS arrivalNotes
           FROM gatherings g
           LEFT JOIN locations l ON l.id = g.location_id
           LEFT JOIN locations dl ON dl.circle_id = g.circle_id AND dl.is_default = 1
                                  AND dl.archived_at IS NULL
          WHERE g.id = ?`,
      )
      .bind(gatheringId)
      .first<{ address: string | null; arrivalNotes: string | null }>(),
    db
      .prepare("SELECT id, link_version AS v FROM rsvps WHERE gathering_id = ?")
      .bind(gatheringId)
      .all<{ id: number; v: number }>(),
  ]);
  const version = new Map(versions.results.map((r) => [r.id, r.v]));
  const started = new Date(g.startsAt) <= now;

  for (const guest of reachable) {
    const data = await placeEmailData(
      deps,
      { ...guest, linkVersion: version.get(guest.rsvpId) ?? 1 },
      g,
    );
    const texts: [string, string][] = [];
    if (!started) {
      texts.push(["Their seat", seatedEmail(data, w).text]);
      if (place?.address?.trim()) {
        const where = {
          ...data,
          address: place.address,
          arrivalNotes: place.arrivalNotes,
          pairPhone: circle.pairPhone,
        };
        texts.push(
          ["The location", addressEmail(where, w).text],
          ["A change of place", addressEmail(where, w, true).text],
        );
      }
    } else if (guest.attended !== 0) {
      texts.push([
        "Thank you for coming",
        thanksEmail(
          {
            ...data,
            photosUrl,
            againUrl: `${deps.siteUrl}/c/${circle.slug}`,
            sentAt: now,
          },
          w,
        ).text,
      ]);
    }
    found.set(
      guest.rsvpId,
      texts.map(([label, text]) => ({
        label,
        url: whatsappLink(guest.number, text),
      })),
    );
  }
  return found;
}
