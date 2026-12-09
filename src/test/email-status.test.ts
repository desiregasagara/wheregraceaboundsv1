import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import type { Email } from "../lib/server/email";
import { emailById, logEmail } from "../lib/server/email-log";
import { resendEmail } from "../lib/server/email-resend";
import type { Deps } from "../lib/server/places";
import { recordEvent, verifyWebhook } from "../lib/server/resend-webhook";
import { testDatabase } from "./helpers/d1";

let db: D1Database;
let dispose: () => Promise<void>;
const NOW = new Date("2026-12-04T12:00:00Z");
const SECRET = `whsec_${btoa("a test secret for webhooks")}`;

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
      "DELETE FROM circles",
      `INSERT INTO circles (id, slug, name, city, city_key, pair_names, status, created_by)
       VALUES ('cam', 'cambridge', 'Cambridge', 'Cambridge', 'cambridge', 'Des & Yolanda', 'active', 'hq')`,
      "INSERT INTO circle_members (circle_id, email, role) VALUES ('cam', 'pair@example.com', 'pair')",
      `INSERT INTO gatherings (id, circle_id, starts_at, capacity, status, created_by)
       VALUES ('cam-dec', 'cam', '2026-12-11T19:00:00Z', 14, 'open', 'hq')`,
      "INSERT INTO people (id, name, email) VALUES (1, 'Ada', 'ada@example.com')",
      `INSERT INTO rsvps (id, gathering_id, person_id, source, status)
       VALUES (1, 'cam-dec', 1, 'public', 'confirmed')`,
    ].map((sql) => db.prepare(sql)),
  );
});

function deps(now = NOW) {
  const sent: Email[] = [];
  const pending: Promise<unknown>[] = [];
  const d: Deps = {
    db,
    now,
    linkSecret: "test-secret",
    siteUrl: "https://www.example.com",
    concernEmail: "hello@example.com",
    send: async (email) => {
      sent.push(email);
      return `re_${sent.length + 100}`;
    },
    later: (work) => {
      pending.push(work);
    },
  };
  const settle = async () => {
    while (pending.length) await pending.shift();
  };
  return { d, sent, settle };
}

