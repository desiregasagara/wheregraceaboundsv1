// What happens when someone asks for a place, or cancels one: the seating
// rules (seats.ts) plus the emails that go with them. Used by the homepage form
// (/api/rsvp), share links (/c/<slug>), friend links (/g/<gathering>) and
// /cancel.
//
// Emails are handed to `later`, which on Cloudflare runs them just after the
// page has replied, so nobody waits for them. A failed email is logged in
// email_log and never undoes the place; the address email is also retried by
// the hourly job.

import { cityKey } from "../city";
import { dbTime, describeLocal, describeLocalDate } from "../time";
import { sendAddressEmails, ADDRESS_HOURS_BEFORE } from "./address-emails";
import { looksLikeEmail } from "./auth";
import type { Email } from "./email";
import { logEmail } from "./email-log";
import {
  interestEmail,
  updatesEmail,
  pairApprovalEmail,
  pairCancellationEmail,
  pendingEmail,
  promotedEmail,
  seatedEmail,
  waitlistedEmail,
  type PlaceEmailData,
} from "./guest-emails";
import {
  cancelToken,
  friendToken,
  readCancelToken,
  readFriendToken,
  updatesToken,
} from "./links";
import {
  cancelByToken,
  gatheringForPerson,
  nextGatheringOfCircle,
  seat,
  upsertPerson,
  type GuestEmails,
  type Source,
  ALL_EMAILS,
  KEPT_UNTIL_HOURS,
  fillFromWaitlist,
} from "./seats";
import { currentPersonId } from "./people-merge";
import { EMAIL_WORDING, type EmailWording } from "../email-wording";
import { calendarLinks } from "../calendar";
import { pairEmailsOf } from "./sql";

export type Deps = {
  db: D1Database;
  send: (email: Email, idempotencyKey?: string) => Promise<string | null>;
  linkSecret: string;
  /** e.g. "https://www.wheregraceabounds.com" */
  siteUrl: string;
  concernEmail: string;
  now: Date;
  /** Runs work after the reply (Cloudflare's waitUntil). */
  later: (work: Promise<unknown>) => void;
  /** HQ's email wording from Sanity; without it, the standard wording. */
  loadWording?: () => Promise<EmailWording>;
  /**
   * The mailing list is joined through our own email (Kit's API key is set):
   * a guest who ticked "updates" gets a link in their email, and Kit sends
   * nothing of its own.
   */
  updatesByEmail?: boolean;
};

/** The "yes, send me updates" link for someone who asked for updates, if used. */
async function updatesUrlFor(deps: Deps, personId: number, asked: boolean) {
  if (!asked || !deps.updatesByEmail) return undefined;
  return `${deps.siteUrl}/updates?t=${await updatesToken(deps.linkSecret, personId)}`;
}

/**
 * Someone ticked "updates" but gets no other email (they already have a
 * place, or hold their two dates): sends the confirm link on its own, so Kit
 * never sends its own confirm-your-email message.
 */
function sendUpdatesOnly(
  deps: Deps,
  request: PlaceRequest,
  personId: number,
  name: string,
) {
  if (!request.keepPosted || !deps.updatesByEmail) return;
  deps.later(
    (async () =>
      deliver(
        deps,
        "updates",
        {
          to: request.email.trim().toLowerCase(),
          ...updatesEmail(
            {
              name,
              updatesUrl: (await updatesUrlFor(deps, personId, true))!,
              concernEmail: deps.concernEmail,
            },
            await wordingFor(deps),
          ),
        },
        null,
      ))(),
  );
}

/** The email wording to use: HQ's from Sanity, or the standard wording. */
export const wordingFor = async (deps: Pick<Deps, "loadWording">) =>
  (await deps.loadWording?.()) ?? EMAIL_WORDING;

