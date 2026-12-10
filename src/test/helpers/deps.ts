// What the server code needs to send emails and do work later (Deps), for
// tests: it sends nothing, but keeps every email in `sent`, and `settle`
// waits for any work put off with `later`.
import type { Email } from "../../lib/server/email";
import type { Deps } from "../../lib/server/places";

/** Each email's made-up provider id is different, in every test. */
let sentSoFar = 0;

export function testDeps(
  db: D1Database,
  now: Date,
  options: Partial<Pick<Deps, "linkSecret" | "concernEmail">> = {},
) {
  const sent: Email[] = [];
  const pending: Promise<unknown>[] = [];
  const d: Deps = {
    db,
    now,
    linkSecret: options.linkSecret ?? "test-secret",
    siteUrl: "https://www.example.com",
    concernEmail: options.concernEmail ?? "hello@example.com",
    send: async (email) => {
      sent.push(email);
      return `re_test_${++sentSoFar}`;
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
