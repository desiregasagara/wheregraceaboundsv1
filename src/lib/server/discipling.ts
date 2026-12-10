// Pairs disciple Pairs. The Pair who commission a Circle are responsible for
// it while its new Pair find their feet: they "walk with" it. From
// commissioning until it has held RELEASE_AFTER_GATHERINGS gatherings, or
// WALK_WITH_MONTHS after it goes live if that comes first, its parent
// Circle's Pair:
//
// - can see all of it in the workspace (read-only: it's the new Pair's to run);
// - look after who leads it (add one of the Pair, make an apprentice one of
//   the Pair, correct an email, send an invitation again), on its Team page;
// - are who its new Pair are told to ask, about anything;
// - are emailed when it shows a warning sign, and before it's released
//   (walk-with-jobs.ts);
// - can walk with it longer (EXTEND_MONTHS, and from then only the date ends
//   it, not its gatherings), or release it early.
//
// After that it's released (both Pairs are emailed): its own Pair look after
// their team, and its parent's Pair keep the mentoring view of its numbers on
// their Making disciples page. A Pair still walked with can commission a new Pair, on
// the same terms as anyone (growth.ts), and walk with it in turn.
//
// HQ can do all of this for any Circle, and keeps what's bigger than one
// Circle: concerns about someone's safety, pausing a Circle, signing someone
// out everywhere, and Circles with no one to walk with them (one HQ started,
// or whose parent is paused or has no Pair).

import { describeLocalDate, dbTime } from "../time";
import { audit, problem, type Problem } from "./audit";
import { render } from "./email-layout";
import { deliver, type Deps } from "./places";
import type { Circle } from "./workspace";

/** How long, at most, a commissioning Pair walk with a new Circle once it's live. */
export const WALK_WITH_MONTHS = 6;
/** Gatherings after which a new Circle is released, unless walked with longer. */
export const RELEASE_AFTER_GATHERINGS = 3;
/** How much longer "walk with them longer" adds. */
export const EXTEND_MONTHS = 3;

export const addMonths = (date: Date, months: number) => {
  const d = new Date(date);
  d.setUTCMonth(d.getUTCMonth() + months);
  return d;
};

type Walkable = {
  parentCircleId: string | null;
  status: string;
  walkWithUntil: string | null;
};

/** Whether a Circle is still walked with: commissioned, and pending or within its time. */
export function isWalking(circle: Walkable, now: Date): boolean {
  return (
    !!circle.parentCircleId &&
    (circle.status === "pending" ||
      (!!circle.walkWithUntil && circle.walkWithUntil > dbTime(now)))
  );
}

export type Mentor = {
  id: string;
  slug: string;
  name: string;
  pairNames: string;
  emails: string[];
};

export type WalkWith = {
  walking: boolean;
  /** When it ends at the latest; null while the Circle waits for its Pair. */
  until: string | null;
  /**
   * Gatherings still to hold before it's released, or null if they no longer
   * end it (it's been walked with longer).
   */
  gatheringsLeft: number | null;
  /**
   * The Pair walking with it, or null while walking if there's no one to (its
   * parent is paused, or has no Pair): then it's HQ's.
   */
  mentor: Mentor | null;
};

/** The Pair of a Circle's parent, if it has a parent that isn't paused. */
export async function mentorOf(
  db: D1Database,
  parentCircleId: string | null,
): Promise<Mentor | null> {
  if (!parentCircleId) return null;
  const parent = await db
    .prepare(
      `SELECT c.id, c.slug, c.name, c.pair_names AS pairNames, c.status,
              (SELECT group_concat(m.email) FROM circle_members m
                WHERE m.circle_id = c.id AND m.role = 'pair') AS emails
         FROM circles c WHERE c.id = ?`,
    )
    .bind(parentCircleId)
    .first<{
      id: string;
      slug: string;
      name: string;
      pairNames: string;
      status: string;
      emails: string | null;
    }>();
  return parent && parent.status !== "paused" && parent.emails
    ? {
        id: parent.id,
        slug: parent.slug,
        name: parent.name,
        pairNames: parent.pairNames,
        emails: parent.emails.split(",").sort(),
      }
    : null;
}

async function gatheringsHeld(db: D1Database, circleId: string) {
  const row = await db
    .prepare(
      "SELECT COUNT(*) AS n FROM gatherings WHERE circle_id = ? AND status = 'completed'",
    )
    .bind(circleId)
    .first<{ n: number }>();
  return row?.n ?? 0;
}

/** Who walks with a Circle, and until when. */
export async function walkWith(
  db: D1Database,
  circle: Walkable & { id: string; walkWithExtendedAt: string | null },
  now: Date,
): Promise<WalkWith> {
  const walking = isWalking(circle, now);
  if (!walking)
    return {
      walking: false,
      until: circle.walkWithUntil,
      gatheringsLeft: null,
      mentor: null,
    };
  const [mentor, held] = await Promise.all([
    mentorOf(db, circle.parentCircleId),
    gatheringsHeld(db, circle.id),
  ]);
  return {
    walking,
    until: circle.walkWithUntil,
    gatheringsLeft: circle.walkWithExtendedAt
      ? null
      : Math.max(0, RELEASE_AFTER_GATHERINGS - held),
    mentor,
  };
}

/**
 * How long it lasts, in words, after "walking with them" (or "you"): "for 2
 * more gatherings, or until Friday 1 June if that comes first".
 */
