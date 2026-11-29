import { describe, expect, it } from "vitest";
import config from "../config/genre-families.json";
import { FamilyConfigError, contrastRatio, parseFamilies } from "../src/lib/map-families";

const ok = { families: [{ slug: "rock", name: "Rock", color: "#112233", tags: ["garage rock"] }] };

describe("parseFamilies, which reads config/genre-families.json", () => {
  it("reads the slug as the id, with name, color and tags", () => {
    expect(parseFamilies(ok)).toEqual([{ id: "rock", name: "Rock", color: "#112233", tags: ["garage rock"] }]);
  });

  it("writes a short color in full, in lower case, so every reader gets #rrggbb", () => {
    const short = { families: [{ slug: "a", name: "A", color: "#AbC", tags: [] }] };
    expect(parseFamilies(short)[0]!.color).toBe("#aabbcc");
    const long = { families: [{ slug: "a", name: "A", color: "#AABBCC", tags: [] }] };
    expect(parseFamilies(long)[0]!.color).toBe("#aabbcc");
  });

  it("keeps the order of the file", () => {
    const two = {
      families: [
        { slug: "b", name: "B", color: "#000000", tags: [] },
        { slug: "a", name: "A", color: "#ffffff", tags: [] },
      ],
    };
    expect(parseFamilies(two).map((f) => f.id)).toEqual(["b", "a"]);
  });

  it.each([
    ["null", null],
    ["a string", "rock"],
    ["an array", []],
    ["an object with no families", {}],
    ["families that is not a list", { families: "rock" }],
    ["an empty list", { families: [] }],
    ["a missing slug", { families: [{ name: "Rock", color: "#112233", tags: [] }] }],
    ["a bad color", { families: [{ slug: "rock", name: "Rock", color: "red", tags: [] }] }],
    ["a missing name", { families: [{ slug: "rock", color: "#112233", tags: [] }] }],
    ["tags that are not a list", { families: [{ slug: "rock", name: "Rock", color: "#112233", tags: "x" }] }],
    ["an unknown key", { families: [{ slug: "rock", name: "Rock", color: "#112233", tags: [], extra: 1 }] }],
  ])("rejects %s", (_name, value) => {
    expect(() => parseFamilies(value)).toThrow(FamilyConfigError);
  });

  it("rejects two families with the same slug, and names the slug", () => {
    const twice = {
      families: [
        { slug: "rock", name: "Rock", color: "#112233", tags: [] },
        { slug: "rock", name: "Rock again", color: "#445566", tags: [] },
      ],
    };
    expect(() => parseFamilies(twice)).toThrow(/rock/);
  });

  it("carries every problem the validator found in the message", () => {
    const bad = { families: [{ slug: "rock", name: "", color: "red", tags: [] }] };
    expect(() => parseFamilies(bad)).toThrow(/name[\s\S]*color/);
  });
});

describe("the real family file", () => {
  const families = parseFamilies(config);

  it("is read in full: every family with a unique id, a name and a full-length color", () => {
    expect(families.length).toBe(config.families.length);
    expect(new Set(families.map((f) => f.id)).size).toBe(families.length);
    for (const family of families) {
      expect(family.name.trim().length).toBeGreaterThan(0);
      expect(family.color).toMatch(/^#[0-9a-f]{6}$/);
    }
  });

  it("gives every family tags, which the map uses as its genres", () => {
    for (const family of families) expect(family.tags.length).toBeGreaterThan(0);
  });
});

describe("contrastRatio", () => {
  it("is 21 for black on white and 1 for the same color", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 5);
    expect(contrastRatio("#777722", "#777722")).toBeCloseTo(1, 5);
  });

  it("does not depend on the order", () => {
    expect(contrastRatio("#14181a", "#e9ecec")).toBeCloseTo(contrastRatio("#e9ecec", "#14181a"), 10);
  });
});
