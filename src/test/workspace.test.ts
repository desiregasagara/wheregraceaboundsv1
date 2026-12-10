import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import type { Email } from "../lib/server/email";
import { sendAddressEmails } from "../lib/server/address-emails";
import { sendGuestThanks } from "../lib/server/thanks-emails";
import { sendPairDigests } from "../lib/server/pair-digest";
import {
  requestPlace,
  seatWithoutEmail,
  type Deps,
} from "../lib/server/places";
import { whatsappMessages } from "../lib/server/whatsapp-messages";
import {
  addGathering,
  moveToLocation,
  addWalkIn,
  type NewGathering,
  cityNights,
  datesWithoutLocation,
  upcomingGatherings,
  approve,
  changeGathering,
  setPhotosUrl,
  circleBySlug,
  decline,
  markAttended,
  removeGuest,
  roster,
  saveInviteChairs,
  saveSettings,
  skipGathering,
  type Circle,
  type SettingsInput,
} from "../lib/server/workspace";
import {
  addPastSession,
  circlePeople,
  personHistory,
} from "../lib/server/people";
import {
  listLocations,
  removeLocation,
  saveLocation,
  type LocationInput,
} from "../lib/server/locations";
import { type GuestMessage, messageGuests } from "../lib/server/guest-messages";
import { testDatabase } from "./helpers/d1";
import { testDeps } from "./helpers/deps";

let db: D1Database;
let dispose: () => Promise<void>;
const WEEK_BEFORE = new Date("2026-12-04T12:00:00Z");
const ACTOR = "pair@example.com";

beforeAll(async () => {
  ({ db, dispose } = await testDatabase());
}, 60_000);
afterAll(() => dispose?.());

beforeEach(async () => {
  await db.batch(
    [
      "DELETE FROM audit_log",
      "DELETE FROM email_log",
      "DELETE FROM rsvps",
      "DELETE FROM gatherings",
      "DELETE FROM circle_members",
      "DELETE FROM people",
      "DELETE FROM locations",
      "DELETE FROM circles",
      `INSERT INTO circles (id, slug, name, city, city_key, pair_names, status, created_by)
       VALUES ('cam', 'cambridge', 'Cambridge', 'Cambridge', 'cambridge', 'Désiré & Yolanda',
               'active', 'hq'),
              ('ely', 'ely', 'Ely', 'Ely', 'ely', 'Lee & Kim', 'active', 'hq')`,
      `INSERT INTO locations (id, circle_id, label, address, capacity, is_default) VALUES
         (1, 'cam', 'The usual place', '1 Usual Street', 14, 1),
         (2, 'cam', 'Stephen & Alinafe''s', '9 Elsewhere Road', 10, 0)`,
      "INSERT INTO circle_members (circle_id, email, role) VALUES ('cam', 'pair@example.com', 'pair')",
      `INSERT INTO gatherings (id, circle_id, starts_at, capacity, status, created_by) VALUES
         ('cam-past-1', 'cam', '2026-09-11T18:00:00Z', 14, 'completed', 'hq'),
         ('cam-past-2', 'cam', '2026-10-09T18:00:00Z', 14, 'completed', 'hq'),
         ('cam-past-3', 'cam', '2026-11-13T19:00:00Z', 14, 'completed', 'hq'),
         ('cam-dec', 'cam', '2026-12-11T19:00:00Z', 2, 'open', 'hq'),
         ('ely-dec', 'ely', '2026-12-11T19:00:00Z', 2, 'open', 'hq')`,
    ].map((sql) => db.prepare(sql)),
  );
});

const deps = (now = WEEK_BEFORE) => testDeps(db, now);

const cambridge = async () => (await circleBySlug(db, "cambridge"))!;
const seatAt = (
  d: Deps,
  name: string,
  gatheringId = "cam-dec",
  pastCapacity = false,
) =>
  requestPlace(d, {
    name,
    email: `${name.toLowerCase()}@example.com`,
    via: { kind: "pair", gatheringId, pastCapacity },
  });
const rsvpId = async (name: string) =>
  (await db
    .prepare(
      "SELECT r.id FROM rsvps r JOIN people p ON p.id = r.person_id WHERE p.name = ? ORDER BY r.id DESC LIMIT 1",
    )
    .bind(name)
    .first<{ id: number }>())!.id;
const statusOf = async (name: string) =>
  (await db
    .prepare(
      "SELECT r.status FROM rsvps r JOIN people p ON p.id = r.person_id WHERE p.name = ? ORDER BY r.id DESC LIMIT 1",
    )
    .bind(name)
    .first<{ status: string }>())!.status;

