// Growing the movement, from the Pair workspace ("Growing" page): Pairs
// disciple Pairs. Regulars who might be ready, apprentices, inviting someone to
// host, commissioning a new Pair (their Circle records this one as its parent,
// so the family tree builds itself), the mentoring view of Circles a Pair
// started, and a prompt when the room keeps filling. Only the Circle's Pair
// (not apprentices) and HQ can commission or make apprentices.

import { cityKey } from "../city";
import { describeLocalDate } from "../time";
import { looksLikeEmail, normalizeEmail, signInUrl } from "./auth";
import { render, type Block } from "./email-layout";
import { deliver, type Deps } from "./places";
import { type Circle } from "./workspace";
import { circlePeople } from "./people";
import { audit, problem, type Problem } from "./audit";

/** Gatherings a Circle must have held before its Pair can commission another. */
export const COMMISSION_AFTER_GATHERINGS = 3;
/** Full gatherings in a row before the "time to multiply?" prompt. */
export const FULL_STREAK = 3;

const signOff = (circle: Circle): Block => ({
  p: `${circle.pairNames}\n${circle.name}, Where Grace Abounds`,
});

export type Candidate = {
  personId: number;
  name: string;
  email: string;
  timesInCity: number;
  /** Nights they came, of the city's latest (REGULARS.ofLast). */
  ofRecent: number;
  /** People they've brought, across the city. */
  brought: number;
};

/**
 * Regulars in the city who've come to this Circle, aren't leading a Circle
 * (or apprenticing) yet, and have an email: people the Pair might pray about
 * inviting to apprentice or host. Most faithful first.
 */
export async function readyToLead(
  db: D1Database,
  circle: Circle,
): Promise<Candidate[]> {
  const ours = new Set((await circlePeople(db, circle)).map((p) => p.id));
  const { results } = await db
    .prepare(
      `SELECT p.id AS personId, p.name, p.email, a.times_attended AS timesInCity,
              a.of_recent AS ofRecent,
              (SELECT COUNT(DISTINCT r.person_id) FROM rsvps r
                WHERE r.invited_by_person_id = p.id) AS brought
         FROM attendance a JOIN people p ON p.id = a.person_id
        WHERE a.country = ? AND a.city_key = ? AND a.is_regular
          AND p.email IS NOT NULL
          AND NOT EXISTS (SELECT 1 FROM circle_members m WHERE m.email = p.email)
        ORDER BY a.of_recent DESC, a.times_attended DESC, brought DESC, p.name`,
    )
    .bind(circle.country, cityKey(circle.city))
    .all<Candidate>();
  return results.filter((c) => ours.has(c.personId));
}

export type Member = {
  email: string;
  name: string | null;
  role: "pair" | "apprentice";
  acceptedAt: string | null;
};

export async function members(
  db: D1Database,
  circle: Circle,
): Promise<Member[]> {
  const { results } = await db
    .prepare(
      `SELECT email, name, role, accepted_at AS acceptedAt FROM circle_members
        WHERE circle_id = ? ORDER BY role DESC, created_at`,
    )
    .bind(circle.id)
    .all<Member>();
  return results;
}

/** A person who's come to this Circle, with an email, or null. */
async function oursWithEmail(db: D1Database, circle: Circle, personId: number) {
  const person = (await circlePeople(db, circle)).find(
    (p) => p.id === personId,
  );
  return person?.email ? { ...person, email: person.email } : null;
}

/**
 * Makes someone an apprentice of the Circle, and invites them to sign in to
 * the workspace with their email. They can see and help with gatherings, but
 * not commission or make apprentices.
 */
