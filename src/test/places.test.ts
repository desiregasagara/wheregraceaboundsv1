import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import type { Email } from "../lib/server/email";
import { friendToken } from "../lib/server/links";
import { sendStillComing } from "../lib/server/still-coming";
import {
  cancelPlace,
  placeForToken,
  requestPlace,
  seatFromOpenedChairs,
  type Deps,
  type PlaceRequest,
} from "../lib/server/places";
import { testDatabase } from "./helpers/d1";
import { testDeps } from "./helpers/deps";

let db: D1Database;
let dispose: () => Promise<void>;

const SECRET = "test-secret";
const WEEK_BEFORE = new Date("2026-12-04T12:00:00Z");
const DAY_BEFORE = new Date("2026-12-10T19:00:00Z");

beforeAll(async () => {
  ({ db, dispose } = await testDatabase());
}, 60_000);
afterAll(() => dispose?.());

beforeEach(async () => {
  await db.batch(
    [
      "DELETE FROM email_log",
      "DELETE FROM interest",
      "DELETE FROM rsvps",
      "DELETE FROM gatherings",
      "DELETE FROM circle_members",
      "DELETE FROM people",
      "DELETE FROM locations",
      "DELETE FROM circles",
      `INSERT INTO circles (id, slug, name, city, city_key, pair_names, status, created_by)
       VALUES ('cam', 'cambridge', 'Cambridge', 'Cambridge', 'cambridge', 'Désiré & Yolanda',
               'active', 'hq')`,
      `INSERT INTO locations (circle_id, label, address, is_default)
       VALUES ('cam', 'Usual', '1 Example Street', 1)`,
      `INSERT INTO circle_members (circle_id, email, role) VALUES ('cam', 'pair@example.com', 'pair')`,
      `INSERT INTO gatherings (id, circle_id, starts_at, capacity, created_by)
       VALUES ('cambridge-2026-12-11', 'cam', '2026-12-11T19:00:00Z', 2, 'hq')`,
    ].map((sql) => db.prepare(sql)),
  );
});

/** Deps with a fake email service; `settle` waits for the after-reply work. */
const deps = (now: Date) => testDeps(db, now, { linkSecret: SECRET });

const ask = (
  d: Deps,
  name: string,
  via: PlaceRequest["via"] = { kind: "city", city: "Cambridge" },
) =>
  requestPlace(d, {
    name,
    email: `${name.split(" ")[0]!.toLowerCase()}@example.com`,
    via,
  });

const cancelLink = (email: Email) => /\/cancel\?t=(\S+)/.exec(email.text)![1]!;