describe("the roster", () => {
  it("shows first-timers, returning guests and regulars, and who brought whom", async () => {
    // Ada came to all three past gatherings; Ben to one.
    await db.batch(
      [
        "INSERT INTO people (id, name, email) VALUES (1, 'Ada', 'ada@example.com'), (2, 'Ben', 'ben@example.com')",
        `INSERT INTO rsvps (gathering_id, person_id, source, status, attended) VALUES
           ('cam-past-1', 1, 'backfill', 'confirmed', 1), ('cam-past-2', 1, 'backfill', 'confirmed', 1),
           ('cam-past-3', 1, 'backfill', 'confirmed', 1), ('cam-past-3', 2, 'backfill', 'confirmed', 1)`,
      ].map((sql) => db.prepare(sql)),
    );
    const { d } = deps();
    await seatAt(d, "Ada");
    await seatAt(d, "Ben");
    await db
      .prepare(
        `INSERT INTO people (id, name, email) VALUES (3, 'Cleo', 'cleo@example.com')`,
      )
      .run();
    await db
      .prepare(
        `INSERT INTO rsvps (gathering_id, person_id, source, status, invited_by_person_id)
         VALUES ('cam-dec', 3, 'friend_link', 'waitlist', 1)`,
      )
      .run();
    const guests = await roster(db, await cambridge(), "cam-dec");
    expect(guests.map((g) => g.newToCircle)).toEqual([false, false, true]);
    expect(guests.map((g) => [g.name, g.status, g.badge, g.broughtBy])).toEqual(
      [
        ["Ada", "confirmed", "regular", null],
        ["Ben", "confirmed", "returning", null],
        ["Cleo", "waitlist", "first time", "Ada"],
      ],
    );
    // Someone who's only been to another Circle in the city is returning,
    // but new to this one.
    await db.batch(
      [
        `INSERT INTO circles (id, slug, name, city, city_key, pair_names, status, created_by)
         VALUES ('mill', 'mill-road', 'Mill Road', 'Cambridge', 'cambridge', 'Ade & Jo', 'active', 'hq')`,
        `INSERT INTO gatherings (id, circle_id, starts_at, status, created_by)
         VALUES ('mill-past', 'mill', '2026-11-20T19:00:00Z', 'completed', 'hq')`,
        "INSERT INTO people (id, name, email) VALUES (4, 'Dev', 'dev@example.com')",
        `INSERT INTO rsvps (gathering_id, person_id, source, status, attended) VALUES
           ('mill-past', 4, 'public', 'confirmed', 1), ('cam-dec', 4, 'public', 'confirmed', NULL)`,
      ].map((sql) => db.prepare(sql)),
    );
    const dev = (await roster(db, await cambridge(), "cam-dec")).find(
      (g) => g.name === "Dev",
    )!;
    expect([dev.badge, dev.newToCircle]).toEqual(["returning", true]);

    // Another Circle can't see it.
    expect(
      await roster(db, (await circleBySlug(db, "ely"))!, "cam-dec"),
    ).toEqual([]);
  });
});

describe("seating a guest", () => {
  it("warns when the room is full, and seats past capacity when asked", async () => {
    const { d, sent, settle } = deps();
    await seatAt(d, "One");
    await seatAt(d, "Two");
    expect(await seatAt(d, "Three")).toEqual({
      outcome: "full",
      seated: 2,
      capacity: 2,
    });
    expect(await seatAt(d, "Three", "cam-dec", true)).toMatchObject({
      outcome: "seated",
    });
    await settle();
    expect(
      await db
        .prepare("SELECT over_capacity AS o, source FROM rsvps WHERE id = ?")
        .bind(await rsvpId("Three"))
        .first(),
    ).toEqual({
      o: 1,
      source: "pair_added",
    });
    expect(sent.at(-1)!.subject).toBe("Your seat for Friday 11 December");
  });
});

describe("approving first-timers", () => {
  beforeEach(async () => {
    await db
      .prepare("UPDATE circles SET approve_first_timers = 1 WHERE id = 'cam'")
      .run();
  });
  const ask = (d: Deps, name: string) =>
    requestPlace(d, {
      name,
      email: `${name.toLowerCase()}@example.com`,
      via: { kind: "city", city: "Cambridge" },
    });

  it("says yes: they're seated and told", async () => {
    const { d, sent, settle } = deps();
    await ask(d, "Nia");
    sent.length = 0;
    expect(
      await approve(d, await cambridge(), await rsvpId("Nia"), ACTOR),
    ).toBe("seated");
    await settle();
    expect(sent.map((e) => [e.to, e.subject])).toEqual([
      ["nia@example.com", "A chair is yours for Friday 11 December"],
    ]);
  });

  it("says not this time, kindly", async () => {
    const { d, sent, settle } = deps();
    await ask(d, "Nia");
    sent.length = 0;
    expect(
      await decline(d, await cambridge(), await rsvpId("Nia"), ACTOR),
    ).toBe(true);
    await settle();
    expect(await statusOf("Nia")).toBe("cancelled");
    expect(sent[0]!.text).toContain("There isn't a place this time");
    // Not twice, and not from another Circle.
    expect(
      await decline(d, await cambridge(), await rsvpId("Nia"), ACTOR),
    ).toBe(false);
  });
});

describe("removing a guest", () => {
  it("passes their chair to the first person waiting, who's told", async () => {
    const { d, sent, settle } = deps();
    await seatAt(d, "One");
    await seatAt(d, "Two");
    await requestPlace(d, {
      name: "Wes",
      email: "wes@example.com",
      via: { kind: "city", city: "Cambridge" },
    });
    await settle();
    sent.length = 0;
    expect(
      await removeGuest(d, await cambridge(), await rsvpId("One"), ACTOR),
    ).toBe(true);
    await settle();
    expect(await statusOf("Wes")).toBe("confirmed");
    expect(sent.map((e) => e.to)).toEqual(["wes@example.com"]);
  });
});

