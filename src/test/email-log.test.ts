import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import {
  contentUntil,
  emailById,
  forgetOldContent,
  listEmails,
  logEmail,
} from "../lib/server/email-log";
import { testDatabase } from "./helpers/d1";

let db: D1Database;
let dispose: () => Promise<void>;
const NOW = new Date("2026-12-09T12:00:00Z");

beforeAll(async () => {
  ({ db, dispose } = await testDatabase());
}, 60_000);
afterAll(() => dispose?.());
beforeEach(async () => {
  await db.prepare("DELETE FROM email_log").run();
});

const email = (to: string, subject = "Your seat for Friday") => ({
  to,
  subject,
  text: "Hi Ada,",
  html: "<p>Hi Ada,</p>",
});

describe("the email log", () => {
  it("keeps what an email said for 30 days, address emails for 6 months", () => {
    expect(contentUntil("seated", NOW)).toBe("2027-01-08T12:00:00Z");
    expect(contentUntil("address", NOW)).toBe("2027-06-10T12:00:00Z");
    // A sign-in link would sign someone in: never kept.
    expect(contentUntil("sign_in", NOW)).toBeNull();
  });

  it("records who, what and when, and forgets the content when it's due", async () => {
    await logEmail(
      db,
      { kind: "seated", email: email("ada@example.com"), providerId: "re_1" },
      NOW,
    );
    await logEmail(
      db,
      { kind: "sign_in", email: email("hq@example.com", "Your sign-in link") },
      NOW,
    );
    const [signIn, seated] = await listEmails(db, {});
    expect(seated).toMatchObject({
      to: "ada@example.com",
      kind: "seated",
      sent: true,
    });
    expect((await emailById(db, seated!.id))!.html).toBe("<p>Hi Ada,</p>");
    expect(await emailById(db, signIn!.id)).toMatchObject({
      subject: "Your sign-in link",
      html: null,
      text: null,
    });

    // 31 days later the content is gone, but the record stays.
    expect(await forgetOldContent(db, new Date("2027-01-09T12:00:00Z"))).toBe(
      1,
    );
    expect(await emailById(db, seated!.id)).toMatchObject({
      to: "ada@example.com",
      subject: "Your seat for Friday",
      html: null,
      text: null,
    });
  });

  it("finds emails by recipient, kind and failure, newest first", async () => {
    await logEmail(
      db,
      { kind: "seated", email: email("ada@example.com") },
      NOW,
    );
    await logEmail(
      db,
      {
        kind: "address",
        email: email("ben@example.com"),
        error: "Resend refused",
      },
      NOW,
    );
    await logEmail(
      db,
      { kind: "seated", email: email("Ada.L@Example.com") },
      NOW,
    );
    const to = async (filter: Parameters<typeof listEmails>[1]) =>
      (await listEmails(db, filter)).map((e) => e.to);
    expect(await to({ to: "ada" })).toEqual([
      "Ada.L@Example.com",
      "ada@example.com",
    ]);
    expect(await to({ kind: "address" })).toEqual(["ben@example.com"]);
    expect(await to({ status: "failed" })).toEqual(["ben@example.com"]);
    const [newest] = await listEmails(db, {});
    expect(await to({ before: newest!.id })).toEqual([
      "ben@example.com",
      "ada@example.com",
    ]);
  });
});