export type Via =
  /**
   * The homepage: anywhere in their city (shuffled between its Circles).
   * Country is an ISO code; it defaults to the site's (GB).
   */
  | {
      kind: "city";
      city: string;
      country?: string;
      /** The evening they chose (e.g. "2027-01-08"); empty for the soonest. */
      night?: string;
    }
  /** A Circle's share link; gatheringId is the date they chose, if any. */
  | { kind: "circle"; slug: string; gatheringId?: string }
  /**
   * A friend's link, for the gathering it was sent for. If that has happened
   * already, `instead` is the same Circle's next gathering.
   */
  | { kind: "friend"; gatheringId: string; token: string; instead?: string }
  /**
   * The Pair seats someone they invited ("Seat a guest"), choosing which
   * emails they get (all, unless said: the Pair may tell them themselves).
   */
  | {
      kind: "pair";
      gatheringId: string;
      pastCapacity?: boolean;
      emails?: GuestEmails;
    };

export type PlaceRequest = {
  name: string;
  email: string;
  phone?: string | undefined;
  via: Via;
  /** They ticked "send me the occasional update" (the homepage form). */
  keepPosted?: boolean;
};

export type GatheringSummary = {
  id: string;
  startsAt: string;
  /** e.g. "Friday 11 December, 7pm", in the Circle's time zone. */
  when: string;
  /** e.g. "Friday 11 December". */
  date: string;
  /** Where in the city, shown publicly, e.g. "Romsey", if the Circle has one. */
  area: string | null;
  /** The area, or else the city: "in Romsey", "in Cambridge". */
  where: string;
  circleName: string;
  city: string;
  pairNames: string;
};

export type PlaceOutcome =
  | {
      outcome: "seated" | "waitlisted" | "pending" | "already";
      gathering: GatheringSummary;
    }
  | { outcome: "interest"; city: string }
  /** The gathering isn't taking sign-ups (or the link is for one that's over). */
  | { outcome: "closed" }
  /** The Pair tried to seat someone in a full room: they're asked first. */
  | { outcome: "full"; seated: number; capacity: number }
  /** They already hold MAX_FUTURE_PLACES dates, e.g. "Friday 8 January". */
  | { outcome: "limit"; dates: string[] }
  | { outcome: "invalid"; problem: "name" | "email" | "city" | "link" };

type Details = GatheringSummary & {
  timeZone: string;
  pairEmails: string[];
};

/** A gathering with what emails and pages need to describe it. */
export async function gatheringDetails(
  db: D1Database,
  gatheringId: string,
): Promise<Details | null> {
  const row = await db
    .prepare(
      `SELECT g.id, g.starts_at AS startsAt, c.timezone AS timeZone,
              c.name AS circleName, c.city, c.pair_names AS pairNames, c.area,
              ${pairEmailsOf()} AS pairEmails
         FROM gatherings g JOIN circles c ON c.id = g.circle_id
        WHERE g.id = ?`,
    )
    .bind(gatheringId)
    .first<
      Omit<Details, "when" | "date" | "where" | "pairEmails"> & {
        pairEmails: string | null;
      }
    >();
  if (!row) return null;
  return {
    ...row,
    when: describeLocal(row.startsAt, row.timeZone),
    date: describeLocalDate(row.startsAt, row.timeZone),
    where: row.area?.trim() || row.city,
    pairEmails: row.pairEmails ? row.pairEmails.split(",") : [],
  };
}

/** A full room, for the Pair to be asked before seating someone past it. */
async function roomFull(
  db: D1Database,
  gatheringId: string,
): Promise<{ outcome: "full"; seated: number; capacity: number } | null> {
  const room = await db
    .prepare(
      `SELECT g.capacity,
              (SELECT COUNT(*) FROM rsvps r WHERE r.gathering_id = g.id AND r.status = 'confirmed') AS seated
         FROM gatherings g WHERE g.id = ?`,
    )
    .bind(gatheringId)
    .first<{ capacity: number; seated: number }>();
  return room && room.seated >= room.capacity
    ? { outcome: "full", seated: room.seated, capacity: room.capacity }
    : null;
}

