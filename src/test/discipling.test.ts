// Pairs disciple Pairs (src/lib/server/discipling.ts): the Pair who commission
// a Circle walk with it, seeing all of it and looking after who leads it,
// until it's released; then its own Pair look after their team. Also the Team
// tools (team.ts) and bounced invitations (resend-webhook.ts).
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { createSession, loadViewer } from "../lib/server/auth";
import {
  circleForViewer,
  managesTeam,
  onlyMentors,
} from "../lib/server/circle-access";
import {
  isWalking,
  setWalkWith,
  walkEnds,
  walkWith,
  WALK_WITH_MONTHS,
} from "../lib/server/discipling";
import type { Email } from "../lib/server/email";
import { circlesHealth } from "../lib/server/health";
import { commission, mayCommission } from "../lib/server/growth";
import type { Deps } from "../lib/server/places";
import { recordEvent } from "../lib/server/resend-webhook";
import {
  addMember,
  changeTeamEmail,
  resendInvitation,
  team,
} from "../lib/server/team";
import {
  mentorSigns,
  JOB_ACTOR,
  sendWalkWithEmails,
} from "../lib/server/walk-with-jobs";
import { circleBySlug } from "../lib/server/workspace";
import { dbTime } from "../lib/time";
import { testDatabase } from "./helpers/d1";

let db: D1Database;
let dispose: () => Promise<void>;
const NOW = new Date();
const HQ = "hello@example.com";
const later = (days: number) => new Date(NOW.getTime() + days * 86_400_000);

beforeAll(async () => {
  ({ db, dispose } = await testDatabase());
}, 60_000);
afterAll(() => dispose?.());

// Romsey (Sam & Hannah; Rae an apprentice) commissioned Mill Road (Ade, not
// signed in yet). Ely is HQ's own, with no parent.
beforeEach(async () => {
  await db.batch(
    [
      "DELETE FROM audit_log",
      "DELETE FROM email_log",
      "DELETE FROM sessions",
      "DELETE FROM login_tokens",
      "DELETE FROM rsvps",
      "DELETE FROM gatherings",
      "DELETE FROM circle_members",
      "DELETE FROM people",
      "DELETE FROM circles",
      `INSERT INTO circles (id, slug, name, city, city_key, pair_names, status, created_by)
       VALUES ('romsey', 'romsey', 'Romsey', 'Cambridge', 'cambridge', 'Sam & Hannah', 'active', 'hq'),
              ('ely', 'ely', 'Ely', 'Ely', 'ely', 'Kit', 'active', 'hq')`,
      `INSERT INTO circles (id, slug, name, city, city_key, pair_names, status, created_by, parent_circle_id)
       VALUES ('mill', 'mill-road', 'Mill Road', 'Cambridge', 'cambridge', 'Ade & Jo', 'pending', 'sam@example.com', 'romsey')`,
      `INSERT INTO circle_members (circle_id, email, name, role, accepted_at, invited_by) VALUES
         ('romsey', 'sam@example.com', 'Sam', 'pair', '2026-01-01T00:00:00Z', NULL),
         ('romsey', 'hannah@example.com', 'Hannah', 'pair', '2026-01-01T00:00:00Z', NULL),
         ('romsey', 'rae@example.com', 'Rae', 'apprentice', '2026-01-01T00:00:00Z', NULL),
         ('ely', 'kit@example.com', 'Kit', 'pair', '2026-01-01T00:00:00Z', '${HQ}'),
         ('mill', 'ade@example.com', 'Ade', 'pair', NULL, 'sam@example.com')`,
    ].map((sql) => db.prepare(sql)),
  );
});