describe("recording who came", () => {
  it("only once the gathering has started", async () => {
    const { d } = deps();
    await seatAt(d, "Ada");
    const id = await rsvpId("Ada");
    expect(
      await markAttended(db, await cambridge(), id, false, WEEK_BEFORE, ACTOR),
    ).toBe(false);
    const after = new Date("2026-12-11T21:00:00Z");
    expect(
      await markAttended(db, await cambridge(), id, false, after, ACTOR),
    ).toBe(true);
    expect(
      await db
        .prepare("SELECT attended FROM rsvps WHERE id = ?")
        .bind(id)
        .first(),
    ).toEqual({ attended: 0 });
  });

  it("adds someone who came but wasn't on the list, with or without an email", async () => {
    const circle = await cambridge();
    const now = new Date("2026-12-12T09:00:00Z");
    expect(
      await addWalkIn(
        db,
        circle,
        "cam-past-3",
        { name: "Walk In", email: "" },
        now,
        ACTOR,
      ),
    ).toEqual({ ok: true });
    expect(
      await addWalkIn(
        db,
        circle,
        "cam-past-2",
        { name: "walk in", email: "" },
        now,
        ACTOR,
      ),
    ).toEqual({ ok: true });
    const people = await db
      .prepare("SELECT COUNT(*) AS n FROM people WHERE lower(name) = 'walk in'")
      .first();
    expect(people).toEqual({ n: 1 }); // the same name at this Circle is the same person
    expect(
      await addWalkIn(
        db,
        circle,
        "cam-dec",
        { name: "Early", email: "" },
        now,
        ACTOR,
      ),
    ).toEqual({ ok: true });
    expect(
      await addWalkIn(
        db,
        circle,
        "cam-dec",
        { name: "Too early", email: "" },
        WEEK_BEFORE,
        ACTOR,
      ),
    ).toMatchObject({ ok: false });
  });
});

describe("changing a date", () => {
  const change = (
    d: Deps,
    c: Circle,
    input: Partial<Parameters<typeof changeGathering>[3]> = {},
  ) =>
    changeGathering(
      d,
      c,
      "cam-dec",
      {
        date: "2026-12-11",
        time: "19:00",
        capacity: "2",
        locationId: "",
        ...input,
      },
      ACTOR,
    );

  it("tells guests when it moves, keeping their places", async () => {
    const { d, sent, settle } = deps();
    await seatAt(d, "Ada");
    await settle();
    sent.length = 0;
    expect(
      await change(d, await cambridge(), { date: "2026-12-12", time: "18:30" }),
    ).toEqual({ ok: true });
    await settle();
    expect(sent[0]!.subject).toBe(
      "Your gathering has moved to Saturday 12 December",
    );
    expect(sent[0]!.text).toContain(
      "from Friday 11 December, 7pm to Saturday 12 December, 6:30pm",
    );
  });

  it("sends the new location to anyone who already had it", async () => {
    const { d } = deps();
    await seatAt(d, "Ada");
    await db
      .prepare("UPDATE rsvps SET address_sent_at = '2026-12-09T19:00:00Z'")
      .run();
    await change(d, await cambridge(), { locationId: "2" });
    expect(
      await db.prepare("SELECT address_sent_at AS a FROM rsvps").first(),
    ).toEqual({ a: null });
  });

  it("gives extra chairs to the waitlist", async () => {
    const { d, settle } = deps();
    await seatAt(d, "One");
    await seatAt(d, "Two");
    await requestPlace(d, {
      name: "Wes",
      email: "wes@example.com",
      via: { kind: "city", city: "Cambridge" },
    });
    await change(d, await cambridge(), { capacity: "3" });
    await settle();
    expect(await statusOf("Wes")).toBe("confirmed");
  });

  it("refuses the past, nonsense and another Circle's date", async () => {
    const { d } = deps();
    expect(
      await change(d, await cambridge(), { date: "2026-11-01" }),
    ).toMatchObject({ ok: false });
    expect(
      await change(d, await cambridge(), { capacity: "lots" }),
    ).toMatchObject({ ok: false });
    expect(
      await change(d, await cambridge(), { locationId: "999" }),
    ).toMatchObject({ ok: false });
    const ely = (await circleBySlug(db, "ely"))!;
    expect(
      await changeGathering(
        d,
        ely,
        "cam-dec",
        {
          date: "2026-12-11",
          time: "19:00",
          capacity: "2",
          locationId: "",
        },
        ACTOR,
      ),
    ).toMatchObject({ ok: false });
  });
});

describe("moving a date to another location", () => {
  it("keeps the date and time, takes the new place's chairs, and resends the address", async () => {
    const { d } = deps();
    await seatAt(d, "Ada");
    await db
      .prepare("UPDATE rsvps SET address_sent_at = '2026-12-09T19:00:00Z'")
      .run();
    expect(
      await moveToLocation(d, await cambridge(), "cam-dec", "2", ACTOR),
    ).toEqual({ ok: true });
    expect(
      await db
        .prepare(
          "SELECT starts_at AS s, capacity AS c, location_id AS l FROM gatherings WHERE id = 'cam-dec'",
        )
        .first(),
    ).toEqual({ s: "2026-12-11T19:00:00Z", c: 10, l: 2 });
    expect(
      await db.prepare("SELECT address_sent_at AS a FROM rsvps").first(),
    ).toEqual({ a: null });
  });

  it("goes back to the usual place, and refuses another Circle's date or place", async () => {
    const { d } = deps();
    await moveToLocation(d, await cambridge(), "cam-dec", "2", ACTOR);
    await moveToLocation(d, await cambridge(), "cam-dec", "", ACTOR);
    expect(
      await db
        .prepare(
          "SELECT capacity AS c, location_id AS l FROM gatherings WHERE id = 'cam-dec'",
        )
        .first(),
    ).toEqual({ c: 14, l: null });
    expect(
      await moveToLocation(d, await cambridge(), "ely-dec", "2", ACTOR),
    ).toMatchObject({ ok: false });
    expect(
      await moveToLocation(d, await cambridge(), "cam-dec", "999", ACTOR),
    ).toMatchObject({ ok: false });
  });
});

