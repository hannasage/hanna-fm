import { describe, expect, it } from "vitest";
import { focusPlan } from "../src/lib/map-focus";

describe("focusPlan", () => {
  it("leaves focus alone for a choice made on the map, in the legend, or from the list while the scene shows", () => {
    expect(focusPlan(false, "artist:a", null)).toBe("none");
    expect(focusPlan(false, "artist:a", "artist:a")).toBe("none");
  });

  it("moves focus to the panel after the panel redraws, when the choice is new", () => {
    expect(focusPlan(true, "artist:a", null)).toBe("after");
    expect(focusPlan(true, "artist:b", "artist:a")).toBe("after");
  });

  it("moves focus to the panel at once when the same dot is chosen again, because nothing will redraw", () => {
    expect(focusPlan(true, "artist:a", "artist:a")).toBe("now");
  });
});
