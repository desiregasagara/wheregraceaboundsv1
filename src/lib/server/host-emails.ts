// Hosts: the person whose home a location is. They never sign in or manage
// anything; the Pair does. On the night they hold the door and physical
// safety (the Shepherding & Safety Guide's "Host"). They get three short
// emails about each date at their home, sent by the hourly job:
//
// 1. When a date there is set: what and when, their part on the night, and
//    one "Looks good" tap.
// 2. Two days before (with the guests' address email): how many are coming,
//    first names only, who's new or a regular, and a reminder of their part.
// 3. The morning after: thank you, and "happy to host again" or "ready for a
//    rest", which the Pair sees.
//
// Taps go through signed links and a confirm page (host.astro), so email
// scanners opening links can't answer for them.

import { EMAIL_WORDING, type EmailWording } from "../email-wording";
import { fill } from "../rsvp-wording";
import { dayOf, dbTime, describeLocal } from "../time";
import { ADDRESS_HOURS_BEFORE } from "./address-emails";
import { render, type Block } from "./email-layout";
import { hostToken, type HostAction } from "./links";
import { deliver, wordingFor, type Deps } from "./places";
import { circleBySlug, roster } from "./workspace";

const paragraphs = (template: string, values: Record<string, string>) =>
  fill(template, values)
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p): Block => ({ p }));

const valuesFor = (d: {
  hostName: string;
  startsAt: string;
  timeZone: string;
  pairNames: string;
}) => {
  const when = describeLocal(d.startsAt, d.timeZone);
  return {
    name: d.hostName.trim().split(/\s+/)[0] ?? d.hostName,
    when,
    date: dayOf(when),
    weekday: dayOf(when).split(" ")[0]!,
    pairNames: d.pairNames,
  };
};

type HostEmailData = {
  hostName: string;
  startsAt: string;
  timeZone: string;
  pairNames: string;
};

/** 1. A date at their home is set. */
export function hostDateEmail(
  d: HostEmailData & { chairs: number; okUrl: string },
  w: EmailWording = EMAIL_WORDING,
) {
  const v = { ...valuesFor(d), chairs: String(d.chairs) };
  return render({
    subject: fill(w.hostDateSubject, v),
    preheader: `${v.when}, and your part on the night.`,
    heading: fill(w.hostDateHeading, v),
    blocks: [
      { p: `Hi ${v.name},` },
      ...paragraphs(w.hostDateMessage, v),
      { button: "Looks good", url: d.okUrl },
      { signOff: "With love,", by: w.signature },
    ],
  });
}

/** 2. Two days before: who's coming, first names only. */
export function hostBriefEmail(
  d: HostEmailData & {
    firstNames: string[];
    firstTimers: number;
    regulars: number;
    pairPhone: string | null;
  },
  w: EmailWording = EMAIL_WORDING,
) {
  const n = d.firstNames.length;
  const v = {
    ...valuesFor(d),
    guests: `${n} ${n === 1 ? "person is" : "people are"}`,
  };
  const mix = [
    d.firstTimers && `${d.firstTimers} for the first time`,
    d.regulars && `${d.regulars} ${d.regulars === 1 ? "regular" : "regulars"}`,
  ].filter(Boolean);
  return render({
    subject: fill(w.hostBriefSubject, v),
    preheader: `${v.guests} coming.`,
    heading: fill(w.hostBriefHeading, v),
    blocks: [
      { p: `Hi ${v.name},` },
      ...paragraphs(w.hostBriefMessage, v),
      { lines: n ? d.firstNames : ["Nobody yet."] },
      ...(mix.length ? [{ p: `${mix.join(", ")}.` }] : []),
      ...(d.pairPhone
        ? [
            {
              small: `On the night, guests call ${d.pairNames} (${d.pairPhone}), not you.`,
            },
          ]
        : []),
      { signOff: "With love,", by: w.signature },
    ],
  });
}

/** 3. The morning after: thank you, and hosting again or resting. */
export function hostThanksEmail(
  d: HostEmailData & { againUrl: string; restUrl: string },
  w: EmailWording = EMAIL_WORDING,
) {
  const v = valuesFor(d);
  return render({
    subject: fill(w.hostThanksSubject, v),
    heading: fill(w.hostThanksHeading, v),
    blocks: [
      { p: `Hi ${v.name},` },
      ...paragraphs(w.hostThanksMessage, v),
      { link: "Happy to host again", url: d.againUrl },
      { link: "Ready for a rest for now", url: d.restUrl },
      { signOff: "With love,", by: w.signature },
    ],
  });
}

/** Gatherings with a host: the location chosen, or else the usual one's. */
const hosted = `SELECT g.id, g.starts_at AS startsAt, g.capacity, c.slug, c.timezone,
         c.pair_names AS pairNames, c.pair_phone AS pairPhone,
         COALESCE(l.host_name, dl.host_name) AS hostName,
         COALESCE(l.host_email, dl.host_email) AS hostEmail
    FROM gatherings g JOIN circles c ON c.id = g.circle_id
    LEFT JOIN locations l ON l.id = g.location_id AND l.archived_at IS NULL
    LEFT JOIN locations dl ON g.location_id IS NULL AND dl.circle_id = g.circle_id
                          AND dl.is_default = 1 AND dl.archived_at IS NULL`;