function deps(now = NOW) {
  const sent: Email[] = [];
  const pending: Promise<unknown>[] = [];
  const d: Deps = {
    db,
    now,
    linkSecret: "s",
    siteUrl: "https://www.example.com",
    concernEmail: HQ,
    send: async (email) => {
      sent.push(email);
      return `re_${Math.random().toString(36).slice(2)}`;
    },
    later: (work) => {
      pending.push(work);
    },
  };
  return {
    d,
    sent,
    settle: async () => {
      while (pending.length) await pending.shift();
    },
  };
}
const circle = async (slug: string) => (await circleBySlug(db, slug))!;
const viewer = (email: string, now = NOW) => loadViewer(db, email, [HQ], now);
const goLive = () => createSession(db, "ade@example.com", NOW);
/** Records `count` completed gatherings at a Circle, numbered from `from`. */
const held = (circleId: string, count: number, from = 1) =>
  db.batch(
    Array.from({ length: count }, (_, i) =>
      db
        .prepare(
          `INSERT INTO gatherings (id, circle_id, starts_at, capacity, status, created_by)
           VALUES (?, ?, ?, 10, 'completed', 'hq')`,
        )
        .bind(
          `${circleId}-${from + i}`,
          circleId,
          dbTime(new Date(NOW.getTime() - (30 - from - i) * 86_400_000)),
        ),
    ),
  );

describe("walking with a new Circle", () => {
  it("starts when it's commissioned, and runs for its first months once live", async () => {
    expect(isWalking(await circle("mill-road"), NOW)).toBe(true);
    expect((await walkWith(db, await circle("mill-road"), NOW)).until).toBe(
      null,
    );

    await goLive();
    const mill = await circle("mill-road");
    expect(mill.status).toBe("active");
    const months = Math.round(
      (new Date(mill.walkWithUntil!).getTime() - NOW.getTime()) /
        (30.44 * 86_400_000),
    );
    expect(months).toBe(WALK_WITH_MONTHS);
    expect(isWalking(mill, later(30))).toBe(true);
    expect(isWalking(mill, later(200))).toBe(false);

    // Signing in again doesn't move it on.
    await createSession(db, "ade@example.com", later(10));
    expect((await circle("mill-road")).walkWithUntil).toBe(mill.walkWithUntil);

    // HQ's own Circles have no one walking with them.
    expect(isWalking(await circle("ely"), NOW)).toBe(false);
  });

  it("says who: its parent's Pair, unless the parent is paused", async () => {
    const walk = await walkWith(db, await circle("mill-road"), NOW);
    expect(walk.mentor).toEqual({
      id: "romsey",
      slug: "romsey",
      name: "Romsey",
      pairNames: "Sam & Hannah",
      emails: ["hannah@example.com", "sam@example.com"],
    });
    await db
      .prepare("UPDATE circles SET status = 'paused' WHERE id = 'romsey'")
      .run();
    expect(
      (await walkWith(db, await circle("mill-road"), NOW)).mentor,
    ).toBeNull();
    expect(
      (await circlesHealth(db, NOW)).find((c) => c.slug === "mill-road")!.flags,
    ).toContain(
      "Needs a Mentor Pair: the Circle that started it is paused or has no Pair",
    );
  });

  it("can be extended, or ended early, by those walking with it or HQ", async () => {
    await goLive();
    const mill = await circle("mill-road");
    const { d, sent } = deps();
    const extended = await setWalkWith(d, mill, "extend", "sam@example.com");
    expect(extended.ok && extended.until > mill.walkWithUntil!).toBe(true);
    expect((await circle("mill-road")).walkWithExtendedAt).not.toBeNull();
    expect(sent).toEqual([]);

    const released = await setWalkWith(
      d,
      await circle("mill-road"),
      "release",
      "sam@example.com",
    );
    expect(released.ok).toBe(true);
    expect(isWalking(await circle("mill-road"), later(1))).toBe(false);
    // Its Pair are told; Sam released it, so Sam & Hannah aren't.
    expect(sent.map((e) => [e.to, e.subject])).toEqual([
      ["ade@example.com", "Mill Road is yours to lead now"],
    ]);
    expect(sent[0]!.text).toContain("Sam & Hannah released Mill Road");
    expect(
      (
        await setWalkWith(
          deps(later(1)).d,
          await circle("mill-road"),
          "release",
          HQ,
        )
      ).ok,
    ).toBe(false);

    // Not before it's live, and not for a Circle no one walks with.
    await db
      .prepare(
        "UPDATE circles SET status = 'pending', walk_with_until = NULL WHERE id = 'mill'",
      )
      .run();
    expect(
      (await setWalkWith(d, await circle("mill-road"), "extend", HQ)).ok,
    ).toBe(false);
    expect((await setWalkWith(d, await circle("ely"), "extend", HQ)).ok).toBe(
      false,
    );
  });
});

