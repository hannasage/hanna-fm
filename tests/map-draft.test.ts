import { describe, expect, it } from "vitest";
import { draftIsLive, markSent, moveDraft, needsRequest } from "../src/lib/map-draft";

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
    expect(draftIsLive(MONTHS, moveDraft(null, "2026-01", 3), "2026-01", false)).toBe(true);
  });

  it("stays live when an earlier request lands: A to B to C, with B arriving first", () => {
    const toB = markSent(moveDraft(null, "2026-01", 1), "2026-02");
    const toC = moveDraft(toB, "2026-01", 2);
    expect(draftIsLive(MONTHS, toC, "2026-02", true)).toBe(true);
  });

  it("ends when the month on screen is the one it aimed at", () => {
    const toC = markSent(moveDraft(markSent(moveDraft(null, "2026-01", 1), "2026-02"), "2026-02", 2), "2026-03");
    expect(draftIsLive(MONTHS, toC, "2026-03", false)).toBe(false);
  });

  it("ends when the month changes to one the slider never asked for, as on Back or on a Next link", () => {
    const draft = moveDraft(null, "2026-01", 3);
    expect(draftIsLive(MONTHS, draft, "2026-05", false)).toBe(false);
  });

  it("ends when its index is outside the list", () => {
    expect(draftIsLive(MONTHS, { index: 99, base: "2026-01", sent: [] }, "2026-01", false)).toBe(false);
  });

  it("is not duplicated when the same month is marked twice", () => {
    const once = markSent(moveDraft(null, "2026-01", 3), "2026-04");
    expect(markSent(once, "2026-04").sent).toEqual(["2026-04"]);
  });

  describe("A to B to A", () => {
    // The page shows A, the thumb goes to B and the request for B is sent, then the thumb comes back to A before B lands.
    const backToA = moveDraft(markSent(moveDraft(null, "2026-01", 1), "2026-02"), "2026-01", 0);

    it("still asks for A, because B is on its way and would land after the thumb left it", () => {
      expect(needsRequest(backToA, "2026-01", "2026-01")).toBe(true);
    });

    it("keeps the thumb on A while a request is in flight, so nothing jumps to B", () => {
      expect(draftIsLive(MONTHS, backToA, "2026-01", true)).toBe(true);
    });

    it("lets go of the thumb once nothing is in flight and the page shows A", () => {
      expect(draftIsLive(MONTHS, backToA, "2026-01", false)).toBe(false);
    });

    it("keeps the thumb on A when B lands first, until A lands too", () => {
      expect(draftIsLive(MONTHS, markSent(backToA, "2026-01"), "2026-02", true)).toBe(true);
    });
  });

  describe("needsRequest", () => {
    it("is true for a month other than the one on screen", () => {
      expect(needsRequest(moveDraft(null, "2026-01", 2), "2026-01", "2026-03")).toBe(true);
    });

    it("is false for the month on screen when nothing was asked for", () => {
      expect(needsRequest(moveDraft(null, "2026-01", 0), "2026-01", "2026-01")).toBe(false);
    });
  });
});