describe("asking for a place from the homepage", () => {
  it("seats someone and emails them their seat, with cancel and friend links", async () => {
    const { d, sent, settle } = deps(WEEK_BEFORE);
    const result = await ask(d, "Priya Shah");
    await settle();
    expect(result).toEqual({
      outcome: "seated",
      gathering: expect.objectContaining({
        id: "cambridge-2026-12-11",
        when: "Friday 11 December, 7pm",
        circleName: "Cambridge",
      }),
    });
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      to: "priya@example.com",
      subject: "Your seat for Friday 11 December",
      replyTo: "pair@example.com",
    });
    expect(sent[0]!.text).toContain(
      "We'll email you the location two days before.",
    );
    expect(sent[0]!.text).toMatch(/\/g\/cambridge-2026-12-11\?from=/);
    expect(sent[0]!.text).toContain(
      "Your hosts for the evening are Désiré & Yolanda",
    );
    // Logged with what it said, for HQ's email log.
    expect(
      await db
        .prepare(
          "SELECT kind, subject, html IS NOT NULL AS kept FROM email_log WHERE kind = 'seated'",
        )
        .first(),
    ).toEqual({ kind: "seated", subject: sent[0]!.subject, kept: 1 });
  });

  it("waitlists once the room is full", async () => {
    const { d, sent, settle } = deps(WEEK_BEFORE);
    await ask(d, "One");
    await ask(d, "Two");
    expect((await ask(d, "Three")).outcome).toBe("waitlisted");
    await settle();
    expect(sent.at(-1)!.subject).toBe(
      "You're on the waitlist for Friday 11 December",
    );
  });

  it("notes the city when there's no Circle there, and says so", async () => {
    const { d, sent, settle } = deps(WEEK_BEFORE);
    expect(await ask(d, "Leo", { kind: "city", city: "Leeds" })).toEqual({
      outcome: "interest",
      city: "Leeds",
    });
    await settle();
    expect(
      await db.prepare("SELECT city, city_key FROM interest").first(),
    ).toEqual({ city: "Leeds", city_key: "leeds" });
    expect(sent[0]!.text).toContain(
      "There isn't a Where Grace Abounds gathering in Leeds yet.",
    );
  });

  it("doesn't email again when someone signs up twice", async () => {
    const { d, sent, settle } = deps(WEEK_BEFORE);
    await ask(d, "Priya");
    expect((await ask(d, "Priya")).outcome).toBe("already");
    await settle();
    expect(sent).toHaveLength(1);
  });

  it("keeps someone's place rather than seating them again at a later date", async () => {
    await db
      .prepare(
        `INSERT INTO gatherings (id, circle_id, starts_at, capacity, created_by)
         VALUES ('cambridge-2027-01-08', 'cam', '2027-01-08T19:00:00Z', 14, 'hq')`,
      )
      .run();
    const { d } = deps(WEEK_BEFORE);
    await ask(d, "Priya");
    await ask(d, "Tom"); // December is now full
    expect(await ask(d, "Priya")).toMatchObject({
      outcome: "already",
      gathering: { id: "cambridge-2026-12-11" },
    });
    expect(await db.prepare("SELECT COUNT(*) AS n FROM rsvps").first()).toEqual(
      { n: 2 },
    );
    // Someone new goes to January, the next gathering with a chair.
    expect(await ask(d, "Wes")).toMatchObject({
      outcome: "seated",
      gathering: { id: "cambridge-2027-01-08" },
    });
  });

  it("sends the address straight away to someone seated within 48 hours", async () => {
    const { d, sent, settle } = deps(DAY_BEFORE);
    await ask(d, "Late Lou");
    await settle();
    expect(sent.map((e) => e.subject)).toEqual([
      "Your seat for Friday 11 December",
      "Where we're meeting on Friday",
    ]);
  });

  it("asks the Pair first when the Circle approves first-timers", async () => {
    await db.prepare("UPDATE circles SET approve_first_timers = 1").run();
    const { d, sent, settle } = deps(WEEK_BEFORE);
    expect((await ask(d, "New Nia")).outcome).toBe("pending");
    await settle();
    expect(sent.map((e) => [e.to, e.subject])).toEqual([
      ["new@example.com", "Thank you for asking to come on Friday 11 December"],
      ["pair@example.com", "New Nia would like to come on Friday 11 December"],
    ]);
  });

  it("refuses a missing name, a bad email or no city", async () => {
    const { d } = deps(WEEK_BEFORE);
    expect(
      await requestPlace(d, {
        name: " ",
        email: "a@b.co",
        via: { kind: "city", city: "Cambridge" },
      }),
    ).toEqual({ outcome: "invalid", problem: "name" });
    expect(
      await requestPlace(d, {
        name: "A",
        email: "nope",
        via: { kind: "city", city: "Cambridge" },
      }),
    ).toEqual({ outcome: "invalid", problem: "email" });
    expect(
      await requestPlace(d, {
        name: "A",
        email: "a@b.co",
        via: { kind: "city", city: " " },
      }),
    ).toEqual({ outcome: "invalid", problem: "city" });
  });
});

describe("booking ahead", () => {
  const january = () =>
    db
      .prepare(
        `INSERT INTO gatherings (id, circle_id, starts_at, capacity, created_by)
         VALUES ('cambridge-2027-01-08', 'cam', '2027-01-08T19:00:00Z', 14, 'hq')`,
      )
      .run();

  it("seats someone on the evening they chose, with a calendar link", async () => {
    await january();
    const { d, sent, settle } = deps(WEEK_BEFORE);
    expect(
      await ask(d, "Priya", {
        kind: "city",
        city: "Cambridge",
        night: "2027-01-08",
      }),
    ).toMatchObject({
      outcome: "seated",
      gathering: { id: "cambridge-2027-01-08" },
    });
    await settle();
    expect(sent[0]!.text).toContain(
      "Google: https://www.example.com/calendar/add/google/cambridge-2027-01-08",
    );
  });

  it("lets someone with a place book another evening, but not the same one twice", async () => {
    await january();
    const { d } = deps(WEEK_BEFORE);
    await ask(d, "Priya");
    expect(
      await ask(d, "Priya", {
        kind: "city",
        city: "Cambridge",
        night: "2027-01-08",
      }),
    ).toMatchObject({ outcome: "seated" });
    expect(
      await ask(d, "Priya", {
        kind: "city",
        city: "Cambridge",
        night: "2027-01-08",
      }),
    ).toMatchObject({ outcome: "already" });
  });

  it("offers a share link's later date, but only that Circle's", async () => {
    await january();
    const { d } = deps(WEEK_BEFORE);
    expect(
      await ask(d, "Sam", {
        kind: "circle",
        slug: "cambridge",
        gatheringId: "cambridge-2027-01-08",
      }),
    ).toMatchObject({ gathering: { id: "cambridge-2027-01-08" } });
    // Another Circle's date, or nonsense, means the next one.
    expect(
      await ask(d, "Tom", {
        kind: "circle",
        slug: "cambridge",
        gatheringId: "somewhere-else",
      }),
    ).toMatchObject({ gathering: { id: "cambridge-2026-12-11" } });
  });
});