describe("adding a date by hand", () => {
  const add = async (input: Partial<NewGathering> = {}) =>
    addGathering(
      db,
      await cambridge(),
      { date: "2027-01-22", time: "19:30", locationId: "", ...input },
      WEEK_BEFORE,
      ACTOR,
    );

  it("opens it for guests, with chairs from its location", async () => {
    expect(await add()).toEqual({ ok: true, id: "cambridge-2027-01-22" });
    expect(await add({ date: "2027-01-29", locationId: "2" })).toMatchObject({
      ok: true,
    });
    const { results } = await db
      .prepare(
        "SELECT starts_at AS s, capacity AS c, status, origin FROM gatherings WHERE id LIKE 'cambridge-%' ORDER BY starts_at",
      )
      .all();
    expect(results).toEqual([
      { s: "2027-01-22T19:30:00Z", c: 14, status: "open", origin: "pair" },
      { s: "2027-01-29T19:30:00Z", c: 10, status: "open", origin: "pair" },
    ]);
  });

  it("brings back a skipped date rather than clashing with it", async () => {
    const { d } = deps();
    await skipGathering(d, await cambridge(), "cam-dec", ACTOR);
    expect(await add({ date: "2026-12-11", time: "19:00" })).toEqual({
      ok: true,
      id: "cam-dec",
    });
  });

  it("refuses the past, a second date on one day, and a resting Circle", async () => {
    expect(await add({ date: "2026-11-01" })).toMatchObject({ ok: false });
    expect(await add({ time: "7pm" })).toMatchObject({ ok: false });
    expect(await add({ date: "2026-12-11", time: "15:00" })).toMatchObject({
      ok: false,
      problem: "You already have a gathering on that day.",
    });
    expect(await add({ locationId: "999" })).toMatchObject({ ok: false });
    await db
      .prepare("UPDATE circles SET status = 'resting' WHERE id = 'cam'")
      .run();
    expect(await add()).toMatchObject({ ok: false });
  });
});

describe("messaging guests", () => {
  const waitlist = (d: Deps, name: string) =>
    requestPlace(d, {
      name,
      email: `${name.toLowerCase()}@example.com`,
      via: { kind: "city", city: "Cambridge" },
    });
  const send = async (d: Deps, extra: Partial<GuestMessage> = {}) =>
    messageGuests(
      d,
      await cambridge(),
      "cam-dec",
      {
        subject: "Bring a dish",
        message: "We're sharing food.\n\nSomething <small> is lovely.",
        includeWaitlist: false,
        ...extra,
      },
      ACTOR,
    );

  it("emails each seated guest on their own, branded, with replies to the Pair", async () => {
    const { d, sent, settle } = deps();
    await seatAt(d, "Ada");
    await seatAt(d, "Ben");
    await waitlist(d, "Wes"); // the room holds 2: Wes waits
    await settle();
    sent.length = 0;
    expect(await send(d)).toEqual({ ok: true, sent: 2 });
    await settle();
    expect(sent.map((e) => e.to)).toEqual([
      "ada@example.com",
      "ben@example.com",
    ]);
    const [first] = sent;
    expect(first!.subject).toBe("Bring a dish");
    expect(first!.replyTo).toBe(ACTOR);
    expect(first!.text).toContain("Hi Ada,\n\nWe're sharing food.");
    expect(first!.text).toContain("From Désiré & Yolanda, your hosts");
    expect(first!.html).toContain("Something &lt;small&gt; is lovely.");
    expect(
      await db
        .prepare(
          "SELECT COUNT(*) AS n FROM email_log WHERE kind = 'pair_message'",
        )
        .first(),
    ).toEqual({ n: 2 });
  });

  it("includes the waitlist only when asked", async () => {
    const { d, sent, settle } = deps();
    await seatAt(d, "Ada");
    await seatAt(d, "Ben");
    await waitlist(d, "Wes");
    await settle();
    sent.length = 0;
    expect(await send(d, { includeWaitlist: true })).toEqual({
      ok: true,
      sent: 3,
    });
    await settle();
    expect(sent.map((e) => e.to)).toContain("wes@example.com");
  });

  it("refuses an empty message, another Circle's date, and a fourth in a day", async () => {
    const { d, settle } = deps();
    await seatAt(d, "Ada");
    expect(await send(d, { message: "  " })).toMatchObject({ ok: false });
    const ely = (await circleBySlug(db, "ely"))!;
    expect(
      await messageGuests(
        d,
        ely,
        "cam-dec",
        { subject: "Hi", message: "Hi", includeWaitlist: false },
        ACTOR,
      ),
    ).toMatchObject({ ok: false });
    for (let i = 0; i < 3; i++)
      expect(await send(d)).toMatchObject({ ok: true });
    expect(await send(d)).toMatchObject({ ok: false });
    await settle();
  });
});

describe("chairs kept for people you invite", () => {
  const fromWebsite = (d: Deps, name: string) =>
    requestPlace(d, {
      name,
      email: `${name.toLowerCase()}@example.com`,
      via: { kind: "city", city: "Cambridge" },
    });

  it("seats and tells anyone waiting when fewer are kept", async () => {
    const { d, sent, settle } = deps();
    expect(await saveInviteChairs(d, await cambridge(), "1", ACTOR)).toEqual({
      ok: true,
    });
    await fromWebsite(d, "Ada"); // the website's one chair
    await fromWebsite(d, "Ben"); // waits: the other chair is kept
    expect(await statusOf("Ben")).toBe("waitlist");
    await settle();
    sent.length = 0;
    await saveInviteChairs(d, await cambridge(), "0", ACTOR);
    await settle();
    expect(await statusOf("Ben")).toBe("confirmed");
    expect(sent.map((e) => e.to)).toEqual(["ben@example.com"]);
  });

  it("refuses nonsense", async () => {
    const { d } = deps();
    for (const value of ["-1", "lots", "201", "1.5"]) {
      expect(
        await saveInviteChairs(d, await cambridge(), value, ACTOR),
      ).toMatchObject({ ok: false });
    }
  });
});

