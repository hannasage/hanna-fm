import { describe, expect, it } from "vitest";
import { draftIsLive, markSent, moveDraft } from "../src/lib/map-draft";

const MONTHS = ["2026-01", "2026-02", "2026-03", "2026-04", "2026-05"];

describe("the slider draft", () => {
  it("starts from the month on screen and aims at the index it was moved to", () => {
    expect(moveDraft(null, "2026-01", 3)).toEqual({ index: 3, base: "2026-01", sent: [] });
  });

  it("keeps the first base and the months already asked for when it moves again", () => {
    const first = markSent(moveDraft(null, "2026-01", 2), "2026-03");
    expect(moveDraft(first, "2026-03", 4)).toEqual({ index: 4, base: "2026-01", sent: ["2026-03"] });
  });

  it("is live while the month on screen is the base", () => {
    expect(draftIsLive(MONTHS, moveDraft(null, "2026-01", 3), "2026-01")).toBe(true);
  });

  it("stays live when an earlier request lands: A to B to C, with B arriving first", () => {
    const toB = markSent(moveDraft(null, "2026-01", 1), "2026-02");
    const toC = moveDraft(toB, "2026-01", 2);
    expect(draftIsLive(MONTHS, toC, "2026-02")).toBe(true);
  });

  it("ends when the month on screen is the one it aimed at", () => {
    const toC = markSent(moveDraft(markSent(moveDraft(null, "2026-01", 1), "2026-02"), "2026-02", 2), "2026-03");
    expect(draftIsLive(MONTHS, toC, "2026-03")).toBe(false);
  });

  it("ends when the month changes to one the slider never asked for, as on Back or on a Next link", () => {
    const draft = moveDraft(null, "2026-01", 3);
    expect(draftIsLive(MONTHS, draft, "2026-05")).toBe(false);
  });

  it("ends when its index is outside the list", () => {
    expect(draftIsLive(MONTHS, { index: 99, base: "2026-01", sent: [] }, "2026-01")).toBe(false);
  });

  it("is not duplicated when the same month is marked twice", () => {
    const once = markSent(moveDraft(null, "2026-01", 3), "2026-04");
    expect(markSent(once, "2026-04").sent).toEqual(["2026-04"]);
  });
});