describe("share and friend links", () => {
  it("seats someone from a Circle's share link", async () => {
    const { d } = deps(WEEK_BEFORE);
    const result = await ask(d, "Sam", { kind: "circle", slug: "cambridge" });
    expect(result.outcome).toBe("seated");
    expect(await db.prepare("SELECT source FROM rsvps").first()).toEqual({
      source: "share_link",
    });
  });

  it("notes interest when the Circle has no date open, and refuses unknown Circles", async () => {
    await db.prepare("UPDATE gatherings SET status = 'cancelled'").run();
    const { d } = deps(WEEK_BEFORE);
    expect(await ask(d, "Sam", { kind: "circle", slug: "cambridge" })).toEqual({
      outcome: "interest",
      city: "Cambridge",
    });
    expect(await ask(d, "Sam", { kind: "circle", slug: "nowhere" })).toEqual({
      outcome: "closed",
    });
  });

  it("records who brought a friend, and refuses forged links", async () => {
    const { d } = deps(WEEK_BEFORE);
    await ask(d, "Priya");
    const priya = (await db
      .prepare("SELECT id FROM people WHERE name = 'Priya'")
      .first<{ id: number }>())!.id;
    const token = await friendToken(SECRET, priya, "cambridge-2026-12-11");

    const friend = await ask(d, "Femi", {
      kind: "friend",
      gatheringId: "cambridge-2026-12-11",
      token,
    });
    expect(friend.outcome).toBe("seated");
    expect(
      await db
        .prepare(
          "SELECT r.source, r.invited_by_person_id AS by FROM rsvps r JOIN people p ON p.id = r.person_id WHERE p.name = 'Femi'",
        )
        .first(),
    ).toEqual({ source: "friend_link", by: priya });

    const forged = await friendToken("wrong", priya, "cambridge-2026-12-11");
    expect(
      await ask(d, "Fake", {
        kind: "friend",
        gatheringId: "cambridge-2026-12-11",
        token: forged,
      }),
    ).toEqual({ outcome: "invalid", problem: "link" });
  });
});

describe("friend links keep friends at the same Circle", () => {
  beforeEach(async () => {
    await db.batch(
      [
        `INSERT INTO gatherings (id, circle_id, starts_at, capacity, created_by)
         VALUES ('cambridge-2027-02-12', 'cam', '2027-02-12T19:00:00Z', 14, 'hq')`,
        `INSERT INTO circles (id, slug, name, city, city_key, pair_names, status, created_by)
         VALUES ('mill', 'mill-road', 'Mill Road', 'Cambridge', 'cambridge', 'Ade & Jo', 'active', 'hq')`,
        `INSERT INTO gatherings (id, circle_id, starts_at, capacity, created_by)
         VALUES ('mill-2027-02-12', 'mill', '2027-02-12T19:00:00Z', 14, 'hq')`,
      ].map((sql) => db.prepare(sql)),
    );
  });

  it("offers the same Circle's next date once the evening has passed, still crediting the friend", async () => {
    const { d } = deps(WEEK_BEFORE);
    await ask(d, "Priya");
    const priya = (await db
      .prepare("SELECT id FROM people WHERE name = 'Priya'")
      .first<{ id: number }>())!.id;
    const token = await friendToken(SECRET, priya, "cambridge-2026-12-11");
    const later = deps(new Date("2026-12-20T12:00:00Z")).d;
    const result = await requestPlace(later, {
      name: "Femi",
      email: "femi@example.com",
      via: {
        kind: "friend",
        gatheringId: "cambridge-2026-12-11",
        token,
        instead: "cambridge-2027-02-12",
      },
    });
    expect(result).toMatchObject({
      outcome: "seated",
      gathering: { id: "cambridge-2027-02-12" },
    });
    expect(
      await db
        .prepare(
          "SELECT invited_by_person_id AS by FROM rsvps r JOIN people p ON p.id = r.person_id WHERE p.name = 'Femi'",
        )
        .first(),
    ).toEqual({ by: priya });
  });

  it("won't move a friend to another Circle", async () => {
    const { d } = deps(WEEK_BEFORE);
    await ask(d, "Priya");
    const priya = (await db
      .prepare("SELECT id FROM people WHERE name = 'Priya'")
      .first<{ id: number }>())!.id;
    const token = await friendToken(SECRET, priya, "cambridge-2026-12-11");
    expect(
      await requestPlace(d, {
        name: "Femi",
        email: "femi@example.com",
        via: {
          kind: "friend",
          gatheringId: "cambridge-2026-12-11",
          token,
          instead: "mill-2027-02-12",
        },
      }),
    ).toEqual({ outcome: "invalid", problem: "link" });
  });
});

