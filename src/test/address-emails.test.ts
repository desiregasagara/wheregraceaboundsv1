import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { sendAddressEmails, type Sender } from "../lib/server/address-emails";
import type { Email } from "../lib/server/email";
import { readCancelToken, readFriendToken } from "../lib/server/links";
import { seat, upsertPerson } from "../lib/server/seats";
import { circleBySlug, moveToLocation } from "../lib/server/workspace";
import { testDatabase } from "./helpers/d1";
import { testDeps } from "./helpers/deps";

let db: D1Database;
let dispose: () => Promise<void>;

const SECRET = "test-secret";
// The December gathering starts at 19:00 on the 11th; 48 hours before is the 9th.
const BEFORE_WINDOW = new Date("2026-12-09T18:00:00Z");
const IN_WINDOW = new Date("2026-12-09T20:00:00Z");

beforeAll(async () => {
  ({ db, dispose } = await testDatabase());
}, 60_000);
afterAll(() => dispose?.());

beforeEach(async () => {
  await db.batch(
    [
      "DELETE FROM email_log",
      "DELETE FROM rsvps",
      "DELETE FROM gatherings",
      "DELETE FROM circle_members",
      "DELETE FROM people",
      "DELETE FROM locations",
      "DELETE FROM circles",
      `INSERT INTO circles (id, slug, name, city, city_key, pair_names, pair_phone, status, created_by)
       VALUES ('romsey', 'romsey', 'Romsey', 'Cambridge', 'cambridge', 'Sam & Hannah', '07700 900123',
               'active', 'hq'),
              ('mill', 'mill-road', 'Mill Road', 'Cambridge', 'cambridge', 'Ade & Jo', NULL,
               'active', 'hq')`,
      `INSERT INTO locations (id, circle_id, label, address, arrival_notes, is_default) VALUES
         (1, 'romsey', 'Usual', '1 Example Street, Cambridge CB1 1AA', 'Ring the top bell.', 1),
         (2, 'romsey', 'Stephen & Alinafe''s', '9 Elsewhere Road', NULL, 0)`,
      `INSERT INTO circle_members (circle_id, email, role) VALUES
         ('romsey', 'sam@example.com', 'pair'), ('romsey', 'apprentice@example.com', 'apprentice')`,
      `INSERT INTO gatherings (id, circle_id, starts_at, capacity, created_by) VALUES
         ('romsey-2026-12-11', 'romsey', '2026-12-11T19:00:00Z', 3, 'hq'),
         ('romsey-2027-02-12', 'romsey', '2027-02-12T19:00:00Z', 3, 'hq'),
         ('mill-2026-12-11', 'mill', '2026-12-11T19:30:00Z', 3, 'hq')`,
    ].map((sql) => db.prepare(sql)),
  );
});

/** A guest with a place at a gathering, seated a week before. */
async function guest(name: string, gatheringId = "romsey-2026-12-11") {
  const personId = await upsertPerson(db, {
    name,
    email: `${name.split(" ")[0]!.toLowerCase()}@example.com`,
  });
  return seat(
    db,
    { gatheringId, personId, source: "public" },
    new Date("2026-12-01T12:00:00Z"),
  );
}

function fakeSender(failFor: string[] = []) {
  const sent: Array<{ email: Email; key: string }> = [];
  const send: Sender = async (email, key) => {
    if (failFor.includes(email.to))
      throw new Error("Resend refused the email (status 500)");
    sent.push({ email, key });
    return `re_${sent.length}`;
  };
  return { sent, send };
}

const run = (send: Sender, now: Date) =>
  sendAddressEmails({
    db,
    send,
    now,
    linkSecret: SECRET,
    siteUrl: "https://www.wheregraceabounds.com",
    concernEmail: "hello@wheregraceabounds.com",
  });