describe("skipping a date", () => {
  it("tells everyone and cancels their places", async () => {
    const { d, sent, settle } = deps();
    await seatAt(d, "Ada");
    await settle();
    sent.length = 0;
    expect(await skipGathering(d, await cambridge(), "cam-dec", ACTOR)).toBe(
      true,
    );
    await settle();
    expect(await statusOf("Ada")).toBe("cancelled");
    expect(sent[0]!.subject).toBe(
      "The gathering on Friday 11 December isn't going ahead",
    );
  });
});

describe("settings", () => {
  const input = (extra: Partial<SettingsInput> = {}): SettingsInput => ({
    name: "Cambridge",
    area: "",
    pausedMonths: [],
    pairNames: "Désiré & Yolanda",
    pairPhone: "07700 900123",
    rhythmWeek: "second",
    rhythmWeekday: "Friday",
    rhythmTime: "19:00",
    capacity: "14",
    approveFirstTimers: false,
    resting: false,
    ...extra,
  });

  it("saves the rhythm, location and the rest", async () => {
    expect(await saveSettings(db, await cambridge(), input(), ACTOR)).toEqual({
      ok: true,
    });
    expect(await cambridge()).toMatchObject({
      rhythmWeek: "second",
      rhythmWeekday: "Friday",
      rhythmTime: "19:00",
      pairPhone: "07700 900123",
      capacity: 14,
    });
  });

  it("saves the area and the months the rhythm pauses", async () => {
    await saveSettings(
      db,
      await cambridge(),
      input({
        area: "Romsey",
        pausedMonths: ["September", "January", "April"],
      }),
      ACTOR,
    );
    expect(await cambridge()).toMatchObject({
      area: "Romsey",
      pausedMonths: ["January", "April", "September"],
    });
    expect(
      await saveSettings(
        db,
        await cambridge(),
        input({ pausedMonths: ["Smarch"] }),
        ACTOR,
      ),
    ).toMatchObject({ ok: false });
  });

  it("deletes every location's address when the Circle rests", async () => {
    await saveSettings(db, await cambridge(), input({ resting: true }), ACTOR);
    expect(await cambridge()).toMatchObject({ status: "resting" });
    expect(
      await db
        .prepare(
          "SELECT COUNT(*) AS n FROM locations WHERE address IS NOT NULL",
        )
        .first(),
    ).toEqual({ n: 0 });
  });

  it("refuses nonsense", async () => {
    expect(
      await saveSettings(
        db,
        await cambridge(),
        input({ rhythmTime: "7pm" }),
        ACTOR,
      ),
    ).toMatchObject({ ok: false });
    expect(
      await saveSettings(
        db,
        await cambridge(),
        input({ capacity: "0" }),
        ACTOR,
      ),
    ).toMatchObject({ ok: false });
    expect(
      await saveSettings(
        db,
        await cambridge(),
        input({ pairNames: " " }),
        ACTOR,
      ),
    ).toMatchObject({ ok: false });
  });
});

describe("the city at a glance", () => {
  it("adds up each night across the city's Circles", async () => {
    await db.batch(
      [
        `INSERT INTO circles (id, slug, name, city, city_key, pair_names, status, created_by)
         VALUES ('mill', 'mill-road', 'Mill Road', 'Cambridge', 'cambridge', 'Ade & Jo', 'active', 'hq')`,
        `INSERT INTO gatherings (id, circle_id, starts_at, capacity, created_by)
         VALUES ('mill-dec', 'mill', '2026-12-11T19:30:00Z', 10, 'hq')`,
        "INSERT INTO people (id, name, email) VALUES (1, 'Ada', 'ada@example.com')",
        `INSERT INTO rsvps (gathering_id, person_id, source, status, attended)
         VALUES ('cam-past-3', 1, 'backfill', 'confirmed', 1)`,
      ].map((sql) => db.prepare(sql)),
    );
    const { d } = deps();
    await seatAt(d, "Ada"); // has been before
    await seatAt(d, "Ben", "mill-dec"); // new face
    expect(await cityNights(db, "GB", "cambridge", WEEK_BEFORE)).toEqual([
      {
        night: "2026-12-11",
        circles: 2,
        chairs: 12,
        seated: 2,
        waiting: 0,
        newFaces: 1,
      },
    ]);
  });
});

describe("dates without a location", () => {
  it("are flagged within two weeks when no location has an address", async () => {
    await db.prepare("UPDATE locations SET is_default = 0").run();
    const circle = await cambridge();
    const upcoming = await upcomingGatherings(db, circle, WEEK_BEFORE);
    expect(
      datesWithoutLocation(upcoming, WEEK_BEFORE).map((g) => g.id),
    ).toEqual(["cam-dec"]);
    expect(
      datesWithoutLocation(upcoming, new Date("2026-11-01T12:00:00Z")),
    ).toEqual([]);
    await db
      .prepare("UPDATE gatherings SET location_id = 2 WHERE id = 'cam-dec'")
      .run();
    const again = await upcomingGatherings(db, circle, WEEK_BEFORE);
    expect(again[0]).toMatchObject({
      locationLabel: "Stephen & Alinafe's",
      hasAddress: 1,
    });
    expect(datesWithoutLocation(again, WEEK_BEFORE)).toEqual([]);
  });
});

