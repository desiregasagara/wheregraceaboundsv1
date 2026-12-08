import { describe, expect, it } from "vitest";

import { canonicalRedirect } from "../lib/server/canonical";

const redirect = (url: string) => canonicalRedirect(new Request(url));

describe("canonicalRedirect", () => {
  it("sends the bare domain and plain http to https://www", () => {
    expect(redirect("https://wheregraceabounds.com/faq?x=1")).toBe(
      "https://www.wheregraceabounds.com/faq?x=1",
    );
    expect(redirect("http://www.wheregraceabounds.com/")).toBe(
      "https://www.wheregraceabounds.com/",
    );
  });

  it("leaves the real address and other hosts (staging, local) alone", () => {
    expect(redirect("https://www.wheregraceabounds.com/")).toBeNull();
    expect(
      redirect("https://wheregraceabounds-staging.example.workers.dev/"),
    ).toBeNull();
    expect(redirect("http://localhost:8787/")).toBeNull();
  });
});