type Hosted = {
  id: string;
  startsAt: string;
  capacity: number;
  slug: string;
  timezone: string;
  pairNames: string;
  pairPhone: string | null;
  hostName: string;
  hostEmail: string;
};

const hours = (now: Date, h: number) =>
  dbTime(new Date(now.getTime() + h * 3_600_000));

/** Marks one email as sent; false if another run already did. */
async function claim(db: D1Database, column: string, id: string, now: Date) {
  const { meta } = await db
    .prepare(
      `UPDATE gatherings SET ${column} = ? WHERE id = ? AND ${column} IS NULL`,
    )
    .bind(dbTime(now), id)
    .run();
  return Boolean(meta.changes);
}

const link = async (deps: Deps, id: string, action: HostAction) =>
  `${deps.siteUrl}/host?t=${await hostToken(deps.linkSecret, id, action)}`;

/** 1. Tells hosts about dates set at their home. Returns how many. */
export async function sendHostDateEmails(deps: Deps): Promise<number> {
  const { db, now } = deps;
  const { results } = await db
    .prepare(
      `${hosted}
        WHERE g.status = 'open' AND g.starts_at > ?1 AND g.host_note_sent_at IS NULL
          AND COALESCE(l.host_email, dl.host_email) IS NOT NULL
          AND c.status != 'paused'`,
    )
    .bind(hours(now, ADDRESS_HOURS_BEFORE))
    .all<Hosted>();
  const w = await wordingFor(deps);
  let sent = 0;
  for (const g of results) {
    if (!(await claim(db, "host_note_sent_at", g.id, now))) continue;
    const email = hostDateEmail(
      {
        ...g,
        timeZone: g.timezone,
        chairs: g.capacity,
        okUrl: await link(deps, g.id, "ok"),
      },
      w,
    );
    await deliver(deps, "host_date", { to: g.hostEmail, ...email }, null);
    sent++;
  }
  return sent;
}

/** 2. Briefs hosts two days before. Returns how many. */
export async function sendHostBriefs(deps: Deps): Promise<number> {
  const { db, now } = deps;
  const { results } = await db
    .prepare(
      `${hosted}
        WHERE g.status IN ('open', 'closed') AND g.starts_at > ?1 AND g.starts_at <= ?2
          AND g.host_brief_sent_at IS NULL
          AND COALESCE(l.host_email, dl.host_email) IS NOT NULL
          AND c.status != 'paused'`,
    )
    .bind(dbTime(now), hours(now, ADDRESS_HOURS_BEFORE))
    .all<Hosted>();
  const w = await wordingFor(deps);
  let sent = 0;
  for (const g of results) {
    if (!(await claim(db, "host_brief_sent_at", g.id, now))) continue;
    const circle = (await circleBySlug(db, g.slug))!;
    const coming = (await roster(db, circle, g.id)).filter(
      (guest) => guest.status === "confirmed",
    );
    const email = hostBriefEmail(
      {
        ...g,
        timeZone: g.timezone,
        firstNames: coming.map((guest) => guest.name.trim().split(/\s+/)[0]!),
        firstTimers: coming.filter((guest) => guest.badge === "first time")
          .length,
        regulars: coming.filter((guest) => guest.badge === "regular").length,
      },
      w,
    );
    await deliver(deps, "host_brief", { to: g.hostEmail, ...email }, null);
    sent++;
  }
  return sent;
}

/** 3. Thanks hosts the morning after. Returns how many. */
export async function sendHostThanks(deps: Deps): Promise<number> {
  const { db, now } = deps;
  // Once the evening is completed (the next morning), within a few days.
  const { results } = await db
    .prepare(
      `${hosted}
        WHERE g.status = 'completed' AND g.starts_at > ?1 AND g.host_thanks_sent_at IS NULL
          AND COALESCE(l.host_email, dl.host_email) IS NOT NULL`,
    )
    .bind(hours(now, -4 * 24))
    .all<Hosted>();
  const w = await wordingFor(deps);
  let sent = 0;
  for (const g of results) {
    if (!(await claim(db, "host_thanks_sent_at", g.id, now))) continue;
    const email = hostThanksEmail(
      {
        ...g,
        timeZone: g.timezone,
        againUrl: await link(deps, g.id, "again"),
        restUrl: await link(deps, g.id, "rest"),
      },
      w,
    );
    await deliver(deps, "host_thanks", { to: g.hostEmail, ...email }, null);
    sent++;
  }
  return sent;
}

/** Records a host's tap: "Looks good", or hosting again or resting. */
export async function recordHostAnswer(
  db: D1Database,
  gatheringId: string,
  action: HostAction,
  now: Date,
): Promise<boolean> {
  const { meta } = await db
    .prepare(
      action === "ok"
        ? "UPDATE gatherings SET host_ok_at = ?2 WHERE id = ?1"
        : "UPDATE gatherings SET host_answer = ?3, host_answer_at = ?2 WHERE id = ?1",
    )
    .bind(gatheringId, dbTime(now), ...(action === "ok" ? [] : [action]))
    .run();
  return Boolean(meta.changes);
}