describe("who can see and change what", () => {
  it("lets the commissioning Pair see the new Circle, read-only, and look after its team", async () => {
    await goLive();
    const sam = await viewer("sam@example.com");
    const ade = await viewer("ade@example.com");
    const rae = await viewer("rae@example.com");
    const hq = await viewer(HQ);

    expect(sam.mentoring.map((c) => c.slug)).toEqual(["mill-road"]);
    expect(await circleForViewer(db, sam, "mill-road")).not.toBeNull();
    expect(onlyMentors(sam, "mill-road")).toBe(true);
    // An apprentice of the parent doesn't walk with it.
    expect(rae.mentoring).toEqual([]);
    expect(await circleForViewer(db, rae, "mill-road")).toBeNull();

    // While walked with: the mentor and HQ change its team; its own Pair ask.
    expect(managesTeam(sam, "mill-road", true)).toBe(true);
    expect(managesTeam(ade, "mill-road", true)).toBe(false);
    expect(managesTeam(hq, "mill-road", true)).toBe(true);
    // Released: its own Pair do; the mentor no longer sees it.
    expect(managesTeam(ade, "mill-road", false)).toBe(true);
    expect(managesTeam(sam, "mill-road", false)).toBe(false);

    const afterwards = await viewer("sam@example.com", later(200));
    expect(afterwards.mentoring).toEqual([]);
    expect(await circleForViewer(db, afterwards, "mill-road")).toBeNull();
  });

  it("isn't a mentor of a Circle while their own is paused, or one they're on the team of", async () => {
    await db
      .prepare(
        "INSERT INTO circle_members (circle_id, email, role) VALUES ('mill', 'hannah@example.com', 'apprentice')",
      )
      .run();
    expect(
      (await viewer("hannah@example.com")).mentoring.map((c) => c.slug),
    ).toEqual([]);
    expect(onlyMentors(await viewer("hannah@example.com"), "mill-road")).toBe(
      false,
    );
    await db
      .prepare("UPDATE circles SET status = 'paused' WHERE id = 'romsey'")
      .run();
    expect((await viewer("sam@example.com")).mentoring).toEqual([]);
  });

  it("lets a Circle still walked with commission, on the usual terms, and walk with the new one", async () => {
    await goLive();
    const { d } = deps();
    const arbury = {
      name: "Arbury",
      area: "",
      pairNames: "Bo",
      email1: "bo@example.com",
      email2: "",
    };
    expect(await mayCommission(db, await circle("mill-road"), false)).toBe(
      false,
    );
    expect(
      await commission(
        d,
        await circle("mill-road"),
        arbury,
        "ade@example.com",
        false,
      ),
    ).toEqual({ ok: false, problem: expect.stringContaining("3 gatherings") });

    await held("mill", 2);
    const mill = await circle("mill-road");
    expect(isWalking(mill, NOW)).toBe(true);
    expect(await mayCommission(db, mill, false)).toBe(false);
    await held("mill", 1, 3);
    expect(await mayCommission(db, mill, false)).toBe(true);
    const made = await commission(d, mill, arbury, "ade@example.com", false);
    expect(made).toEqual({ ok: true, slug: "arbury" });

    // Ade walks with Arbury; Sam & Hannah, two generations up, don't.
    expect(
      (await viewer("ade@example.com")).mentoring.map((c) => c.slug),
    ).toEqual(["arbury"]);
    expect(
      (await viewer("sam@example.com")).mentoring.map((c) => c.slug),
    ).toEqual(["mill-road"]);
    expect(
      (await walkWith(db, await circle("arbury"), NOW)).mentor?.pairNames,
    ).toBe("Ade & Jo");
  });
});