export async function makeApprentice(
  deps: Deps,
  circle: Circle,
  personId: number,
  actor: string,
): Promise<boolean> {
  const person = await oursWithEmail(deps.db, circle, personId);
  if (!person) return false;
  const added = await deps.db
    .prepare(
      `INSERT INTO circle_members (circle_id, email, name, role, person_id, invited_by)
       VALUES (?, ?, ?, 'apprentice', ?, ?) ON CONFLICT DO NOTHING`,
    )
    .bind(circle.id, person.email, person.name, personId, actor)
    .run();
  if (!added.meta.changes) return false;
  deps.later(
    deliver(
      deps,
      "apprentice_invite",
      {
        to: person.email,
        replyTo: actor,
        ...render({
          personal: true,
          subject: `Would you journey with us at ${circle.name}?`,
          heading: "Would you journey with us?",
          blocks: [
            { p: `Hi ${person.name.split(/\s+/)[0]},` },
            {
              p: `We'd love you to be an apprentice with ${circle.name}: to help us host our gatherings, and learn what it takes to lead one yourself, one day.`,
            },
            {
              p: `You can see what's coming up, and help, in your Circle's workspace. Sign in with this email address, ${person.email}.`,
            },
            {
              button: "Sign in to the workspace",
              url: signInUrl(deps.siteUrl, person.email),
            },
            { p: "Reply to this email if you'd like to talk it over first." },
            signOff(circle),
          ],
        }),
      },
      null,
    ),
  );
  await audit(
    deps.db,
    actor,
    "member.apprentice_added",
    circle.id,
    person.email,
  );
  return true;
}

/** Emails someone who's come, asking if they'd consider hosting a gathering. */
export async function inviteToHost(
  deps: Deps,
  circle: Circle,
  personId: number,
  actor: string,
): Promise<boolean> {
  const person = await oursWithEmail(deps.db, circle, personId);
  if (!person) return false;
  deps.later(
    deliver(
      deps,
      "host_invite",
      {
        to: person.email,
        replyTo: actor,
        ...render({
          personal: true,
          subject: "Would you host a gathering?",
          heading: "Would you host a gathering?",
          blocks: [
            { p: `Hi ${person.name.split(/\s+/)[0]},` },
            {
              p: `It's been such a joy having you at ${circle.name}. Would you consider hosting one of our gatherings? We'd look after the evening; you'd offer the space.`,
            },
            { p: "Just reply to this email, and we'll talk it through." },
            signOff(circle),
          ],
        }),
      },
      null,
    ),
  );
  await audit(deps.db, actor, "host.invited", circle.id, person.email);
  return true;
}

/** How many gatherings the Circle has held. */
/** Gatherings a Circle has held. */
export async function gatheringsHeld(db: D1Database, circleId: string) {
  const row = await db
    .prepare(
      "SELECT COUNT(*) AS n FROM gatherings WHERE circle_id = ? AND status = 'completed'",
    )
    .bind(circleId)
    .first<{ n: number }>();
  return row?.n ?? 0;
}

/**
 * Whether this Circle's Pair may commission a new Pair yet (HQ always may):
 * once it has held COMMISSION_AFTER_GATHERINGS, whether or not it's still
 * walked with itself (they walk with the new one, as they're walked with).
 */
export async function mayCommission(
  db: D1Database,
  circle: Circle,
  isHq: boolean,
) {
  if (isHq) return true;
  return (await gatheringsHeld(db, circle.id)) >= COMMISSION_AFTER_GATHERINGS;
}

export type CommissionInput = {
  name: string;
  area: string;
  pairNames: string;
  email1: string;
  email2: string;
};

const slugify = (text: string) =>
  text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40) || "circle";

/** A share link from a Circle's name, unique: "romsey", then "romsey-2", ... */
export async function uniqueSlug(db: D1Database, name: string) {
  const base = slugify(name);
  let slug = base;
  for (
    let n = 2;
    await db.prepare("SELECT 1 FROM circles WHERE slug = ?").bind(slug).first();
    n++
  ) {
    slug = `${base}-${n}`;
  }
  return slug;
}

/**
 * Checks a new Pair's names and one or two emails, as commissioning and HQ
 * starting a Circle both ask for them. The emails come back normalised.
 */
export function checkNewPair(
  input: Pick<CommissionInput, "name" | "pairNames" | "email1" | "email2">,
): { ok: true; emails: string[] } | { ok: false; problem: string } {
  const emails = [input.email1, input.email2]
    .map((e) => normalizeEmail(e))
    .filter(Boolean);
  const name = input.name.trim();
  const pairNames = input.pairNames.trim();
  if (!name || name.length > 80)
    return { ok: false, problem: "Please name the new Circle." };
  if (!pairNames || pairNames.length > 80) {
    return { ok: false, problem: "Please give the new Pair's names." };
  }
  if (!emails.length || !emails.every(looksLikeEmail)) {
    return {
      ok: false,
      problem: "Please give at least one email for the new Pair.",
    };
  }
  if (new Set(emails).size !== emails.length) {
    return { ok: false, problem: "Please give two different emails." };
  }
  return { ok: true, emails };
}