/**
 * The Pair seats someone who gave no email ("Seat a guest" with only a name,
 * and perhaps a phone): the site emails them nothing, and the Pair can send
 * them the same words on WhatsApp (whatsapp.ts). `personId`: someone already
 * on record, if the Pair said it's them (people-merge.ts).
 */
export async function seatWithoutEmail(
  deps: Deps,
  input: {
    gatheringId: string;
    name: string;
    phone: string;
    personId: number | null;
    pastCapacity: boolean;
  },
): Promise<
  | {
      outcome: "seated" | "waitlisted" | "pending" | "already" | "closed";
      personId: number;
    }
  | { outcome: "full"; seated: number; capacity: number }
  | { outcome: "invalid" }
> {
  const { db, now } = deps;
  const name = input.name.trim().replace(/\s+/g, " ");
  const phone = input.phone.trim().slice(0, 30) || null;
  if (!name || name.length > 80) return { outcome: "invalid" };
  if (!input.pastCapacity) {
    const full = await roomFull(db, input.gatheringId);
    if (full) return full;
  }
  const personId = input.personId
    ? ((
        await db
          .prepare(
            "UPDATE people SET phone = COALESCE(phone, ?2) WHERE id = ?1 RETURNING id",
          )
          .bind(input.personId, phone)
          .first<{ id: number }>()
      )?.id ?? null)
    : (await db
        .prepare("INSERT INTO people (name, phone) VALUES (?, ?) RETURNING id")
        .bind(name, phone)
        .first<{ id: number }>())!.id;
  if (!personId) return { outcome: "invalid" };
  const result = await seat(
    db,
    {
      gatheringId: input.gatheringId,
      personId,
      source: "pair_added",
      pastCapacity: input.pastCapacity,
      emails: { seat: false, updates: false, thanks: false },
    },
    now,
  );
  return { outcome: result.outcome, personId };
}

const summary = ({
  id,
  startsAt,
  when,
  date,
  circleName,
  city,
  area,
  where,
  pairNames,
}: Details): GatheringSummary => ({
  id,
  startsAt,
  when,
  date,
  circleName,
  city,
  area,
  where,
  pairNames,
});

/** Where the homepage's guests are, unless the form says otherwise. */
export const DEFAULT_COUNTRY = "GB";

/** How many upcoming dates someone booking themselves can hold at once. */
const MAX_FUTURE_PLACES = 2;

/** Sends an email and records it; a failure is logged, never thrown. */
export async function deliver(
  deps: Deps,
  kind: string,
  email: Email,
  rsvpId: number | null,
) {
  try {
    const id = await deps.send(
      email,
      rsvpId ? `${kind}-${rsvpId}-${dbTime(deps.now)}` : undefined,
    );
    await logEmail(deps.db, { kind, email, rsvpId, providerId: id }, deps.now);
  } catch (err) {
    console.error(`The "${kind}" email to ${email.to} failed`, err);
    await logEmail(
      deps.db,
      { kind, email, rsvpId, error: String(err) },
      deps.now,
    ).catch(console.error);
  }
}

/**
 * Sends an email after the page has answered (deps.later), written in HQ's
 * current wording (Studio → Email wording), and logs it like deliver.
 */
export function deliverLater(
  deps: Deps,
  kind: string,
  write: (wording: EmailWording) => Email,
  rsvpId: number | null = null,
) {
  deps.later(
    (async () => deliver(deps, kind, write(await wordingFor(deps)), rsvpId))(),
  );
}