describe("looking after a Circle's team", () => {
  it("adds one of the Pair, emailed from whoever added them", async () => {
    const { d, sent, settle } = deps();
    await goLive();
    const result = await addMember(
      d,
      await circle("mill-road"),
      { email: "Jo@Example.com", name: "Jo", role: "pair" },
      "sam@example.com",
    );
    await settle();
    expect(result).toEqual({ ok: true });
    expect(sent.map((e) => [e.to, e.subject, e.replyTo])).toEqual([
      ["jo@example.com", "You've been added to Mill Road", "sam@example.com"],
    ]);
    expect(
      (await team(db, await circle("mill-road"))).map((m) => [
        m.email,
        m.role,
        m.invitedBy,
      ]),
    ).toEqual([
      ["ade@example.com", "pair", "sam@example.com"],
      ["jo@example.com", "pair", "sam@example.com"],
    ]);
  });

  it("corrects a typo'd email: the new address gets the invitation, the typo nothing", async () => {
    const { d, sent, settle } = deps();
    await db
      .prepare(
        "INSERT INTO circle_members (circle_id, email, role, invited_by) VALUES ('mill', 'jo@exmaple.com', 'pair', 'sam@example.com')",
      )
      .run();
    const mill = await circle("mill-road");
    expect(
      await changeTeamEmail(
        d,
        mill,
        { from: "jo@exmaple.com", to: "jo@example.com" },
        "sam@example.com",
      ),
    ).toEqual({ ok: true });
    await settle();
    // Still waiting for its Pair, so they get the commissioning welcome.
    expect(sent.map((e) => [e.to, e.subject])).toEqual([
      ["jo@example.com", "You're commissioned: Mill Road"],
    ]);
    expect(sent[0]!.text).toContain("Sam & Hannah have commissioned you");
  });

  it("moves a used address for this Circle only, telling the old one", async () => {
    const { d, sent, settle } = deps();
    await goLive();
    // Ade also helps lead Ely.
    await db
      .prepare(
        "INSERT INTO circle_members (circle_id, email, role, accepted_at) VALUES ('ely', 'ade@example.com', 'apprentice', '2026-01-01T00:00:00Z')",
      )
      .run();
    await changeTeamEmail(
      d,
      await circle("mill-road"),
      { from: "ade@example.com", to: "ade@new.example.com" },
      "sam@example.com",
    );
    await settle();
    expect(sent.map((e) => e.to)).toEqual([
      "ade@new.example.com",
      "ade@example.com",
    ]);
    expect(
      (await viewer("ade@example.com")).circles.map((c) => c.slug),
    ).toEqual(["ely"]);
    expect(
      (await viewer("ade@new.example.com")).circles.map((c) => c.slug),
    ).toEqual(["mill-road"]);
  });

  it("won't merge two of the team by correcting one into the other", async () => {
    const { d } = deps();
    await db
      .prepare(
        "INSERT INTO circle_members (circle_id, email, role) VALUES ('mill', 'jo@example.com', 'pair')",
      )
      .run();
    const result = await changeTeamEmail(
      d,
      await circle("mill-road"),
      { from: "jo@example.com", to: "ade@example.com" },
      "sam@example.com",
    );
    expect(result).toEqual({
      ok: false,
      problem: "ade@example.com is on Mill Road's team already.",
    });
  });

  it("sends an invitation again, once an hour, and only to someone yet to sign in", async () => {
    const { d, sent, settle } = deps();
    const mill = await circle("mill-road");
    expect(await resendInvitation(d, mill, "ade@example.com", HQ)).toEqual({
      ok: true,
    });
    await settle();
    expect(sent.map((e) => e.subject)).toEqual([
      "You're commissioned: Mill Road",
    ]);
    expect((await resendInvitation(d, mill, "ade@example.com", HQ)).ok).toBe(
      false,
    );
    const inAnHour = deps(new Date(Date.now() + 61 * 60_000));
    expect(
      (await resendInvitation(inAnHour.d, mill, "ade@example.com", HQ)).ok,
    ).toBe(true);
    expect(
      (await resendInvitation(d, await circle("romsey"), "sam@example.com", HQ))
        .ok,
    ).toBe(false);
  });

  it("shows how each invitation is going, and tells whoever sent it if it bounced", async () => {
    const { d, sent, settle } = deps();
    await resendInvitation(d, await circle("mill-road"), "ade@example.com", HQ);
    await settle();
    const { id } = (await db
      .prepare(
        "SELECT provider_id AS id FROM email_log WHERE to_email = 'ade@example.com'",
      )
      .first<{ id: string }>())!;
    sent.length = 0;
    const bounce = { type: "email.bounced", data: { email_id: id } };
    await recordEvent(d, bounce);
    await recordEvent(d, bounce); // told once

    const [ade] = await team(db, await circle("mill-road"));
    expect(ade).toMatchObject({
      email: "ade@example.com",
      acceptedAt: null,
      invitationStatus: "bounced",
      invitedAt: expect.any(String),
    });
    // Ade was invited by Sam, who commissioned them.
    expect(sent.map((e) => [e.to, e.subject])).toEqual([
      ["sam@example.com", "Your invitation to ade@example.com didn't arrive"],
    ]);
    expect(sent[0]!.html).toContain(
      "https://www.example.com/circle/mill-road/team",
    );
  });

  it("tells no one about a bounce once they've signed in", async () => {
    const { d, sent } = deps();
    await db
      .prepare(
        "INSERT INTO email_log (kind, to_email, provider_id) VALUES ('member_added', 'kit@example.com', 're_k')",
      )
      .run();
    await recordEvent(d, { type: "email.bounced", data: { email_id: "re_k" } });
    expect(sent).toEqual([]);
  });
});