export function walkEnds(
  walk: Pick<WalkWith, "until" | "gatheringsLeft">,
  timeZone: string,
): string {
  const date = walk.until ? describeLocalDate(walk.until, timeZone) : null;
  if (walk.gatheringsLeft === 0)
    return `for now: its first ${RELEASE_AFTER_GATHERINGS} gatherings are done, so it's released within the hour`;
  const gatherings =
    walk.gatheringsLeft === null
      ? null
      : walk.gatheringsLeft === 1
        ? "one more gathering"
        : `${walk.gatheringsLeft} more gatherings`;
  if (date && gatherings)
    return `for ${gatherings}, or until ${date} if that comes first`;
  if (date) return `until ${date}`;
  return `for the first ${RELEASE_AFTER_GATHERINGS} gatherings, or ${WALK_WITH_MONTHS} months if that comes first`;
}

/** The emails of a Circle's own Pair. */
async function pairEmails(db: D1Database, circleId: string) {
  const { results } = await db
    .prepare(
      "SELECT email FROM circle_members WHERE circle_id = ? AND role = 'pair' ORDER BY email",
    )
    .bind(circleId)
    .all<{ email: string }>();
  return results.map((r) => r.email);
}

export type ReleaseReason = "gatherings" | "date" | "early";

/**
 * Tells a released Circle's Pair, and the Pair who walked with it (unless they
 * released it themselves), and notes it was told, so it's told once.
 */
export async function tellReleased(
  deps: Deps,
  circle: Pick<Circle, "id" | "slug" | "name" | "pairNames" | "parentCircleId">,
  until: string,
  reason: ReleaseReason,
  actor?: string,
) {
  await deps.db
    .prepare("UPDATE circles SET walk_with_released_for = ? WHERE id = ?")
    .bind(until, circle.id)
    .run();
  const mentor = await mentorOf(deps.db, circle.parentCircleId);
  const by = mentor ? mentor.pairNames : "HQ";
  const mentorDidIt = !!actor && !!mentor?.emails.includes(actor);
  const why = {
    gatherings: `${circle.name} has held ${RELEASE_AFTER_GATHERINGS} gatherings`,
    date: `${circle.name}'s first months are behind it`,
    early: `${mentorDidIt ? by : "HQ"} released ${circle.name}`,
  }[reason];
  const team = `${deps.siteUrl}/circle/${circle.slug}/team`;

  const toPair = render({
    subject: `${circle.name} is yours to lead now`,
    heading: "You're leading on your own now",
    blocks: [
      {
        p: `${why}, so ${mentor ? `${mentor.pairNames}, your Mentor Pair, are` : "HQ is"} no longer walking with you. You've found your feet: thank you for leading so faithfully.`,
      },
      {
        p: `From now on you look after who leads ${circle.name} yourselves, on its Team page: adding one of the Pair or an apprentice, or correcting someone's email.`,
      },
      { button: "Open your Team page", url: team },
      ...(mentor
        ? [
            {
              p: `${mentor.pairNames} are still there to ask about anything: ${mentor.emails.join(", ")}.`,
            },
          ]
        : []),
      {
        small: `Anything about someone's safety still goes to HQ: ${deps.concernEmail}.`,
      },
    ],
  });
  for (const to of await pairEmails(deps.db, circle.id))
    await deliver(deps, "walk_with_released", { to, ...toPair }, null);

  if (!mentor || mentorDidIt) return;
  const toMentor = render({
    subject: `You're no longer walking with ${circle.name}`,
    heading: `${circle.name} has been released`,
    blocks: [
      {
        p: `${why}, so you're no longer walking with ${circle.pairNames} as their Mentor Pair. They look after their own team now, and can still ask you anything.`,
      },
      {
        p: `You'll keep seeing how ${circle.name} is doing on your Making disciples page. If they need you longer, HQ can walk with them again.`,
      },
      {
        button: "Open Making disciples",
        url: `${deps.siteUrl}/circle/${mentor.slug}/grow`,
      },
    ],
  });
  for (const to of mentor.emails)
    await deliver(
      deps,
      "walk_with_released_mentor",
      { to, replyTo: deps.concernEmail, ...toMentor },
      null,
    );
}

/**
 * Walks with a Circle longer (EXTEND_MONTHS from its end, or from now if it
 * had ended; from then its gatherings no longer end it), or releases it now,
 * telling its Pair. Its mentor or HQ.
 */
export async function setWalkWith(
  deps: Deps,
  circle: Circle,
  action: "extend" | "release",
  actor: string,
): Promise<{ ok: true; until: string } | Problem> {
  const { db, now } = deps;
  if (!circle.parentCircleId)
    return problem("No one walks with a Circle HQ started on its own.");
  if (circle.status === "pending")
    return problem(
      "Its time starts when its Pair first sign in: until then it's walked with anyway.",
    );
  let until: string;
  if (action === "release") {
    if (!isWalking(circle, now)) return problem("It's been released already.");
    until = dbTime(now);
    await db
      .prepare("UPDATE circles SET walk_with_until = ? WHERE id = ?")
      .bind(until, circle.id)
      .run();
  } else {
    const from =
      circle.walkWithUntil && circle.walkWithUntil > dbTime(now)
        ? new Date(circle.walkWithUntil)
        : now;
    until = dbTime(addMonths(from, EXTEND_MONTHS));
    await db
      .prepare(
        "UPDATE circles SET walk_with_until = ?, walk_with_extended_at = ? WHERE id = ?",
      )
      .bind(until, dbTime(now), circle.id)
      .run();
  }
  await audit(
    db,
    actor,
    action === "release" ? "circle.released" : "circle.walk_with_extended",
    circle.id,
    circle.slug,
    { until },
  );
  if (action === "release")
    await tellReleased(deps, circle, until, "early", actor);
  return { ok: true, until };
}