/** The links and details every email about someone's place carries. */
export async function placeEmailData(
  deps: Deps,
  place: {
    rsvpId: number;
    linkVersion: number;
    personId: number;
    name: string;
  },
  g: Details,
): Promise<PlaceEmailData> {
  const cancel = await cancelToken(
    deps.linkSecret,
    place.rsvpId,
    place.linkVersion,
  );
  const friend = await friendToken(deps.linkSecret, place.personId, g.id);
  return {
    name: place.name,
    startsAt: g.startsAt,
    timeZone: g.timeZone,
    circleName: g.circleName,
    pairNames: g.pairNames,
    cancelUrl: `${deps.siteUrl}/cancel?t=${cancel}`,
    friendUrl: `${deps.siteUrl}/g/${g.id}?from=${friend}`,
    calendar: calendarLinks(deps.siteUrl, g.id),
    concernEmail: deps.concernEmail,
  };
}

export const withinAddressWindow = (deps: Deps, startsAt: string) =>
  new Date(startsAt).getTime() - deps.now.getTime() <=
  ADDRESS_HOURS_BEFORE * 3_600_000;

/** Sends the address now to anyone due it, rather than at the next hourly run. */
export function sendAddressesSoon(deps: Deps) {
  deps.later(
    sendAddressEmails({
      db: deps.db,
      send: (email, key) => deps.send(email, key),
      linkSecret: deps.linkSecret,
      siteUrl: deps.siteUrl,
      concernEmail: deps.concernEmail,
      now: deps.now,
      ...(deps.loadWording && { loadWording: deps.loadWording }),
    }).catch((err: unknown) =>
      // The hourly job tries again, and tells HQ if it keeps failing.
      console.error("Sending the address straight away failed", err),
    ),
  );
}

function check(request: PlaceRequest): PlaceOutcome | null {
  const name = request.name.trim();
  if (!name || name.length > 80) return { outcome: "invalid", problem: "name" };
  if (!looksLikeEmail(request.email.trim().toLowerCase())) {
    return { outcome: "invalid", problem: "email" };
  }
  if (request.via.kind === "city") {
    const city = request.via.city.trim();
    if (!city || city.length > 80 || !cityKey(city)) {
      return { outcome: "invalid", problem: "city" };
    }
  }
  return null;
}

