import { describe, expect, it } from "vitest";

import { subscribe } from "../lib/server/kit";
import { readUpdatesToken, updatesToken } from "../lib/server/links";

describe("joining the mailing list from our own email", () => {
  it("signs the link for one person", async () => {
    const token = await updatesToken("secret", 42);
    expect(await readUpdatesToken("secret", token)).toBe(42);
    expect(await readUpdatesToken("other secret", token)).toBeNull();
    expect(
      await readUpdatesToken("secret", token.replace(/^42/, "43")),
    ).toBeNull();
  });

  it("adds them to Kit as already confirmed, and tags them if asked", async () => {
    const calls: { url: string; body: unknown; key: string | null }[] = [];
    const fetcher = (async (url: string, init: RequestInit) => {
      calls.push({
        url,
        body: JSON.parse(String(init.body)),
        key: new Headers(init.headers).get("X-Kit-Api-Key"),
      });
      return new Response("{}", { status: 200 });
    }) as unknown as typeof fetch;
    await subscribe(
      { apiKey: "kit_key", tagId: "7" },
      { email: "ada@example.com", firstName: "Ada", city: "Cambridge" },
      fetcher,
    );
    expect(calls).toEqual([
      {
        url: "https://api.kit.com/v4/subscribers",
        key: "kit_key",
        body: {
          email_address: "ada@example.com",
          first_name: "Ada",
          state: "active",
          fields: { city: "Cambridge" },
        },
      },
      {
        url: "https://api.kit.com/v4/tags/7/subscribers",
        key: "kit_key",
        body: { email_address: "ada@example.com" },
      },
    ]);
  });
});