describe("the 48-hour address email", () => {
  it("waits until 48 hours before", async () => {
    await guest("Priya Shah");
    const { sent, send } = fakeSender();
    expect(await run(send, BEFORE_WINDOW)).toBe(0);
    expect(sent).toEqual([]);
  });

  it("goes to every confirmed guest, once", async () => {
    await guest("Priya Shah");
    await guest("Tom Reed");
    await guest("Ana Lima");
    const waiting = await guest("Wes Waitlisted"); // capacity 3
    expect(waiting.outcome).toBe("waitlisted");

    const { sent, send } = fakeSender();
    expect(await run(send, IN_WINDOW)).toBe(3);
    expect(sent.map((s) => s.email.to).sort()).toEqual([
      "ana@example.com",
      "priya@example.com",
      "tom@example.com",
    ]);
    // An hour later, nobody is emailed again.
    expect(await run(send, new Date(IN_WINDOW.getTime() + 3_600_000))).toBe(0);
    expect(sent).toHaveLength(3);
  });

  it("reaches someone who joins after it went out", async () => {
    await guest("Priya Shah");
    const { sent, send } = fakeSender();
    await run(send, IN_WINDOW);
    // Seated by the Pair the next morning.
    const late = await upsertPerson(db, {
      name: "Late Lou",
      email: "lou@example.com",
    });
    await seat(
      db,
      {
        gatheringId: "romsey-2026-12-11",
        personId: late,
        source: "pair_added",
      },
      new Date("2026-12-10T09:00:00Z"),
    );
    expect(await run(send, new Date("2026-12-10T10:00:00Z"))).toBe(1);
    expect(sent.at(-1)!.email.to).toBe("lou@example.com");
  });

  it("says where, when, who's hosting, who to call, and how to cancel or bring a friend", async () => {
    const place = await guest("Priya Shah");
    const { sent, send } = fakeSender();
    await run(send, IN_WINDOW);
    const { email, key } = sent[0]!;

    expect(email.subject).toBe("Where we're meeting on Friday");
    expect(email.replyTo).toBe("sam@example.com"); // the Pair, not the apprentice
    expect(email.text).toContain("Hi Priya,");
    expect(email.text).toContain("Friday 11 December, 7pm");
    expect(email.text).toContain("1 Example Street, Cambridge CB1 1AA");
    expect(email.text).toContain("Ring the top bell.");
    expect(email.text).toContain(
      "Your hosts for the evening are Sam & Hannah.",
    );
    expect(email.text).not.toMatch(/home/i);
    expect(email.text).toContain("call or text 07700 900123");
    // In the site's look, like every other email, and logged with what it said.
    expect(email.html).toContain("1 Example Street");
    expect(
      await db
        .prepare(
          "SELECT kind, subject, html IS NOT NULL AS kept, content_until AS until FROM email_log",
        )
        .first(),
    ).toEqual({
      kind: "address",
      subject: "Where we're meeting on Friday",
      kept: 1,
      // Six months at most.
      until: "2027-06-10T20:00:00Z",
    });
    // Its place, its link version, and how many it's been sent before.
    expect(key).toBe(
      `address-${place.outcome === "seated" ? place.rsvpId : 0}-1-0`,
    );

    const cancel = /\/cancel\?t=(\S+)/.exec(email.text)![1]!;
    expect(await readCancelToken(SECRET, cancel)).toMatchObject({
      linkVersion: 1,
    });
    const friend = /\/g\/romsey-2026-12-11\?from=(\S+)/.exec(email.text)![1]!;
    expect(
      await readFriendToken(SECRET, friend, "romsey-2026-12-11"),
    ).not.toBeNull();
  });

  it("uses the location chosen for the date over the Circle's default", async () => {
    await db
      .prepare(
        "UPDATE gatherings SET location_id = 2 WHERE id = 'romsey-2026-12-11'",
      )
      .run();
    await guest("Priya Shah");
    const { sent, send } = fakeSender();
    await run(send, IN_WINDOW);
    expect(sent[0]!.email.text).toContain("9 Elsewhere Road");
    expect(sent[0]!.email.text).not.toContain("1 Example Street");
  });

  it("retries a failed email next hour, and reports it, without holding up the others", async () => {
    await guest("Priya Shah");
    await guest("Tom Reed");
    const flaky = fakeSender(["tom@example.com"]);
    await expect(run(flaky.send, IN_WINDOW)).rejects.toThrow(
      /Sent 1 address email\(s\), with problems:[\s\S]*failed: Error: Resend refused/,
    );
    expect(flaky.sent.map((s) => s.email.to)).toEqual(["priya@example.com"]);

    const working = fakeSender();
    expect(
      await run(working.send, new Date(IN_WINDOW.getTime() + 3_600_000)),
    ).toBe(1);
    expect(working.sent.map((s) => s.email.to)).toEqual(["tom@example.com"]);
    const log = await db
      .prepare("SELECT COUNT(*) AS n FROM email_log WHERE error IS NOT NULL")
      .first();
    expect(log).toEqual({ n: 1 });
  });

  it("reports a gathering with no address, and still emails other gatherings' guests", async () => {
    await guest("Priya Shah");
    await guest("Mo Mill", "mill-2026-12-11");
    const { sent, send } = fakeSender();
    await expect(run(send, IN_WINDOW)).rejects.toThrow(
      /Mill Road's gathering .* has no location/,
    );
    expect(sent.map((s) => s.email.to)).toEqual(["priya@example.com"]);
  });

  it("isn't sent for cancelled places or gatherings", async () => {
    await guest("Priya Shah");
    await db
      .prepare(
        "UPDATE gatherings SET status = 'cancelled' WHERE id = 'romsey-2026-12-11'",
      )
      .run();
    const { sent, send } = fakeSender();
    expect(await run(send, IN_WINDOW)).toBe(0);
    expect(sent).toEqual([]);
  });
});