/** Someone asks for a place: seat them, waitlist them, or note their city. */
export async function requestPlace(
  deps: Deps,
  request: PlaceRequest,
): Promise<PlaceOutcome> {
  const problem = check(request);
  if (problem) return problem;
  const { db, now } = deps;
  const { via } = request;
  const name = request.name.trim().replace(/\s+/g, " ");

  let gatheringId: string | null = null;
  let source: Source;
  let invitedByPersonId: number | null = null;
  let city: string | undefined;
  let country = DEFAULT_COUNTRY;
  let personId: number | null = null;

  if (via.kind === "city") {
    city = via.city.trim();
    country = (via.country || DEFAULT_COUNTRY).toUpperCase();
    source = "public";
    personId = await upsertPerson(
      db,
      { name, email: request.email, phone: request.phone, city },
      now,
    );
    const night = /^\d{4}-\d{2}-\d{2}$/.test(via.night ?? "")
      ? via.night!
      : null;
    // Someone with a place at an upcoming gathering in their city keeps it,
    // rather than also being given a seat at a later one. Booking ahead, a
    // place on another night doesn't count: only one on the night they chose.
    const booked = await db
      .prepare(
        `SELECT g.id FROM rsvps r
           JOIN gatherings g ON g.id = r.gathering_id
           JOIN circles c ON c.id = g.circle_id
          WHERE r.person_id = ? AND r.status IN ('confirmed', 'waitlist', 'pending')
            AND c.country = ? AND c.city_key = ? AND g.status = 'open' AND g.starts_at > ?
            AND (?5 IS NULL OR substr(g.starts_at, 1, 10) = ?5)
          ORDER BY g.starts_at LIMIT 1`,
      )
      .bind(personId, country, cityKey(city), dbTime(now), night)
      .first<{ id: string }>();
    if (booked) {
      const g = (await gatheringDetails(db, booked.id))!;
      sendUpdatesOnly(deps, request, personId, name);
      return { outcome: "already", gathering: summary(g) };
    }
    gatheringId = await gatheringForPerson(
      db,
      { city, country, night, personId },
      now,
    );
  } else if (via.kind === "circle") {
    // The date they chose, if it's one of this Circle's open dates; otherwise
    // its next one.
    const chosen = via.gatheringId
      ? await db
          .prepare(
            `SELECT g.id FROM gatherings g JOIN circles c ON c.id = g.circle_id
              WHERE g.id = ? AND c.slug = ? AND c.status = 'active'
                AND g.status = 'open' AND g.starts_at > ?`,
          )
          .bind(via.gatheringId, via.slug, dbTime(now))
          .first<{ id: string }>()
      : null;
    gatheringId =
      chosen?.id ?? (await nextGatheringOfCircle(db, via.slug, now));
    source = "share_link";
    if (!gatheringId) {
      // No date open yet: note them in the Circle's city.
      const circle = await db
        .prepare(
          "SELECT city, country FROM circles WHERE slug = ? AND status IN ('active', 'resting')",
        )
        .bind(via.slug)
        .first<{ city: string; country: string }>();
      if (!circle) return { outcome: "closed" };
      city = circle.city;
      country = circle.country;
    }
  } else if (via.kind === "pair") {
    gatheringId = via.gatheringId;
    source = "pair_added";
    if (!via.pastCapacity) {
      const full = await roomFull(db, gatheringId);
      if (full) return full;
    }
  } else {
    invitedByPersonId = await readFriendToken(
      deps.linkSecret,
      via.token,
      via.gatheringId,
    );
    if (invitedByPersonId === null)
      return { outcome: "invalid", problem: "link" };
    // A link sent before they were found to be someone else too.
    invitedByPersonId = await currentPersonId(db, invitedByPersonId);
    gatheringId = via.gatheringId;
    if (via.instead && via.instead !== via.gatheringId) {
      // Friends join the same Circle: only another date of the link's Circle.
      const same = await db
        .prepare(
          `SELECT 1 FROM gatherings a JOIN gatherings b ON b.circle_id = a.circle_id
            WHERE a.id = ? AND b.id = ?`,
        )
        .bind(via.gatheringId, via.instead)
        .first();
      if (!same) return { outcome: "invalid", problem: "link" };
      gatheringId = via.instead;
    }
    source = "friend_link";
  }

  personId ??= await upsertPerson(
    db,
    { name, email: request.email, phone: request.phone, city },
    now,
  );

  if (!gatheringId) {
    const place = city!;
    await db
      .prepare(
        `INSERT INTO interest (person_id, city, city_key, country, updated_at) VALUES (?1, ?2, ?3, ?5, ?4)
         ON CONFLICT (person_id) DO UPDATE SET city = ?2, city_key = ?3, country = ?5, updated_at = ?4`,
      )
      .bind(personId, place, cityKey(place), dbTime(now), country)
      .run();
    deps.later(
      deliver(
        deps,
        "interest",
        {
          to: request.email.trim().toLowerCase(),
          ...interestEmail(
            {
              name,
              city: place,
              concernEmail: deps.concernEmail,
              updatesUrl: await updatesUrlFor(
                deps,
                personId,
                request.keepPosted === true,
              ),
            },
            await wordingFor(deps),
          ),
        },
        null,
      ),
    );
    return { outcome: "interest", city: place };
  }

  // Booking themselves, someone can hold a few dates at a time, so chairs
  // stay free for others. Hosts seating someone aren't limited.
  if (via.kind !== "pair") {
    const { results: held } = await db
      .prepare(
        `SELECT g.starts_at AS startsAt, c.timezone FROM rsvps r
           JOIN gatherings g ON g.id = r.gathering_id
           JOIN circles c ON c.id = g.circle_id
          WHERE r.person_id = ? AND r.status IN ('confirmed', 'waitlist', 'pending')
            AND g.status = 'open' AND g.starts_at > ? AND g.id != ?
          ORDER BY g.starts_at`,
      )
      .bind(personId, dbTime(now), gatheringId)
      .all<{ startsAt: string; timezone: string }>();
    if (held.length >= MAX_FUTURE_PLACES) {
      sendUpdatesOnly(deps, request, personId, name);
      return {
        outcome: "limit",
        dates: held.map((h) => describeLocalDate(h.startsAt, h.timezone)),
      };
    }
  }

  const result = await seat(
    db,
    {
      gatheringId,
      personId,
      source,
      pastCapacity: via.kind === "pair" && via.pastCapacity === true,
      emails: via.kind === "pair" ? via.emails : undefined,
      invitedByPersonId:
        invitedByPersonId === personId ? null : invitedByPersonId,
    },
    now,
  );
  if (result.outcome === "closed") return { outcome: "closed" };
  const g = (await gatheringDetails(db, gatheringId))!;
  if (result.outcome === "already") {
    sendUpdatesOnly(deps, request, personId, name);
    return { outcome: "already", gathering: summary(g) };
  }
  const emails = (via.kind === "pair" && via.emails) || ALL_EMAILS;
  if (!emails.seat) {
    // The Pair is telling them about their seat themselves.
    if (
      emails.updates &&
      result.outcome === "seated" &&
      withinAddressWindow(deps, g.startsAt)
    )
      sendAddressesSoon(deps);
    return { outcome: result.outcome, gathering: summary(g) };
  }

  const to = request.email.trim().toLowerCase();
  const data = {
    ...(await placeEmailData(deps, { ...result, personId, name }, g)),
    updatesUrl: await updatesUrlFor(
      deps,
      personId,
      request.keepPosted === true,
    ),
  };
  const pairReply = g.pairEmails[0];
  const email = {
    seated: seatedEmail,
    waitlisted: waitlistedEmail,
    pending: pendingEmail,
  }[result.outcome](data, await wordingFor(deps));
  deps.later(
    deliver(
      deps,
      result.outcome,
      { to, ...email, ...(pairReply && { replyTo: pairReply }) },
      result.rsvpId,
    ),
  );

  if (result.outcome === "pending") {
    for (const pairEmail of g.pairEmails) {
      deps.later(
        deliver(
          deps,
          "pair_approval",
          {
            to: pairEmail,
            ...pairApprovalEmail({
              guestName: name,
              guestCity: city ?? null,
              startsAt: g.startsAt,
              timeZone: g.timeZone,
              circleUrl: `${deps.siteUrl}/circle`,
            }),
          },
          result.rsvpId,
        ),
      );
    }
  }
  if (result.outcome === "seated" && withinAddressWindow(deps, g.startsAt)) {
    sendAddressesSoon(deps);
  }
  return { outcome: result.outcome, gathering: summary(g) };
}

