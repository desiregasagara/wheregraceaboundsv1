import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import type { Email } from "../lib/server/email";
import {
  recordHostAnswer,
  sendHostBriefs,
  sendHostDateEmails,
  sendHostThanks,
} from "../lib/server/host-emails";
import { hostToken, readHostToken } from "../lib/server/links";
import { removeLocation, saveLocation } from "../lib/server/locations";
import type { Deps } from "../lib/server/places";
import { changeGathering, circleBySlug } from "../lib/server/workspace";
import { testDatabase } from "./helpers/d1";

let db: D1Database;
let dispose: () => Promise<void>;
const WEEK_BEFORE = new Date("2026-12-04T12:00:00Z");
const DAY_BEFORE = new Date("2026-12-10T19:00:00Z");
const MORNING_AFTER = new Date("2026-12-12T09:00:00Z");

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
      "DELETE FROM people",
      "DELETE FROM locations",
      "DELETE FROM circles",
      `INSERT INTO circles (id, slug, name, city, city_key, pair_names, pair_phone, status, created_by)
       VALUES ('cam', 'cambridge', 'Cambridge', 'Cambridge', 'cambridge', 'Des & Yolanda',
               '07700 900123', 'active', 'hq')`,
      `INSERT INTO locations (id, circle_id, label, address, capacity, is_default, host_name, host_email)
       VALUES (1, 'cam', 'Stephen''s', '1 Usual Street', 14, 1, 'Stephen Okafor', 'stephen@example.com'),
              (2, 'cam', 'The hall', '2 Hall Road', 30, 0, NULL, NULL)`,
      `INSERT INTO gatherings (id, circle_id, starts_at, capacity, status, created_by)
       VALUES ('cam-dec', 'cam', '2026-12-11T19:00:00Z', 14, 'open', 'hq')`,
      `INSERT INTO people (id, name, email) VALUES
         (1, 'Ada Lovelace', 'ada@example.com'), (2, 'Ben Okri', 'ben@example.com')`,
      `INSERT INTO rsvps (gathering_id, person_id, source, status) VALUES
         ('cam-dec', 1, 'public', 'confirmed'), ('cam-dec', 2, 'share_link', 'confirmed')`,
    ].map((sql) => db.prepare(sql)),
  );
});

function deps(now: Date) {
  const sent: Email[] = [];
  const d: Deps = {
    db,
    now,
    linkSecret: "test-secret",
    siteUrl: "https://www.example.com",
    concernEmail: "hello@example.com",
    send: async (email) => {
      sent.push(email);
      return "re_1";
    },
    later: () => {},
  };
  return { d, sent };
}

describe("host emails", () => {
  it("tells the host once when a date at their home is set, and again if it moves", async () => {
    const { d, sent } = deps(WEEK_BEFORE);
    expect(await sendHostDateEmails(d)).toBe(1);
    expect(await sendHostDateEmails(d)).toBe(0);
    expect(sent[0]).toMatchObject({
      to: "stephen@example.com",
      subject: "An evening at your home on Friday 11 December",
    });
    expect(sent[0]!.text).toContain("Hi Stephen,");
    expect(sent[0]!.text).toContain("for up to 14 guests");
    expect(sent[0]!.text).toMatch(/Looks good:\n\S+\/host\?t=ok~cam-dec~/);

    // Moved to the hall, which has no host: nobody else is emailed.
    const cambridge = (await circleBySlug(db, "cambridge"))!;
    await changeGathering(
      d,
      cambridge,
      "cam-dec",
      { date: "2026-12-11", time: "19:00", capacity: "14", locationId: "2" },
      "pair@example.com",
    );
    expect(await sendHostDateEmails(d)).toBe(0);
    // Back home: Stephen hears about it again.
    await changeGathering(
      d,
      cambridge,
      "cam-dec",
      { date: "2026-12-11", time: "19:00", capacity: "14", locationId: "" },
      "pair@example.com",
    );
    expect(await sendHostDateEmails(d)).toBe(1);
  });

  it("briefs the host two days before, with first names only", async () => {
    const { d, sent } = deps(WEEK_BEFORE);
    expect(await sendHostBriefs(d)).toBe(0); // too early
    const { d: soon, sent: soonSent } = deps(DAY_BEFORE);
    expect(await sendHostBriefs(soon)).toBe(1);
    expect(await sendHostBriefs(soon)).toBe(0);
    const brief = soonSent[0]!;
    expect(brief.subject).toBe("Who's coming on Friday");
    expect(brief.text).toContain(
      "2 people are coming on Friday 11 December, 7pm.",
    );
    expect(brief.text).toContain("Ada\nBen");
    expect(brief.text).toContain("2 for the first time.");
    expect(brief.text).toContain(
      "guests call Des & Yolanda (07700 900123), not you",
    );
    // Never guests' surnames or contact details.
    expect(brief.text).not.toMatch(/Lovelace|Okri|@example\.com/);
    expect(sent).toHaveLength(0);
  });

  it("thanks the host the morning after, and records what they tap", async () => {
    await db.prepare("UPDATE gatherings SET status = 'completed'").run();
    const { d, sent } = deps(MORNING_AFTER);
    expect(await sendHostThanks(d)).toBe(1);
    expect(await sendHostThanks(d)).toBe(0);
    expect(sent[0]!.text).toMatch(
      /Happy to host again\n\S+\/host\?t=again~cam-dec~/,
    );
    expect(sent[0]!.text).toMatch(
      /Ready for a rest for now\n\S+\/host\?t=rest~cam-dec~/,
    );

    const token = await hostToken("test-secret", "cam-dec", "rest");
    const read = (await readHostToken("test-secret", token))!;
    expect(read).toEqual({ gatheringId: "cam-dec", action: "rest" });
    expect(await readHostToken("other", token)).toBeNull();
    expect(
      await readHostToken("test-secret", token.replace("rest", "again")),
    ).toBeNull();
    await recordHostAnswer(db, read.gatheringId, read.action, MORNING_AFTER);
    expect(
      await db.prepare("SELECT host_answer AS a FROM gatherings").first(),
    ).toEqual({ a: "rest" });
  });

  it("keeps a host's details only as long as the location", async () => {
    const { d } = deps(WEEK_BEFORE);
    const cambridge = (await circleBySlug(db, "cambridge"))!;
    expect(
      await saveLocation(
        d,
        cambridge,
        2,
        {
          label: "The hall",
          address: "2 Hall Road",
          arrivalNotes: "",
          capacity: "30",
          isDefault: false,
          hostName: "Kim",
          hostEmail: "not an email",
        },
        "pair@example.com",
      ),
    ).toMatchObject({ ok: false });
    await removeLocation(db, cambridge, 2, WEEK_BEFORE, "pair@example.com");
    expect(
      await db
        .prepare(
          "SELECT host_name AS n, host_email AS e FROM locations WHERE id = 2",
        )
        .first(),
    ).toEqual({ n: null, e: null });
  });
});