describe("the hourly walking-with emails", () => {
  const run = async (now = NOW) => {
    const { d, sent } = deps(now);
    await sendWalkWithEmails(d);
    return sent.map((e) => [e.to, e.subject]);
  };
  const released = [
    ["ade@example.com", "Mill Road is yours to lead now"],
    ["hannah@example.com", "You're no longer walking with Mill Road"],
    ["sam@example.com", "You're no longer walking with Mill Road"],
  ];

  it("releases a Circle after its 3rd gathering, telling both Pairs once", async () => {
    await goLive();
    await held("mill", 3);
    const { d, sent } = deps();
    await sendWalkWithEmails(d);
    expect(isWalking(await circle("mill-road"), later(1))).toBe(false);
    expect(sent.map((e) => [e.to, e.subject])).toEqual(released);
    expect(sent[0]!.text).toContain("Mill Road has held 3 gatherings");
    expect(sent[0]!.text).toContain("hannah@example.com, sam@example.com");
    const logged = await db
      .prepare(
        "SELECT action, actor_email AS actor FROM audit_log WHERE subject = 'mill-road'",
      )
      .all<{ action: string; actor: string }>();
    expect(logged.results).toContainEqual({
      action: "circle.released_after_gatherings",
      actor: JOB_ACTOR,
    });
    expect(await run(later(1))).toEqual([]);
  });

  it("keeps walking with a Circle past its gatherings once it's been extended", async () => {
    await goLive();
    const { d } = deps();
    await setWalkWith(
      d,
      await circle("mill-road"),
      "extend",
      "sam@example.com",
    );
    await held("mill", 3);
    await run();
    const mill = await circle("mill-road");
    expect(isWalking(mill, later(1))).toBe(true);
    expect((await walkWith(db, mill, NOW)).gatheringsLeft).toBeNull();
    // Its date still ends it: 9 months on, both are told.
    expect(await run(later(290))).toEqual(released);
  });

  it("tells both Pairs when the time runs out, once", async () => {
    await goLive();
    expect(await run(later(200))).toEqual(released);
    expect(await run(later(201))).toEqual([]);
  });

  it("reminds the mentor before it's released: one gathering left, or two weeks before", async () => {
    await goLive();
    await held("mill", 2);
    await db
      .prepare(
        `INSERT INTO gatherings (id, circle_id, starts_at, capacity, status, created_by)
         VALUES ('next', 'mill', ?, 10, 'open', 'hq')`,
      )
      .bind(dbTime(later(400)))
      .run();
    const { d, sent } = deps();
    await sendWalkWithEmails(d);
    expect(sent.map((e) => [e.to, e.subject])).toEqual([
      [
        "hannah@example.com",
        "Your time as Mill Road's Mentor Pair is nearly done",
      ],
      [
        "sam@example.com",
        "Your time as Mill Road's Mentor Pair is nearly done",
      ],
    ]);
    expect(sent[0]!.text).toContain("after its next one");
    expect(sent[0]!.text).toContain("/circle/mill-road/team");
    expect(await run(later(1))).toEqual([]);

    // Extended: reminded again two weeks before the new date, not before.
    await setWalkWith(
      d,
      await circle("mill-road"),
      "extend",
      "sam@example.com",
    );
    const until = new Date((await circle("mill-road")).walkWithUntil!);
    const daysTo = (until.getTime() - NOW.getTime()) / 86_400_000;
    expect(await run(later(daysTo - 20))).toEqual([]);
    expect(await run(later(daysTo - 10))).toHaveLength(2);
    expect(await run(later(daysTo - 9))).toEqual([]);
  });

  it("tells the mentor of a warning sign once while it lasts", async () => {
    // Not signed in a week after being commissioned.
    expect(await run(later(3))).toEqual([]);
    const { d, sent } = deps(later(8));
    await sendWalkWithEmails(d);
    expect(sent.map((e) => [e.to, e.subject])).toEqual([
      ["hannah@example.com", "How Mill Road is doing"],
      ["sam@example.com", "How Mill Road is doing"],
    ]);
    expect(sent[0]!.text).toContain("haven't signed in yet");
    expect(await run(later(9))).toEqual([]);

    // Live, but no date opened for three weeks.
    await createSession(db, "ade@example.com", later(10));
    const noDate = deps(later(25));
    await sendWalkWithEmails(noDate.d);
    expect(noDate.sent).toHaveLength(2);
    expect(noDate.sent[0]!.text).toContain("hasn't opened a date yet");
    expect(await run(later(26))).toEqual([]);

    // Cleared by a date opening, then back: told again.
    await db
      .prepare(
        `INSERT INTO gatherings (id, circle_id, starts_at, capacity, status, created_by)
         VALUES ('next', 'mill', ?, 10, 'open', 'hq')`,
      )
      .bind(dbTime(later(40)))
      .run();
    expect(await run(later(27))).toEqual([]);
    await db.prepare("DELETE FROM gatherings WHERE id = 'next'").run();
    expect(await run(later(28))).toHaveLength(2);
  });

  it("emails no one about a Circle with no mentor: it's HQ's, on /admin", async () => {
    await db
      .prepare("UPDATE circles SET status = 'paused' WHERE id = 'romsey'")
      .run();
    expect(await run(later(8))).toEqual([]);
  });
});