describe("cancelling", () => {
  it("shows what the link is for, then cancels and passes the chair on", async () => {
    const { d, sent, settle } = deps(WEEK_BEFORE);
    await ask(d, "One");
    await ask(d, "Two");
    await ask(d, "Waiting Wes");
    await settle();
    const token = cancelLink(sent[0]!);

    expect(await placeForToken(db, SECRET, token)).toMatchObject({
      name: "One",
      status: "confirmed",
    });
    sent.length = 0;
    expect(await cancelPlace(d, token)).toMatchObject({ cancelled: true });
    await settle();
    expect(sent.map((e) => [e.to, e.subject])).toEqual([
      ["waiting@example.com", "A chair is yours for Friday 11 December"],
      ["pair@example.com", "One can't come on Friday 11 December"],
    ]);
    expect(sent[1]!.text).toContain(
      "Waiting Wes was next on the waitlist and has been given the chair.",
    );

    // The link is used up.
    expect(await placeForToken(db, SECRET, token)).toBeNull();
    expect(await cancelPlace(d, token)).toEqual({ cancelled: false });
  });

  it("sends the address straight away to someone given a chair within 48 hours", async () => {
    const week = deps(WEEK_BEFORE);
    await ask(week.d, "One");
    await ask(week.d, "Two");
    await ask(week.d, "Waiting Wes");
    await week.settle();
    const token = cancelLink(week.sent[0]!);

    const late = deps(DAY_BEFORE);
    await cancelPlace(late.d, token);
    await late.settle();
    const toWes = late.sent
      .filter((e) => e.to === "waiting@example.com")
      .map((e) => e.subject);
    expect(toWes).toEqual([
      "A chair is yours for Friday 11 December",
      "Where we're meeting on Friday",
    ]);
    expect(
      late.sent.find((e) => e.subject.startsWith("A chair"))!.text,
    ).toContain("The location follows in a separate email shortly.");
  });
});

describe("kept chairs open two days before", () => {
  beforeEach(async () => {
    // December has 2 chairs; keep 1 for people the Pair invites.
    await db.prepare("UPDATE circles SET invite_chairs = 1").run();
  });

  it("lets the website have them once it's two days away", async () => {
    const { d } = deps(WEEK_BEFORE);
    expect(await ask(d, "Ada")).toMatchObject({ outcome: "seated" });
    expect(await ask(d, "Ben")).toMatchObject({ outcome: "waitlisted" });
    const { d: soon } = deps(DAY_BEFORE);
    expect(await ask(soon, "Cy")).toMatchObject({ outcome: "waitlisted" }); // Ben was first
  });

  it("seats and tells whoever was waiting from the website", async () => {
    const { d, settle } = deps(WEEK_BEFORE);
    await ask(d, "Ada");
    await ask(d, "Ben"); // waits: the other chair is kept
    await settle();
    // Too early: nothing changes.
    expect(await seatFromOpenedChairs(d)).toBe(0);
    const { d: soon, sent, settle: settleSoon } = deps(DAY_BEFORE);
    expect(await seatFromOpenedChairs(soon)).toBe(1);
    await settleSoon();
    expect(
      await db
        .prepare(
          "SELECT r.status FROM rsvps r JOIN people p ON p.id = r.person_id WHERE p.name = 'Ben'",
        )
        .first(),
    ).toEqual({ status: "confirmed" });
    expect(sent.map((e) => e.to)).toContain("ben@example.com");
  });
});

