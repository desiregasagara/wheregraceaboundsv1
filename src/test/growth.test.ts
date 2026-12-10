import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import type { Email } from "../lib/server/email";
import {
  childrenOf,
  commission,
  inviteToHost,
  keepsFilling,
  makeApprentice,
  mayCommission,
  members,
  readyToLead,
} from "../lib/server/growth";
import type { Deps } from "../lib/server/places";
import { circleBySlug } from "../lib/server/workspace";
import { testDatabase } from "./helpers/d1";

let db: D1Database;
let dispose: () => Promise<void>;
const NOW = new Date("2026-12-12T12:00:00Z");
const ACTOR = "pair@example.com";

beforeAll(async () => {
  ({ db, dispose } = await testDatabase());
}, 60_000);
afterAll(() => dispose?.());

// Cambridge has held three gatherings. Ada came to all three (a regular), Ben
// to one, and Ada brought Ben.
beforeEach(async () => {
  await db.batch(
    [
      "DELETE FROM audit_log",
      "DELETE FROM email_log",
      "DELETE FROM rsvps",
      "DELETE FROM gatherings",
      "DELETE FROM circle_members",
      "DELETE FROM people",
      "DELETE FROM circles",
      `INSERT INTO circles (id, slug, name, city, city_key, pair_names, status, created_by,
                            rhythm_week, rhythm_weekday, rhythm_time, rhythm_paused_months)
       VALUES ('cam', 'cambridge', 'Cambridge', 'Cambridge', 'cambridge', 'Des & Yolanda', 'active',
               'hq', 'second', 'Friday', '19:00', 'January')`,
      "INSERT INTO circle_members (circle_id, email, role) VALUES ('cam', 'pair@example.com', 'pair')",
      `INSERT INTO gatherings (id, circle_id, starts_at, capacity, status, created_by) VALUES
         ('g1', 'cam', '2026-09-11T18:00:00Z', 2, 'completed', 'hq'),
         ('g2', 'cam', '2026-10-09T18:00:00Z', 2, 'completed', 'hq'),
         ('g3', 'cam', '2026-11-13T19:00:00Z', 2, 'completed', 'hq')`,
      `INSERT INTO people (id, name, email) VALUES
         (1, 'Ada Lovelace', 'ada@example.com'), (2, 'Ben', 'ben@example.com'), (3, 'Cy', NULL)`,
      `INSERT INTO rsvps (gathering_id, person_id, source, status, attended, invited_by_person_id) VALUES
         ('g1', 1, 'public', 'confirmed', 1, NULL), ('g2', 1, 'public', 'confirmed', 1, NULL),
         ('g3', 1, 'public', 'confirmed', 1, NULL), ('g3', 2, 'friend_link', 'confirmed', 1, 1),
         ('g1', 3, 'public', 'confirmed', 1, NULL), ('g2', 3, 'public', 'confirmed', 1, NULL),
         ('g3', 3, 'public', 'confirmed', 1, NULL)`,
    ].map((sql) => db.prepare(sql)),
  );
});

