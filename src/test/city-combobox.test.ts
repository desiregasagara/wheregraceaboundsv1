import { describe, expect, it } from "vitest";

import { matchPlaces } from "../scripts/city-combobox";
import { UK_PLACES } from "../data/uk-places";

const names = (q: string, circles = ["Cambridge"]) =>
  matchPlaces(q, UK_PLACES, circles).map((s) =>
    s.here ? `${s.name} ★` : s.name,
  );

describe("city suggestions", () => {
  it("shows the cities with a Circle before anything is typed", () => {
    expect(names("")).toEqual(["Cambridge ★"]);
  });

  it("narrows as they type, Circles first, then places starting with it", () => {
    expect(names("ca")).toEqual([
      "Cambridge ★",
      "Caerphilly",
      "Camberley",
      "Cannock",
      "Canterbury",
      "Cardiff",
    ]);
    expect(names("cam")).toEqual(["Cambridge ★", "Camberley", "Morecambe"]);
    expect(names("cambr")).toEqual(["Cambridge ★"]);
    // Places containing it come after those starting with it.
    expect(names("bridge")).toEqual([
      "Cambridge ★",
      "Bridgend",
      "Stourbridge",
      "Tonbridge",
      "Tunbridge Wells",
      "Uxbridge",
    ]);
  });

  it("ignores capitals and accents, and doesn't repeat a place", () => {
    expect(names("CAMBRÍDGE")).toEqual(["Cambridge ★"]);
    expect(names("york")).toEqual([]); // typed in full: nothing to suggest
    expect(names("york", ["York"])).toEqual(["York ★"]);
  });
});