type PlaceForToken = {
  name: string;
  status: string;
  gathering: GatheringSummary;
};

/** What a cancel link is for, to show before cancelling. */
export async function placeForToken(
  db: D1Database,
  secret: string,
  token: string,
): Promise<PlaceForToken | null> {
  const link = await readCancelToken(secret, token);
  if (!link) return null;
  const row = await db
    .prepare(
      `SELECT p.name, r.status, r.gathering_id AS gatheringId
         FROM rsvps r JOIN people p ON p.id = r.person_id
        WHERE r.id = ? AND r.link_version = ? AND r.status != 'cancelled'`,
    )
    .bind(link.rsvpId, link.linkVersion)
    .first<{ name: string; status: string; gatheringId: string }>();
  if (!row) return null;
  const g = await gatheringDetails(db, row.gatheringId);
  return g
    ? { name: row.name, status: row.status, gathering: summary(g) }
    : null;
}

/** Someone cancels: pass their chair on, and tell whoever needs to know. */
export async function cancelPlace(
  deps: Deps,
  token: string,
): Promise<
  { cancelled: true; gathering: GatheringSummary } | { cancelled: false }
> {
  const result = await cancelByToken(deps.db, deps.linkSecret, token, deps.now);
  if (!result.cancelled) return { cancelled: false };
  const g = (await gatheringDetails(deps.db, result.gatheringId))!;

  const leaving = await placeHolder(deps.db, result.rsvpId);
  const promoted = result.promotedRsvpId
    ? await placeHolder(deps.db, result.promotedRsvpId)
    : null;
  if (promoted) await notifyPromoted(deps, g, promoted.rsvpId);
  for (const pairEmail of g.pairEmails) {
    deps.later(
      deliver(
        deps,
        "pair_cancellation",
        {
          to: pairEmail,
          ...pairCancellationEmail({
            guestName: leaving?.name ?? "A guest",
            startsAt: g.startsAt,
            timeZone: g.timeZone,
            promotedName: promoted?.name ?? null,
            circleUrl: `${deps.siteUrl}/circle`,
          }),
        },
        result.rsvpId,
      ),
    );
  }
  return { cancelled: true, gathering: summary(g) };
}