describe("locations", () => {
  const input = (extra: Partial<LocationInput> = {}): LocationInput => ({
    label: "The church hall",
    address: "St Philip's, Mill Road",
    arrivalNotes: "",
    capacity: "30",
    isDefault: false,
    ...extra,
  });

  it("lists the Circle's places, the default first", async () => {
    const list = await listLocations(db, await cambridge(), WEEK_BEFORE);
    expect(list.map((l) => [l.label, l.isDefault, l.upcoming])).toEqual([
      ["The usual place", 1, 1],
      ["Stephen & Alinafe's", 0, 0],
    ]);
  });

  it("adds one and can make it the default", async () => {
    const { d } = deps();
    const saved = await saveLocation(
      d,
      await cambridge(),
      null,
      input({ isDefault: true }),
      ACTOR,
    );
    expect(saved).toMatchObject({ ok: true });
    const list = await listLocations(db, await cambridge(), WEEK_BEFORE);
    expect(list[0]).toMatchObject({
      label: "The church hall",
      isDefault: 1,
      capacity: 30,
    });
    expect(list.filter((l) => l.isDefault)).toHaveLength(1);
  });

  it("sends a corrected address to guests who already had it", async () => {
    const { d } = deps();
    await seatAt(d, "Ada");
    await db
      .prepare("UPDATE rsvps SET address_sent_at = '2026-12-09T19:00:00Z'")
      .run();
    await saveLocation(
      d,
      await cambridge(),
      1,
      input({
        label: "The usual place",
        address: "1 Usual Street, flat 2",
        isDefault: true,
      }),
      ACTOR,
    );
    expect(
      await db.prepare("SELECT address_sent_at AS a FROM rsvps").first(),
    ).toEqual({
      a: null,
    });
  });

  it("removes one (deleting its address), unless a date still meets there", async () => {
    const circle = await cambridge();
    expect(
      await removeLocation(db, circle, 1, WEEK_BEFORE, ACTOR),
    ).toMatchObject({
      ok: false,
    });
    expect(await removeLocation(db, circle, 2, WEEK_BEFORE, ACTOR)).toEqual({
      ok: true,
    });
    expect(
      await db
        .prepare(
          "SELECT address, archived_at IS NOT NULL AS gone FROM locations WHERE id = 2",
        )
        .first(),
    ).toEqual({
      address: null,
      gone: 1,
    });
    // Another Circle can't touch them.
    const ely = (await circleBySlug(db, "ely"))!;
    expect(await removeLocation(db, ely, 1, WEEK_BEFORE, ACTOR)).toMatchObject({
      ok: false,
    });
  });

  it("refuses a nameless or addressless place", async () => {
    const { d } = deps();
    expect(
      await saveLocation(
        d,
        await cambridge(),
        null,
        input({ label: " " }),
        ACTOR,
      ),
    ).toMatchObject({ ok: false });
    expect(
      await saveLocation(
        d,
        await cambridge(),
        null,
        input({ address: "" }),
        ACTOR,
      ),
    ).toMatchObject({ ok: false });
  });
});

describe("people and their history", () => {
  beforeEach(async () => {
    await db.batch(
      [
        "INSERT INTO people (id, name, email) VALUES (1, 'Ada', 'ada@example.com'), (9, 'Stranger', 's@example.com')",
        `INSERT INTO rsvps (gathering_id, person_id, source, status, attended) VALUES
           ('cam-past-1', 1, 'backfill', 'confirmed', 1), ('cam-past-3', 1, 'backfill', 'confirmed', 1)`,
      ].map((sql) => db.prepare(sql)),
    );
  });

  it("lists everyone who's had a place at the Circle", async () => {
    const people = await circlePeople(db, await cambridge());
    expect(people.map((p) => [p.name, p.timesInCity, p.timesHere])).toEqual([
      ["Ada", 2, 2],
    ]);
  });

  it("shows someone's sessions, and lets the Pair add a missed one", async () => {
    const now = new Date("2026-12-12T09:00:00Z");
    const history = (await personHistory(db, await cambridge(), 1, now))!;
    expect(history.sessions.map((s) => s.gatheringId)).toEqual([
      "cam-past-3",
      "cam-past-1",
    ]);
    // Every past gathering of this Circle they're not recorded at, newest first.
    expect(history.addable.map((s) => s.gatheringId)).toEqual([
      "cam-dec",
      "cam-past-2",
    ]);

    expect(
      await addPastSession(db, await cambridge(), 1, "cam-past-2", now, ACTOR),
    ).toBe(true);
    const after = (await personHistory(db, await cambridge(), 1, now))!;
    expect(after.person.timesInCity).toBe(3);
    // 3 of the last 10 nights: a regular now.
    expect(after.person.isRegular).toBe(1);
  });

  it("keeps other people's history private to their Circles", async () => {
    expect(
      await personHistory(db, await cambridge(), 9, WEEK_BEFORE),
    ).toBeNull();
    const ely = (await circleBySlug(db, "ely"))!;
    expect(await personHistory(db, ely, 1, WEEK_BEFORE)).toBeNull();
    expect(
      await addPastSession(db, ely, 1, "cam-past-2", WEEK_BEFORE, ACTOR),
    ).toBe(false);
  });
});

describe("the Pair's email two days before", () => {
  it("says who's coming, once", async () => {
    const { d } = deps();
    await seatAt(d, "Ada");
    const sent: Email[] = [];
    const ctx = {
      db,
      siteUrl: "https://www.example.com",
      now: new Date("2026-12-09T20:00:00Z"),
      send: async (email: Email) => {
        sent.push(email);
        return "re_1";
      },
    };
    expect(await sendPairDigests(ctx)).toBe(1);
    expect(sent[0]).toMatchObject({
      to: "pair@example.com",
      subject: "1 coming to Cambridge on Friday 11 December",
    });
    expect(sent[0]!.text).toContain("- Ada (first time)");
    expect(sent[0]!.text).toContain(
      "https://www.example.com/circle/cambridge/cam-dec",
    );
    expect(await sendPairDigests(ctx)).toBe(0);
  });
});

