import { describe, expect, it } from "vitest";

import { whatsappLink, whatsappNumber } from "../lib/whatsapp";

describe("WhatsApp numbers", () => {
  it("adds the Circle's country code to a local number", () => {
    expect(whatsappNumber("07700 900123", "GB")).toBe("447700900123");
    expect(whatsappNumber("0803 123 4567", "NG")).toBe("2348031234567");
  });

  it("takes a number with + or 00 as written, anywhere", () => {
    expect(whatsappNumber("+250 788 123 456", "GB")).toBe("250788123456");
    expect(whatsappNumber("0044 7700 900123", "US")).toBe("447700900123");
  });

  it("won't guess a local number without a known country, or nonsense", () => {
    expect(whatsappNumber("0612 345 678", "XX")).toBeNull();
    expect(whatsappNumber("12345", "GB")).toBeNull();
    expect(whatsappNumber("call me", "GB")).toBeNull();
  });

  it("opens WhatsApp with the message written", () => {
    expect(whatsappLink("447700900123", " Hi Ada,\n\nSee you! ")).toBe(
      "https://wa.me/447700900123?text=Hi%20Ada%2C%0A%0ASee%20you!",
    );
  });
});