describe("holding two dates at a time", () => {
  const more = async () => {
    for (const [id, at] of [
      ["cambridge-2027-01-08", "2027-01-08T19:00:00Z"],
      ["cambridge-2027-02-12", "2027-02-12T19:00:00Z"],
    ]) {
      await db
        .prepare(
          "INSERT INTO gatherings (id, circle_id, starts_at, capacity, created_by) VALUES (?, 'cam', ?, 14, 'hq')",
        )
        .bind(id, at)
        .run();
    }
  };

  it("lets someone booking themselves hold two, and says which", async () => {
    await more();
    const { d } = deps(WEEK_BEFORE);
    const night = (night: string) =>
      ask(d, "Priya", { kind: "city", city: "Cambridge", night });
    await night("2026-12-11");
    await night("2027-01-08");
    expect(await night("2027-02-12")).toEqual({
      outcome: "limit",
      dates: ["Friday 11 December", "Friday 8 January"],
    });
    // Asking again for a date they hold still says they have it.
    expect(await night("2027-01-08")).toMatchObject({ outcome: "already" });
  });

  it("doesn't limit a host seating someone", async () => {
    await more();
    const { d } = deps(WEEK_BEFORE);
    for (const gatheringId of [
      "cambridge-2026-12-11",
      "cambridge-2027-01-08",
      "cambridge-2027-02-12",
    ]) {
      expect(
        await ask(d, "Priya", { kind: "pair", gatheringId }),
      ).toMatchObject({ outcome: "seated" });
    }
  });
});

describe("still coming?", () => {
  beforeEach(async () => {
    await db
      .prepare(
        "INSERT INTO gatherings (id, circle_id, starts_at, capacity, created_by) VALUES ('cambridge-2027-01-08', 'cam', '2027-01-08T19:00:00Z', 14, 'hq')",
      )
      .run();
  });
  const january = (name: string) =>
    ask(deps(WEEK_BEFORE).d, name, {
      kind: "city",
      city: "Cambridge",
      night: "2027-01-08",
    });

  it("asks, a week before, those who booked more than three weeks ahead", async () => {
    await january("Ada"); // booked 5 weeks ahead
    const { d: late } = deps(new Date("2026-12-28T12:00:00Z"));
    await ask(late, "Ben", {
      kind: "city",
      city: "Cambridge",
      night: "2027-01-08",
    });

    const { d, sent, settle } = deps(new Date("2027-01-02T12:00:00Z"));
    expect(await sendStillComing(d)).toBe(1);
    await settle();
    expect(sent.map((e) => [e.to, e.subject])).toEqual([
      ["ada@example.com", "Still coming on Friday 8 January?"],
    ]);
    expect(sent[0]!.text).toMatch(/I can't come any more:\n\S+\/cancel\?t=/);
    // Only once.
    expect(await sendStillComing(d)).toBe(0);
  });

  it("doesn't ask once the address is due", async () => {
    await january("Ada");
    const { d } = deps(new Date("2027-01-07T12:00:00Z"));
    expect(await sendStillComing(d)).toBe(0);
  });
});

describe("updates from our own email", () => {
  it("asks those who ticked the box, only when it's set up", async () => {
    const { d, sent, settle } = deps(WEEK_BEFORE);
    const withKit = { ...d, updatesByEmail: true };
    await requestPlace(withKit, {
      name: "Ada",
      email: "ada@example.com",
      via: { kind: "city", city: "Cambridge" },
      keepPosted: true,
    });
    await requestPlace(withKit, {
      name: "Ben",
      email: "ben@example.com",
      via: { kind: "city", city: "Cambridge" },
    });
    await requestPlace(d, {
      name: "Cy",
      email: "cy@example.com",
      via: { kind: "city", city: "Ely" },
      keepPosted: true,
    });
    await settle();
    const text = (to: string) => sent.find((e) => e.to === to)!.text;
    expect(text("ada@example.com")).toMatch(
      /Yes, send me the occasional update\nhttps:\/\/www\.example\.com\/updates\?t=\d+-/,
    );
    expect(text("ben@example.com")).not.toContain("/updates?t=");
    expect(text("cy@example.com")).not.toContain("/updates?t=");
  });

  it("sends the link on its own to someone who already has a place", async () => {
    const { d, sent, settle } = deps(WEEK_BEFORE);
    const withKit = { ...d, updatesByEmail: true };
    await ask(withKit, "Ada");
    await settle();
    sent.length = 0;
    const again = await requestPlace(withKit, {
      name: "Ada",
      email: "ada@example.com",
      via: { kind: "city", city: "Cambridge" },
      keepPosted: true,
    });
    await settle();
    expect(again.outcome).toBe("already");
    expect(sent).toHaveLength(1);
    expect(sent[0]!.subject).toBe("Confirm you'd like our updates");
    expect(sent[0]!.text).toMatch(/\/updates\?t=\d+-/);
  });
});