/** A signature as Resend (Svix) makes one. */
async function sign(id: string, timestamp: string, body: string) {
  const key = await crypto.subtle.importKey(
    "raw",
    Uint8Array.from(atob(SECRET.slice(6)), (c) => c.charCodeAt(0)),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = new Uint8Array(
    await crypto.subtle.sign(
      "HMAC",
      key,
      new TextEncoder().encode(`${id}.${timestamp}.${body}`),
    ),
  );
  return `v1,${btoa(String.fromCharCode(...mac))}`;
}

const seatEmail = (providerId = "re_1") =>
  logEmail(
    db,
    {
      kind: "seated",
      rsvpId: 1,
      providerId,
      email: {
        to: "ada@example.com",
        subject: "Your seat",
        text: "Hi Ada",
        html: "<p>Hi Ada</p>",
      },
    },
    NOW,
  );

describe("Resend's webhook", () => {
  it("accepts only calls Resend signed, recently", async () => {
    const body = '{"type":"email.delivered"}';
    const ts = String(Math.floor(NOW.getTime() / 1000));
    const headers = {
      id: "msg_1",
      timestamp: ts,
      signature: await sign("msg_1", ts, body),
    };
    expect(await verifyWebhook(SECRET, headers, body, NOW)).toBe(true);
    expect(await verifyWebhook(SECRET, headers, `${body} `, NOW)).toBe(false);
    expect(
      await verifyWebhook(
        SECRET,
        { ...headers, signature: "v1,forged" },
        body,
        NOW,
      ),
    ).toBe(false);
    const later = new Date(NOW.getTime() + 10 * 60_000);
    expect(await verifyWebhook(SECRET, headers, body, later)).toBe(false);
    expect(
      await verifyWebhook(SECRET, { ...headers, signature: null }, body, NOW),
    ).toBe(false);
  });

  it("records delivery, and a bounce stays shown whatever comes after", async () => {
    const { d } = deps();
    await seatEmail();
    const event = (type: string) => ({ type, data: { email_id: "re_1" } });
    expect(await recordEvent(d, event("email.delivered"))).toBe("delivered");
    expect(
      await recordEvent(d, {
        type: "email.bounced",
        data: {
          email_id: "re_1",
          bounce: { message: "Mailbox does not exist" },
        },
      }),
    ).toBe("bounced");
    expect(await recordEvent(d, event("email.delivered"))).toBe("bounced");
    const [logged] = (
      await db
        .prepare("SELECT id FROM email_log WHERE kind = 'seated' ORDER BY id")
        .all<{ id: number }>()
    ).results;
    expect(await emailById(db, logged!.id)).toMatchObject({
      status: "bounced",
      statusDetail: "Mailbox does not exist",
    });
    // Unknown emails and events are ignored.
    expect(
      await recordEvent(d, {
        type: "email.opened",
        data: { email_id: "re_1" },
      }),
    ).toBeNull();
    expect(
      await recordEvent(d, {
        type: "email.bounced",
        data: { email_id: "re_x" },
      }),
    ).toBeNull();
  });

  it("tells the Pair, once, when a guest's email for an upcoming date bounces", async () => {
    const { d, sent } = deps();
    await seatEmail();
    const bounce = { type: "email.bounced", data: { email_id: "re_1" } };
    await recordEvent(d, bounce);
    await recordEvent(d, bounce);
    expect(sent.map((e) => [e.to, e.subject])).toEqual([
      ["pair@example.com", "Ada's emails aren't arriving"],
    ]);
  });
});

describe("resending an email", () => {
  it("sends a kept email again, and logs it", async () => {
    const { d, sent, settle } = deps();
    await seatEmail();
    const [first] = (
      await db
        .prepare("SELECT id FROM email_log WHERE kind = 'seated' ORDER BY id")
        .all<{ id: number }>()
    ).results;
    expect(await resendEmail(d, first!.id)).toMatchObject({ ok: true });
    await settle();
    expect(sent.map((e) => [e.to, e.subject, e.html])).toEqual([
      ["ada@example.com", "Your seat", "<p>Hi Ada</p>"],
    ]);
    expect(
      await db.prepare("SELECT COUNT(*) AS n FROM email_log").first(),
    ).toEqual({ n: 2 });
  });

  it("won't resend a sign-in link, and sends an address only once it's due", async () => {
    const { d } = deps();
    await logEmail(
      db,
      {
        kind: "sign_in",
        email: { to: "pair@example.com", subject: "Sign in", text: "link" },
      },
      NOW,
    );
    await logEmail(
      db,
      {
        kind: "address",
        rsvpId: 1,
        email: { to: "ada@example.com", subject: "Where", text: "1 Street" },
      },
      NOW,
    );
    const ids = (
      await db
        .prepare("SELECT id, kind FROM email_log")
        .all<{ id: number; kind: string }>()
    ).results;
    const idOf = (kind: string) => ids.find((r) => r.kind === kind)!.id;
    expect(await resendEmail(d, idOf("sign_in"))).toMatchObject({ ok: false });
    // A week before, it isn't due yet...
    expect(await resendEmail(d, idOf("address"))).toMatchObject({ ok: false });
    // ...two days before, it's sent again as the location is now.
    await db
      .prepare("UPDATE rsvps SET address_sent_at = '2026-12-09T19:00:00Z'")
      .run();
    const { d: soon } = deps(new Date("2026-12-10T12:00:00Z"));
    expect(await resendEmail(soon, idOf("address"))).toMatchObject({
      ok: true,
    });
    expect(
      await db.prepare("SELECT address_sent_at AS a FROM rsvps").first(),
    ).toEqual({ a: null });
  });
});