/**
 * A refusal if any of these emails is already the Pair of a Circle still
 * waiting for them to sign in: most often the same commissioning sent twice
 * (a double press, or "it didn't seem to work"), which would leave two
 * Circles for one Pair.
 */
export async function alreadyInvited(
  db: D1Database,
  emails: string[],
): Promise<Problem | null> {
  for (const email of emails) {
    const row = await db
      .prepare(
        `SELECT c.name FROM circle_members m JOIN circles c ON c.id = m.circle_id
          WHERE m.email = ? AND m.role = 'pair' AND c.status = 'pending' LIMIT 1`,
      )
      .bind(email)
      .first<{ name: string }>();
    if (row)
      return problem(
        `${email} has already been invited to lead ${row.name}, which is waiting for them to sign in. You can send their invitation again, or correct their email, on that Circle's Team page.`,
      );
  }
  return null;
}

/** Welcomes a new Pair (commissioned, or started by HQ) to their workspace. */
export function welcomeNewPair(
  deps: Deps,
  d: {
    to: string;
    replyTo: string;
    name: string;
    pairNames: string;
    city: string;
    /** Who commissioned them, or null when HQ started the Circle. */
    by: string | null;
  },
) {
  deps.later(
    deliver(
      deps,
      "commissioned",
      {
        to: d.to,
        replyTo: d.replyTo,
        ...render({
          personal: true,
          subject: `You're commissioned: ${d.name}`,
          heading: "You're commissioned",
          blocks: [
            { p: `Dear ${d.pairNames},` },
            {
              p: d.by
                ? `${d.by} have commissioned you to lead a new Circle, ${d.name}, in ${d.city}. We're so glad.`
                : `We'd love you to lead a new Circle, ${d.name}, in ${d.city}. We're so glad.`,
            },
            {
              p: `Sign in to your workspace with this email address, ${d.to}; your Circle goes live the first time you do. From there you can set your rhythm, add your locations and share your link.`,
            },
            {
              button: "Sign in to your workspace",
              url: signInUrl(deps.siteUrl, d.to),
            },
            {
              p: d.by
                ? `${d.by} will walk with you through your first gatherings. Reply to this email to reach them.`
                : "We'll walk with you through your first gatherings. Reply to this email to reach us.",
            },
            { p: "Where Grace Abounds" },
          ],
        }),
      },
      null,
    ),
  );
}

/**
 * Commissions a new Pair: their Circle is created as "pending", in the same
 * city with the same rhythm, recording this Circle as its parent. Both of the
 * Pair are emailed; the Circle goes live the first time one of them signs in.
 * Commissioning is vouching: trust passes from Pair to Pair.
 */
export async function commission(
  deps: Deps,
  circle: Circle,
  input: CommissionInput,
  actor: string,
  isHq: boolean,
): Promise<{ ok: true; slug: string } | { ok: false; problem: string }> {
  const { db } = deps;
  if (!(await mayCommission(db, circle, isHq))) {
    return problem(
      `A Circle can commission a new Pair once it has held ${COMMISSION_AFTER_GATHERINGS} gatherings.`,
    );
  }
  const checked = checkNewPair(input);
  if (!checked.ok) return checked;
  const { emails } = checked;
  const invited = await alreadyInvited(db, emails);
  if (invited) return invited;
  const name = input.name.trim();
  const pairNames = input.pairNames.trim();
  const slug = await uniqueSlug(db, name);
  const id = crypto.randomUUID();
  const statements = [
    db
      .prepare(
        `INSERT INTO circles (id, slug, name, area, city, city_key, country, timezone, pair_names,
                              parent_circle_id, rhythm_week, rhythm_weekday, rhythm_time,
                              rhythm_paused_months, capacity, status, created_by)
         SELECT ?, ?, ?, ?, city, city_key, country, timezone, ?, id, rhythm_week, rhythm_weekday,
                rhythm_time, rhythm_paused_months, capacity, 'pending', ?
           FROM circles WHERE id = ?`,
      )
      .bind(
        id,
        slug,
        name,
        input.area.trim() || null,
        pairNames,
        actor,
        circle.id,
      ),
    ...emails.map((email) =>
      db
        .prepare(
          "INSERT INTO circle_members (circle_id, email, role, invited_by) VALUES (?, ?, 'pair', ?)",
        )
        .bind(id, email, actor),
    ),
  ];
  await db.batch(statements);

  for (const to of emails) {
    welcomeNewPair(deps, {
      to,
      replyTo: actor,
      name,
      pairNames,
      city: circle.city,
      by: circle.pairNames,
    });
  }
  await audit(db, actor, "circle.commissioned", circle.id, id, {
    slug,
    name,
    emails,
  });
  return { ok: true, slug };
}

