// Inviting someone to lead, and what goes wrong with it: the invitation's
// sign-in link, HQ changing the email a Pair signs in with (src/lib/server/
// member-email.ts), and commissioning the same Pair twice. Correcting and
// resending invitations, and bounces, are in discipling.test.ts.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import {
  createLoginToken,
  createSession,
  loadViewer,
  maySignIn,
  redeemLoginToken,
  sessionEmail,
  signInUrl,
} from "../lib/server/auth";
import type { Email } from "../lib/server/email";
import { commission } from "../lib/server/growth";
import { startCircle } from "../lib/server/hq";
import { maskEmail, moveMemberEmail } from "../lib/server/member-email";
import type { Deps } from "../lib/server/places";
import { circleBySlug } from "../lib/server/workspace";
import { testDatabase } from "./helpers/d1";

let db: D1Database;
let dispose: () => Promise<void>;
const NOW = new Date("2026-12-09T20:00:00Z");
const HQ = "hello@example.com";

beforeAll(async () => {
  ({ db, dispose } = await testDatabase());
}, 60_000);
afterAll(() => dispose?.());

// Romsey (Sam, signed in; Hannah, not yet) commissioned Mill Road (Ade, signed
// in). Sam is also an apprentice at Mill Road.
beforeEach(async () => {
  await db.batch(
    [
      "DELETE FROM audit_log",
      "DELETE FROM email_log",
      "DELETE FROM sessions",
      "DELETE FROM login_tokens",
      "DELETE FROM circle_members",
      "DELETE FROM people",
      "DELETE FROM circles",
      `INSERT INTO circles (id, slug, name, city, city_key, pair_names, status, created_by,
                            rhythm_week, rhythm_weekday, rhythm_time)
       VALUES ('romsey', 'romsey', 'Romsey', 'Cambridge', 'cambridge', 'Sam & Hannah', 'active', 'hq',
               'first', 'Thursday', '19:30')`,
      `INSERT INTO circles (id, slug, name, city, city_key, pair_names, status, created_by, parent_circle_id)
       VALUES ('mill', 'mill-road', 'Mill Road', 'Cambridge', 'cambridge', 'Ade & Jo', 'active', 'sam@example.com', 'romsey')`,
      `INSERT INTO circle_members (circle_id, email, name, role, accepted_at, invited_by) VALUES
         ('romsey', 'sam@example.com', 'Sam', 'pair', '2026-11-01T00:00:00Z', NULL),
         ('romsey', 'hannah@example.com', 'Hannah', 'pair', NULL, '${HQ}'),
         ('mill', 'ade@example.com', 'Ade', 'pair', '2026-11-01T00:00:00Z', 'sam@example.com'),
         ('mill', 'sam@example.com', 'Sam', 'apprentice', '2026-11-01T00:00:00Z', 'ade@example.com')`,
      "INSERT INTO people (id, name, email) VALUES (1, 'Sam Example', 'sam.new@example.com')",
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
      return `re_${sent.length}`;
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
const team = async (circleId: string) =>
  (
    await db
      .prepare(
        "SELECT email, role, accepted_at AS acceptedAt, person_id AS personId FROM circle_members WHERE circle_id = ? ORDER BY email",
      )
      .bind(circleId)
      .all<{
        email: string;
        role: string;
        acceptedAt: string | null;
        personId: number | null;
      }>()
  ).results;
const audits = async (action: string) =>
  (
    await db
      .prepare(
        "SELECT actor_email AS actor, circle_id AS circleId, subject, detail FROM audit_log WHERE action = ? ORDER BY circle_id",
      )
      .bind(action)
      .all<Record<string, string>>()
  ).results;

const newPair = {
  name: "Chesterton",
  area: "",
  city: "Cambridge",
  country: "GB",
  timezone: "Europe/London",
  pairNames: "Kim & Lee",
  email1: "kim@example.com",
  email2: "lee@exmaple.com", // a typo
};

describe("an invitation's sign-in link", () => {
  it("opens the sign-in page with their address filled in", () => {
    expect(signInUrl("https://www.example.com", "kim+wga@example.com")).toBe(
      "https://www.example.com/sign-in?email=kim%2Bwga%40example.com",
    );
  });

  it("names the address to sign in with", async () => {
    const { d, sent, settle } = deps();
    await commission(
      d,
      await circle("romsey"),
      newPair,
      "sam@example.com",
      true,
    );
    await settle();
    const kim = sent.find((e) => e.to === "kim@example.com")!;
    expect(kim.text).toContain("we'll email a link to kim@example.com");
    expect(kim.html).toContain(
      "https://www.example.com/sign-in?email=kim%40example.com",
    );
  });
});

describe("HQ changing the email someone signs in with", () => {
  it("moves them in every Circle they lead, signs the old address out, and tells both", async () => {
    const { d, sent, settle } = deps();
    const oldSession = await createSession(db, "sam@example.com", NOW);
    const oldLink = await createLoginToken(db, "sam@example.com", NOW);

    const result = await moveMemberEmail(
      d,
      { from: " Sam@Example.com ", to: "Sam.New@Example.com" },
      HQ,
    );
    await settle();
    expect(result).toEqual({
      ok: true,
      circles: ["Mill Road", "Romsey"],
      signedOut: 1,
    });

    // Roles kept; not signed in until the new address proves itself; linked
    // to their own attendance under the new address.
    expect(await team("romsey")).toEqual([
      {
        email: "hannah@example.com",
        role: "pair",
        acceptedAt: null,
        personId: null,
      },
      {
        email: "sam.new@example.com",
        role: "pair",
        acceptedAt: null,
        personId: 1,
      },
    ]);
    expect((await team("mill"))[1]).toMatchObject({
      email: "sam.new@example.com",
      role: "apprentice",
    });

    // The old address can't sign in, or use a session or link it had.
    expect(await sessionEmail(db, oldSession, NOW)).toBeNull();
    expect(await redeemLoginToken(db, oldLink!, NOW)).toBeNull();
    expect(await maySignIn(db, "sam@example.com", [])).toBe(false);
    expect(await maySignIn(db, "sam.new@example.com", [])).toBe(true);
    expect(
      (await loadViewer(db, "sam.new@example.com", [])).circles.map(
        (c) => c.slug,
      ),
    ).toEqual(["mill-road", "romsey"]);

    // The new address gets a link to sign in; the old one is told where it
    // went, without the address in full.
    expect(sent.map((e) => [e.to, e.subject, e.replyTo])).toEqual([
      [
        "sam.new@example.com",
        "Sign in to Mill Road, Romsey with this address",
        HQ,
      ],
      ["sam@example.com", "Your sign-in to Where Grace Abounds has moved", HQ],
    ]);
    expect(sent[0]!.html).toContain("/sign-in?email=sam.new%40example.com");
    expect(sent[1]!.text).toContain("s•••@example.com");
    expect(sent[1]!.text).not.toContain("sam.new@example.com");
    expect(sent[1]!.text).toContain("If you didn't ask for this");

    expect(await audits("member.email_changed")).toEqual([
      {
        actor: HQ,
        circleId: "mill",
        subject: "sam.new@example.com",
        detail: JSON.stringify({ from: "sam@example.com", role: "apprentice" }),
      },
      {
        actor: HQ,
        circleId: "romsey",
        subject: "sam.new@example.com",
        detail: JSON.stringify({ from: "sam@example.com", role: "pair" }),
      },
    ]);
  });

  it("goes live again when the new address signs in", async () => {
    const { d } = deps();
    await moveMemberEmail(
      d,
      { from: "ade@example.com", to: "ade2@example.com" },
      HQ,
    );
    await createSession(db, "ade2@example.com", NOW);
    expect((await team("mill"))[0]).toMatchObject({
      email: "ade2@example.com",
      acceptedAt: expect.any(String),
    });
  });

  it("merges two places on one team into one, keeping the larger role", async () => {
    const { d } = deps();
    // Sam's new address is Ade's (say, a shared one): Mill Road keeps one
    // row, a Pair.
    const result = await moveMemberEmail(
      d,
      { from: "sam@example.com", to: "ade@example.com" },
      HQ,
    );
    expect(result.ok).toBe(true);
    expect(await team("mill")).toEqual([
      expect.objectContaining({ email: "ade@example.com", role: "pair" }),
    ]);

    // And the other way: an apprentice's place merging into a Pair's keeps Pair.
    await db
      .prepare(
        "INSERT INTO circle_members (circle_id, email, role) VALUES ('mill', 'jo@example.com', 'apprentice')",
      )
      .run();
    await moveMemberEmail(
      d,
      { from: "ade@example.com", to: "jo@example.com" },
      HQ,
    );
    expect(await team("mill")).toEqual([
      expect.objectContaining({ email: "jo@example.com", role: "pair" }),
    ]);
  });

  it("doesn't email an address that was never used: it may be a typo, and a stranger's", async () => {
    const { d, sent, settle } = deps();
    await moveMemberEmail(
      d,
      { from: "hannah@example.com", to: "hannah@example.org" },
      HQ,
    );
    await settle();
    expect(sent.map((e) => e.to)).toEqual(["hannah@example.org"]);
  });

  it("refuses what it can't do", async () => {
    const { d, sent, settle } = deps();
    const same = await moveMemberEmail(
      d,
      { from: "sam@example.com", to: "SAM@example.com" },
      HQ,
    );
    const bad = await moveMemberEmail(
      d,
      { from: "sam@example.com", to: "sam@" },
      HQ,
    );
    const nobody = await moveMemberEmail(
      d,
      { from: "who@example.com", to: "new@example.com" },
      HQ,
    );
    await settle();
    expect([same, bad, nobody].map((r) => r.ok)).toEqual([false, false, false]);
    expect(sent).toEqual([]);
    expect(await audits("member.email_changed")).toEqual([]);
  });

  it("shows an address without giving it away", () => {
    expect(maskEmail("jo.smith@gmail.com")).toBe("j•••@gmail.com");
  });
});

describe("commissioning the same Pair twice", () => {
  it("is refused, by a Pair or by HQ, while the first Circle waits for them", async () => {
    const { d } = deps();
    const romsey = await circle("romsey");
    expect(
      (await commission(d, romsey, newPair, "sam@example.com", true)).ok,
    ).toBe(true);
    const again = await commission(d, romsey, newPair, "sam@example.com", true);
    expect(again).toEqual({
      ok: false,
      problem: expect.stringContaining(
        "kim@example.com has already been invited to lead Chesterton",
      ),
    });
    const byHq = await startCircle(
      d,
      { ...newPair, city: "Ely", country: "", timezone: "", parentSlug: "" },
      { week: "first", weekday: "Friday", time: "19:00" },
      HQ,
    );
    expect(byHq.ok).toBe(false);
    const { n } = (await db
      .prepare("SELECT COUNT(*) AS n FROM circles WHERE name = 'Chesterton'")
      .first<{ n: number }>())!;
    expect(n).toBe(1);

    // Once they've signed in, they can be commissioned again (a second Circle).
    await createSession(db, "kim@example.com", NOW);
    expect(
      (
        await commission(
          d,
          romsey,
          { ...newPair, email2: "" },
          "sam@example.com",
          true,
        )
      ).ok,
    ).toBe(true);
  });
});