describe("choosing which emails a guest gets", () => {
  // The day before, inside the 48 hours when the address goes out.
  const DAY_BEFORE = new Date("2026-12-10T12:00:00Z");
  const NONE = { seat: false, updates: false, thanks: false };
  const to = <E extends { to: string }>(sent: E[], email: string) =>
    sent.filter((e) => e.to === email);

  it("sends them none, even the address, but keeps their email and reaches them by message", async () => {
    const { d, sent, settle } = deps(DAY_BEFORE);
    const result = await requestPlace(d, {
      name: "Quinn",
      email: "quinn@example.com",
      via: { kind: "pair", gatheringId: "cam-dec", emails: NONE },
    });
    expect(result.outcome).toBe("seated");
    await settle();
    await sendAddressEmails({ ...d, pause: async () => {} });
    expect(to(sent, "quinn@example.com")).toEqual([]);
    expect(
      await db
        .prepare(
          `SELECT p.email, r.email_seat AS seat, r.email_updates AS updates, r.email_thanks AS thanks
             FROM rsvps r JOIN people p ON p.id = r.person_id WHERE p.name = 'Quinn'`,
        )
        .first(),
    ).toEqual({ email: "quinn@example.com", seat: 0, updates: 0, thanks: 0 });

    // The date moves: everyone else is told; they aren't.
    await changeGathering(
      d,
      await cambridge(),
      "cam-dec",
      { date: "2026-12-11", time: "19:30", capacity: "3", locationId: "" },
      ACTOR,
    );
    await settle();
    expect(to(sent, "quinn@example.com")).toEqual([]);

    // The Pair's own message still reaches them.
    expect(
      await messageGuests(
        d,
        await cambridge(),
        "cam-dec",
        { subject: "See you", message: "Tomorrow!", includeWaitlist: false },
        ACTOR,
      ),
    ).toMatchObject({ ok: true });
    await settle();
    expect(to(sent, "quinn@example.com").map((e) => e.subject)).toEqual([
      "See you",
    ]);
  });

  it("sends just the ones chosen: the location, but not the seat", async () => {
    const { d, sent, settle } = deps(DAY_BEFORE);
    await requestPlace(d, {
      name: "Sol",
      email: "sol@example.com",
      via: {
        kind: "pair",
        gatheringId: "cam-dec",
        emails: { seat: false, updates: true, thanks: false },
      },
    });
    await settle();
    await sendAddressEmails({ ...d, pause: async () => {} });
    expect(to(sent, "sol@example.com").map((e) => e.subject)).toEqual([
      "Where we're meeting on Friday",
    ]);
  });

  it("emails them as usual when nothing is unticked", async () => {
    const { d, sent, settle } = deps(DAY_BEFORE);
    await requestPlace(d, {
      name: "Rae",
      email: "rae@example.com",
      via: { kind: "pair", gatheringId: "cam-dec" },
    });
    await settle();
    expect(to(sent, "rae@example.com").map((e) => e.subject)).toContain(
      "Your seat for Friday 11 December",
    );
  });
});

describe("thanking guests who came", () => {
  const MORNING_AFTER = new Date("2026-12-12T09:00:00Z");
  const seatAll = async () => {
    const { d } = deps(WEEK_BEFORE);
    await requestPlace(d, {
      name: "Ada",
      email: "ada@example.com",
      via: { kind: "pair", gatheringId: "cam-dec" },
    });
    await requestPlace(d, {
      name: "Ben",
      email: "ben@example.com",
      via: { kind: "pair", gatheringId: "cam-dec", pastCapacity: true },
    });
    await requestPlace(d, {
      name: "Cy",
      email: "cy@example.com",
      via: {
        kind: "pair",
        gatheringId: "cam-dec",
        pastCapacity: true,
        emails: { seat: true, updates: true, thanks: false },
      },
    });
    await db
      .prepare(
        `UPDATE rsvps SET attended = CASE (SELECT name FROM people WHERE id = rsvps.person_id)
                 WHEN 'Ben' THEN 0 ELSE 1 END
          WHERE gathering_id = 'cam-dec' AND status = 'confirmed'`,
      )
      .run();
    await db
      .prepare(
        "UPDATE gatherings SET status = 'completed' WHERE id = 'cam-dec'",
      )
      .run();
  };

  it("thanks those who came, once, with the photos when there's a link", async () => {
    await seatAll();
    expect(
      await setPhotosUrl(
        db,
        await cambridge(),
        "cam-dec",
        "https://photos.app.goo.gl/abc",
        ACTOR,
      ),
    ).toEqual({ ok: true });
    const { d, sent } = deps(MORNING_AFTER);
    // Ada came; Ben didn't; Cy came but the Pair chose no thank-you.
    expect(await sendGuestThanks(d)).toBeGreaterThanOrEqual(1);
    const thanked = sent.filter((e) => e.subject.startsWith("Thank you"));
    expect(thanked.map((e) => e.to)).toContain("ada@example.com");
    expect(thanked.map((e) => e.to)).not.toContain("ben@example.com");
    expect(thanked.map((e) => e.to)).not.toContain("cy@example.com");
    const ada = thanked.find((e) => e.to === "ada@example.com")!;
    expect(ada.subject).toBe("Thank you for coming last night");
    expect(ada.text).toContain("It was a gift to have you with us last night");
    expect(ada.text).toContain("See the photos");
    expect(ada.text).toContain("https://photos.app.goo.gl/abc");
    expect(ada.text).toContain("/c/cambridge");
    expect(await sendGuestThanks(d)).toBe(0);
  });

  it("thanks them without photos when there's no link, and refuses a link that isn't one", async () => {
    await seatAll();
    expect(
      await setPhotosUrl(
        db,
        await cambridge(),
        "cam-dec",
        "photos please",
        ACTOR,
      ),
    ).toMatchObject({ ok: false });
    const { d, sent } = deps(MORNING_AFTER);
    await sendGuestThanks(d);
    const ada = sent.find((e) => e.to === "ada@example.com")!;
    expect(ada.text).not.toContain("See the photos");
    expect(ada.text).toContain("There's always a chair for you");
  });

  it("says which night when the thank-you goes out later, once who came is marked", async () => {
    await seatAll();
    const { d, sent } = deps(new Date("2026-12-14T09:00:00Z"));
    await sendGuestThanks(d);
    const ada = sent.find((e) => e.to === "ada@example.com")!;
    expect(ada.subject).toBe("Thank you for coming on Friday");
    expect(ada.text).toContain("with us on Friday");
  });

  it("doesn't thank anyone before the gathering is completed, or long after", async () => {
    await seatAll();
    await db
      .prepare("UPDATE gatherings SET status = 'open' WHERE id = 'cam-dec'")
      .run();
    expect(await sendGuestThanks(deps(MORNING_AFTER).d)).toBe(0);
    await db
      .prepare(
        "UPDATE gatherings SET status = 'completed' WHERE id = 'cam-dec'",
      )
      .run();
    expect(
      await sendGuestThanks(deps(new Date("2026-12-30T09:00:00Z")).d),
    ).toBe(0);
  });
});

