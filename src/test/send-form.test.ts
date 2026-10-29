import { afterEach, describe, expect, it, vi } from "vitest";

import { sendForm } from "../lib/send-form";

// Stub fetch so tests never send a real email.
function mockFetch(status: number, body: unknown) {
  const fetchMock = vi
    .fn()
    .mockResolvedValue(new Response(JSON.stringify(body), { status }));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

describe("sendForm", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("posts the fields and subject to the FormSubmit inbox", async () => {
    const fetchMock = mockFetch(200, { success: "true" });

    await sendForm("RSVP: Friday", { Name: "Ada", Contact: "ada@example.com" });

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://formsubmit.co/ajax/wgaworshipnights@gmail.com");
    expect(JSON.parse(init.body as string)).toMatchObject({
      _subject: "RSVP: Friday",
      Name: "Ada",
      Contact: "ada@example.com",
    });
  });

  it("throws when FormSubmit reports a failure", async () => {
    mockFetch(200, { success: "false", message: "Form not activated" });
    await expect(sendForm("x", {})).rejects.toThrow();
  });

  it("throws on an HTTP error", async () => {
    mockFetch(500, {});
    await expect(sendForm("x", {})).rejects.toThrow();
  });
});