describe("mentorSigns", () => {
  const base = {
    name: "Mill Road",
    pairNames: "Ade & Jo",
    status: "active" as const,
    createdAt: dbTime(NOW),
    held: 1,
    lastHeldAt: dbTime(NOW),
    nextAt: null,
    keepsFilling: false,
  };
  it("gives a Circle some time before it says anything", () => {
    expect(mentorSigns(base, later(20))).toEqual([]);
    expect(mentorSigns(base, later(22)).map((s) => s.key)).toEqual(["no-date"]);
    expect(
      mentorSigns({ ...base, nextAt: dbTime(later(30)) }, later(22)),
    ).toEqual([]);
    expect(
      mentorSigns({ ...base, keepsFilling: true, nextAt: "x" }, NOW).map(
        (s) => s.key,
      ),
    ).toEqual(["filling"]);
  });
});

describe("walkEnds", () => {
  const until = "2027-06-01T12:00:00Z";
  it("says what ends it, in words", () => {
    expect(walkEnds({ until, gatheringsLeft: 2 }, "Europe/London")).toBe(
      "for 2 more gatherings, or until Tuesday 1 June if that comes first",
    );
    expect(walkEnds({ until, gatheringsLeft: 1 }, "Europe/London")).toBe(
      "for one more gathering, or until Tuesday 1 June if that comes first",
    );
    expect(walkEnds({ until, gatheringsLeft: null }, "Europe/London")).toBe(
      "until Tuesday 1 June",
    );
    expect(walkEnds({ until: null, gatheringsLeft: 3 }, "Europe/London")).toBe(
      "for the first 3 gatherings, or 6 months if that comes first",
    );
    expect(walkEnds({ until, gatheringsLeft: 0 }, "Europe/London")).toContain(
      "released within the hour",
    );
  });
});
