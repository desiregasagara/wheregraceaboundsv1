import { describe, expect, it } from "vitest";

import {
  cancelToken,
  friendToken,
  linkSecret,
  readCancelToken,
  readFriendToken,
} from "../lib/server/links";

const SECRET = "test-secret";

describe("cancel links", () => {
  it("name the place they were made for", async () => {
    const token = await cancelToken(SECRET, 42, 3);
    expect(token).toMatch(/^42-3-[0-9a-f]{32}$/);
    expect(await readCancelToken(SECRET, token)).toEqual({
      rsvpId: 42,
      linkVersion: 3,
    });
  });

  it("can't be changed to point at someone else's place", async () => {
    const token = await cancelToken(SECRET, 42, 3);
    const signature = token.split("-")[2];
    expect(await readCancelToken(SECRET, `43-3-${signature}`)).toBeNull();
    expect(await readCancelToken(SECRET, `42-4-${signature}`)).toBeNull();
    expect(await readCancelToken("other-secret", token)).toBeNull();
    expect(await readCancelToken(SECRET, "nonsense")).toBeNull();
  });
});

describe("friend links", () => {
  it("work only for the gathering they were made for", async () => {
    const token = await friendToken(SECRET, 7, "romsey-2026-12-11");
    expect(await readFriendToken(SECRET, token, "romsey-2026-12-11")).toBe(7);
    expect(
      await readFriendToken(SECRET, token, "romsey-2027-02-12"),
    ).toBeNull();
    expect(
      await readFriendToken(
        SECRET,
        token.replace(/^7-/, "8-"),
        "romsey-2026-12-11",
      ),
    ).toBeNull();
  });
});

describe("linkSecret", () => {
  it("is required outside local development", () => {
    expect(linkSecret("s3cret", false)).toBe("s3cret");
    expect(linkSecret(undefined, true)).toBe("local-development-only");
    expect(() => linkSecret(undefined, false)).toThrow(/LINK_SECRET/);
  });
});