/** Who holds a place, with what their emails need. */
/**
 * Who holds a place, with the email the site may write to about it: none if
 * the Pair chose they shouldn't get this kind of email (GuestEmails), so an
 * automatic email (moved, skipped, a chair opened up...) passes them by.
 */
export async function placeHolder(
  db: D1Database,
  rsvpId: number,
  about: "seat" | "updates" = "updates",
) {
  return db
    .prepare(
      `SELECT r.id AS rsvpId, r.link_version AS linkVersion, p.id AS personId, p.name,
              CASE WHEN r.email_${about} THEN p.email END AS email
         FROM rsvps r JOIN people p ON p.id = r.person_id WHERE r.id = ?`,
    )
    .bind(rsvpId)
    .first<{
      rsvpId: number;
      linkVersion: number;
      personId: number;
      name: string;
      email: string | null;
    }>();
}

/**
 * Two days before a gathering, its kept chairs open to the website (see
 * keptChairs): anyone waiting who can now have one is seated and told.
 * Run by the hourly job. Returns how many were seated.
 */
export async function seatFromOpenedChairs(deps: Deps): Promise<number> {
  const { results } = await deps.db
    .prepare(
      `SELECT DISTINCT g.id FROM gatherings g JOIN rsvps r ON r.gathering_id = g.id
        WHERE g.status = 'open' AND r.status = 'waitlist' AND g.starts_at > ?1
          AND g.starts_at <= strftime('%Y-%m-%dT%H:%M:%SZ', ?1, '+${KEPT_UNTIL_HOURS} hours')`,
    )
    .bind(dbTime(deps.now))
    .all<{ id: string }>();
  let seated = 0;
  for (const { id } of results) {
    const g = (await gatheringDetails(deps.db, id))!;
    for (const rsvpId of await fillFromWaitlist(deps.db, id, deps.now)) {
      await notifyPromoted(deps, g, rsvpId);
      seated++;
    }
  }
  return seated;
}

/**
 * Tells someone a chair is now theirs (off the waitlist, or approved by the
 * Pair), and sends the location at once if it's within 48 hours.
 */
export async function notifyPromoted(deps: Deps, g: Details, rsvpId: number) {
  const promoted = await placeHolder(deps.db, rsvpId, "seat");
  if (!promoted?.email) return;
  const addressFollows = withinAddressWindow(deps, g.startsAt);
  const data = await placeEmailData(deps, promoted, g);
  deps.later(
    deliver(
      deps,
      "promoted",
      {
        to: promoted.email,
        ...promotedEmail({ ...data, addressFollows }, await wordingFor(deps)),
        ...(g.pairEmails[0] && { replyTo: g.pairEmails[0] }),
      },
      promoted.rsvpId,
    ),
  );
  if (addressFollows) sendAddressesSoon(deps);
}