export type Child = {
  slug: string;
  name: string;
  area: string | null;
  pairNames: string;
  status: string;
  generation: number;
  held: number;
  /** The latest gathering it held: how many came, of how many chairs. */
  lastCame: number | null;
  lastChairs: number | null;
  lastWhen: string | null;
  /** People who've come to it more than once. */
  cameBack: number;
  /** Until when this Circle's Pair walk with it (discipling.ts). */
  walkWithUntil: string | null;
  walkWithExtendedAt: string | null;
};

/**
 * The mentoring view: Circles this one commissioned, and how they're doing.
 * Numbers only, never their guests' details.
 */
export async function childrenOf(
  db: D1Database,
  circle: Circle,
): Promise<Child[]> {
  const { results } = await db
    .prepare(
      `SELECT c.slug, c.name, c.area, c.pair_names AS pairNames, c.status, c.timezone,
              c.walk_with_until AS walkWithUntil,
              c.walk_with_extended_at AS walkWithExtendedAt,
              COALESCE(cg.generation, 1) AS generation,
              (SELECT COUNT(*) FROM gatherings g WHERE g.circle_id = c.id AND g.status = 'completed') AS held,
              last.came AS lastCame, last.capacity AS lastChairs, last.starts_at AS lastStartsAt,
              (SELECT COUNT(*) FROM (SELECT r.person_id FROM rsvps r
                  JOIN gatherings g ON g.id = r.gathering_id
                 WHERE g.circle_id = c.id AND r.attended = 1
                 GROUP BY r.person_id HAVING COUNT(*) > 1)) AS cameBack
         FROM circles c
         LEFT JOIN circle_generations cg ON cg.circle_id = c.id
         LEFT JOIN (SELECT g.circle_id, g.starts_at, g.capacity,
                           (SELECT COUNT(*) FROM rsvps r WHERE r.gathering_id = g.id AND r.attended = 1) AS came,
                           ROW_NUMBER() OVER (PARTITION BY g.circle_id ORDER BY g.starts_at DESC) AS n
                      FROM gatherings g WHERE g.status = 'completed') last
                ON last.circle_id = c.id AND last.n = 1
        WHERE c.parent_circle_id = ?
        ORDER BY c.created_at`,
    )
    .bind(circle.id)
    .all<
      Omit<Child, "lastWhen"> & {
        timezone: string;
        lastStartsAt: string | null;
      }
    >();
  return results.map(({ timezone, lastStartsAt, ...child }) => ({
    ...child,
    lastWhen: lastStartsAt ? describeLocalDate(lastStartsAt, timezone) : null,
  }));
}

/** Whether the Circle's last few gatherings were all full: time to multiply? */
export async function keepsFilling(
  db: D1Database,
  circle: Circle,
): Promise<boolean> {
  const { results } = await db
    .prepare(
      `SELECT g.capacity,
              (SELECT COUNT(*) FROM rsvps r WHERE r.gathering_id = g.id AND r.status = 'confirmed') AS seated,
              (SELECT COUNT(*) FROM rsvps r WHERE r.gathering_id = g.id AND r.status = 'waitlist') AS waiting
         FROM gatherings g WHERE g.circle_id = ? AND g.status = 'completed'
        ORDER BY g.starts_at DESC LIMIT ?`,
    )
    .bind(circle.id, FULL_STREAK)
    .all<{ capacity: number; seated: number; waiting: number }>();
  return (
    results.length === FULL_STREAK &&
    results.every((g) => g.seated >= g.capacity || g.waiting > 0)
  );
}