describe("a change of place after the address went out", () => {
  it("tells those who had it that it's changed, with the new place, and is never taken for a repeat", async () => {
    await guest("Priya Shah");
    const { sent, send } = fakeSender();
    expect(await run(send, IN_WINDOW)).toBe(1);
    expect(sent[0]!.email.subject).toBe("Where we're meeting on Friday");

    // Unforeseen circumstances: the Pair move the evening to another home.
    // (Their page sends it straight away; here the hourly run does.)
    const { d } = testDeps(db, BEFORE_WINDOW);
    const romsey = (await circleBySlug(db, "romsey"))!;
    expect(
      await moveToLocation(
        d,
        romsey,
        "romsey-2026-12-11",
        "2",
        "sam@example.com",
      ),
    ).toEqual({ ok: true });
    const someone = await guest("Tom Reed"); // joins after the move
    expect(someone.outcome).toBe("seated");

    expect(await run(send, new Date(IN_WINDOW.getTime() + 3_600_000))).toBe(2);
    const priya = sent.find(
      (s, i) => i > 0 && s.email.to === "priya@example.com",
    )!;
    expect(priya.email.subject).toBe("A change of place for Friday");
    expect(priya.email.text).toContain("unforeseen circumstances");
    expect(priya.email.text).toContain("9 Elsewhere Road");
    expect(priya.email.text).not.toContain("1 Example Street");
    // A new key: the email service won't drop it as a repeat of the first.
    expect(priya.key).not.toBe(sent[0]!.key);
    // Someone who never had the old place just gets the usual email.
    expect(
      sent.find((s) => s.email.to === "tom@example.com")!.email.subject,
    ).toBe("Where we're meeting on Friday");
    const logged = await db
      .prepare(
        "SELECT kind FROM email_log WHERE to_email = 'priya@example.com' ORDER BY id",
      )
      .all<{ kind: string }>();
    expect(logged.results.map((r) => r.kind)).toEqual([
      "address",
      "address_changed",
    ]);

    // Sent once: an hour later, nobody is emailed again.
    expect(await run(send, new Date(IN_WINDOW.getTime() + 7_200_000))).toBe(0);
  });

  it("says so too when the place's address itself is corrected", async () => {
    await guest("Priya Shah");
    const { sent, send } = fakeSender();
    await run(send, IN_WINDOW);
    await db
      .prepare(
        "UPDATE rsvps SET address_sent_at = NULL, address_changed = 1 WHERE status = 'confirmed'",
      )
      .run();
    expect(await run(send, new Date(IN_WINDOW.getTime() + 3_600_000))).toBe(1);
    expect(sent[1]!.email.subject).toBe("A change of place for Friday");
  });
});