describe("seating a guest with no email", () => {
  const DAY_BEFORE = new Date("2026-12-10T12:00:00Z");

  it("seats them with just a name and phone, and emails no one", async () => {
    const { d, sent, settle } = deps(DAY_BEFORE);
    const result = await seatWithoutEmail(d, {
      gatheringId: "cam-dec",
      name: "  Mama   Ruth ",
      phone: "07700 900123",
      personId: null,
      pastCapacity: true,
    });
    expect(result).toMatchObject({ outcome: "seated" });
    await settle();
    await sendAddressEmails({ ...d, pause: async () => {} });
    expect(sent).toEqual([]);
    expect(
      await db
        .prepare(
          "SELECT name, email, phone FROM people WHERE name = 'Mama Ruth'",
        )
        .first(),
    ).toEqual({ name: "Mama Ruth", email: null, phone: "07700 900123" });
  });

  it("seats someone already on record, if the Pair said it's them", async () => {
    const { d } = deps(DAY_BEFORE);
    const known = (await db
      .prepare("INSERT INTO people (name) VALUES ('Ruth Banda') RETURNING id")
      .first<{ id: number }>())!.id;
    const result = await seatWithoutEmail(d, {
      gatheringId: "cam-dec",
      name: "Ruth",
      phone: "07700 900999",
      personId: known,
      pastCapacity: true,
    });
    expect(result).toEqual({ outcome: "seated", personId: known });
    expect(
      await db
        .prepare("SELECT phone FROM people WHERE id = ?")
        .bind(known)
        .first(),
    ).toEqual({ phone: "07700 900999" });
  });

  it("asks before seating past a full room, and needs a name", async () => {
    const { d } = deps(DAY_BEFORE);
    await seatAt(d, "Ada");
    await seatAt(d, "Ben"); // the room holds 2
    expect(
      await seatWithoutEmail(d, {
        gatheringId: "cam-dec",
        name: "Cy",
        phone: "",
        personId: null,
        pastCapacity: false,
      }),
    ).toMatchObject({ outcome: "full" });
    expect(
      await seatWithoutEmail(d, {
        gatheringId: "cam-dec",
        name: " ",
        phone: "",
        personId: null,
        pastCapacity: true,
      }),
    ).toEqual({ outcome: "invalid" });
  });
});

describe("sending on WhatsApp", () => {
  const guestsOf = async () =>
    (await roster(db, await cambridge(), "cam-dec")).filter(
      (g) => g.status === "confirmed",
    );

  it("offers their seat, the location and a change of place before the evening, in the emails' words", async () => {
    const { d } = deps(new Date("2026-12-10T12:00:00Z"));
    await seatWithoutEmail(d, {
      gatheringId: "cam-dec",
      name: "Mama Ruth",
      phone: "07700 900123",
      personId: null,
      pastCapacity: true,
    });
    const ruth = (await guestsOf()).find((g) => g.name === "Mama Ruth")!;
    const messages = (
      await whatsappMessages(d, await cambridge(), "cam-dec", [ruth], null)
    ).get(ruth.rsvpId)!;
    expect(messages.map((m) => m.label)).toEqual([
      "Their seat",
      "The location",
      "A change of place",
    ]);
    const text = (url: string) =>
      decodeURIComponent(new URL(url).searchParams.get("text")!);
    expect(
      messages[0]!.url.startsWith("https://wa.me/447700900123?text="),
    ).toBe(true);
    expect(text(messages[0]!.url)).toContain("Hi Mama,");
    expect(text(messages[1]!.url)).toContain("1 Usual Street");
    expect(text(messages[2]!.url)).toContain("unforeseen circumstances");
  });

  it("offers a thank-you after the evening, and nothing without a phone", async () => {
    const { d } = deps(new Date("2026-12-12T09:00:00Z"));
    const later = deps(new Date("2026-12-10T12:00:00Z")).d;
    await seatWithoutEmail(later, {
      gatheringId: "cam-dec",
      name: "Mama Ruth",
      phone: "07700 900123",
      personId: null,
      pastCapacity: true,
    });
    const guests = await guestsOf();
    const found = await whatsappMessages(
      d,
      await cambridge(),
      "cam-dec",
      guests,
      null,
    );
    const ruth = guests.find((g) => g.name === "Mama Ruth")!;
    expect(found.get(ruth.rsvpId)!.map((m) => m.label)).toEqual([
      "Thank you for coming",
    ]);
    // Guests with no phone aren't offered anything.
    expect(found.size).toBe(1);
  });
});