function deps() {
  const sent: Email[] = [];
  const pending: Promise<unknown>[] = [];
  const d: Deps = {
    db,
    now: NOW,
    linkSecret: "s",
    siteUrl: "https://www.example.com",
    concernEmail: "hello@example.com",
    send: async (email) => {
      sent.push(email);
      return "re_1";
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
const cambridge = async () => (await circleBySlug(db, "cambridge"))!;

describe("regulars who might be ready", () => {
  it("are the city's regulars at this Circle with an email, not already leading", async () => {
    const ready = await readyToLead(db, await cambridge());
    // Cy is a regular too, but has no email to invite.
    expect(ready.map((r) => [r.name, r.ofRecent, r.brought])).toEqual([
      ["Ada Lovelace", 3, 1],
    ]);
    await db
      .prepare(
        "INSERT INTO circle_members (circle_id, email, role) VALUES ('cam', 'ada@example.com', 'apprentice')",
      )
      .run();
    expect(await readyToLead(db, await cambridge())).toEqual([]);
  });
});

describe("apprentices", () => {
  it("adds someone as an apprentice and invites them to sign in", async () => {
    const { d, sent, settle } = deps();
    expect(await makeApprentice(d, await cambridge(), 1, ACTOR)).toBe(true);
    await settle();
    expect(
      (await members(db, await cambridge())).map((m) => [m.email, m.role]),
    ).toEqual([
      ["pair@example.com", "pair"],
      ["ada@example.com", "apprentice"],
    ]);
    expect(sent[0]).toMatchObject({ to: "ada@example.com", replyTo: ACTOR });
    expect(sent[0]!.text).toContain("Hi Ada,");
    expect(sent[0]!.text).toContain(
      "https://www.example.com/sign-in?email=ada%40example.com",
    );
    // Not twice, not without an email, not someone who's never come.
    expect(await makeApprentice(d, await cambridge(), 1, ACTOR)).toBe(false);
    expect(await makeApprentice(d, await cambridge(), 3, ACTOR)).toBe(false);
    await db
      .prepare(
        "INSERT INTO people (id, name, email) VALUES (9, 'Stranger', 's@example.com')",
      )
      .run();
    expect(await makeApprentice(d, await cambridge(), 9, ACTOR)).toBe(false);
  });

  it("invites someone to host, from the Pair", async () => {
    const { d, sent, settle } = deps();
    expect(await inviteToHost(d, await cambridge(), 2, ACTOR)).toBe(true);
    await settle();
    expect(sent[0]).toMatchObject({
      to: "ben@example.com",
      replyTo: ACTOR,
      subject: "Would you host a gathering?",
    });
    expect(sent[0]!.text).not.toMatch(/home/i);
  });
});

describe("commissioning a Pair", () => {
  const input = {
    name: "Mill Road",
    area: "Mill Road",
    city: "Cambridge",
    country: "GB",
    timezone: "Europe/London",
    pairNames: "Ade & Jo",
    email1: "Ade@Example.com",
    email2: "jo@example.com",
  };

  it("creates their Circle, pending, in the same city with the same rhythm, and emails them", async () => {
    const { d, sent, settle } = deps();
    const result = await commission(d, await cambridge(), input, ACTOR, false);
    expect(result).toEqual({ ok: true, slug: "mill-road" });
    await settle();
    const child = (await circleBySlug(db, "mill-road"))!;
    expect(child).toMatchObject({
      status: "pending",
      city: "Cambridge",
      area: "Mill Road",
      rhythmWeek: "second",
      pausedMonths: ["January"],
    });
    expect(sent.map((e) => e.to)).toEqual([
      "ade@example.com",
      "jo@example.com",
    ]);
    expect(sent[0]!.subject).toBe("Mill Road is ready for you");
    // The family tree.
    expect(
      await db
        .prepare(
          "SELECT generation FROM circle_generations WHERE circle_id = ?",
        )
        .bind(child.id)
        .first(),
    ).toEqual({ generation: 2 });
    // A second Circle of the same name gets its own link.
    expect(
      await commission(
        d,
        await cambridge(),
        { ...input, email1: "x@example.com", email2: "" },
        ACTOR,
        false,
      ),
    ).toEqual({ ok: true, slug: "mill-road-2" });
  });

  it("waits until the Circle has held three gatherings (HQ can always)", async () => {
    await db
      .prepare("UPDATE gatherings SET status = 'open' WHERE id = 'g3'")
      .run();
    const { d } = deps();
    expect(await mayCommission(db, await cambridge(), false)).toBe(false);
    expect(
      await commission(d, await cambridge(), input, ACTOR, false),
    ).toMatchObject({ ok: false });
    expect(await mayCommission(db, await cambridge(), true)).toBe(true);
  });

  it("refuses missing names and bad emails", async () => {
    const { d } = deps();
    expect(
      await commission(
        d,
        await cambridge(),
        { ...input, pairNames: " " },
        ACTOR,
        false,
      ),
    ).toMatchObject({ ok: false });
    expect(
      await commission(
        d,
        await cambridge(),
        { ...input, email1: "nope", email2: "" },
        ACTOR,
        false,
      ),
    ).toMatchObject({ ok: false });
    expect(
      await commission(
        d,
        await cambridge(),
        { ...input, email2: "ade@example.com" },
        ACTOR,
        false,
      ),
    ).toMatchObject({ ok: false });
  });
});

describe("the mentoring view", () => {
  it("shows how the Circles you started are doing, without their guests", async () => {
    const { d } = deps();
    await commission(
      d,
      await cambridge(),
      {
        name: "Mill Road",
        area: "",
        city: "Cambridge",
        country: "GB",
        timezone: "Europe/London",
        pairNames: "Ade & Jo",
        email1: "ade@example.com",
        email2: "",
      },
      ACTOR,
      false,
    );
    const child = (await circleBySlug(db, "mill-road"))!;
    await db.batch(
      [
        `INSERT INTO gatherings (id, circle_id, starts_at, capacity, status, created_by)
         VALUES ('m1', '${child.id}', '2026-11-20T19:00:00Z', 10, 'completed', 'x'),
                ('m2', '${child.id}', '2026-12-04T19:00:00Z', 10, 'completed', 'x')`,
        `INSERT INTO rsvps (gathering_id, person_id, source, status, attended) VALUES
           ('m1', 2, 'public', 'confirmed', 1), ('m2', 2, 'public', 'confirmed', 1),
           ('m2', 1, 'public', 'confirmed', 1)`,
      ].map((sql) => db.prepare(sql)),
    );
    expect(await childrenOf(db, await cambridge())).toEqual([
      {
        slug: "mill-road",
        name: "Mill Road",
        area: null,
        pairNames: "Ade & Jo",
        status: "pending",
        generation: 2,
        held: 2,
        lastCame: 2,
        lastChairs: 10,
        lastWhen: "Friday 4 December",
        cameBack: 1,
        walkWithUntil: null,
        walkWithExtendedAt: null,
      },
    ]);
  });
});

describe("a room that keeps filling", () => {
  it("prompts once the last three gatherings were full", async () => {
    // Each of the three had at least its 2 chairs taken.
    expect(await keepsFilling(db, await cambridge())).toBe(true);
  });

  it("counts a gathering as full when every chair was taken or people waited", async () => {
    await db.prepare("UPDATE gatherings SET capacity = 1").run();
    expect(await keepsFilling(db, await cambridge())).toBe(true);
    await db
      .prepare("UPDATE gatherings SET capacity = 5 WHERE id = 'g2'")
      .run();
    expect(await keepsFilling(db, await cambridge())).toBe(false);
  });
});
