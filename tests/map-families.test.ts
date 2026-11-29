import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { FamilyConfigError, contrastRatio, parseFamilies } from "../src/lib/map-families";
import { FIXTURE_FAMILY_FILE } from "../src/lib/map-families-fixture";
import fixture from "./fixtures/genre-families.fixture.json";

const ok = { families: [{ id: "rock", name: "Rock", color: "#112233" }] };

describe("parseFamilies", () => {
  it("reads id, name and color", () => {
    expect(parseFamilies(ok)).toEqual([{ id: "rock", name: "Rock", color: "#112233" }]);
  });

  it("ignores fields it does not use", () => {
    const withExtra = { families: [{ id: "rock", name: "Rock", color: "#112233", genres: ["garage"] }], version: 2 };
    expect(parseFamilies(withExtra)).toEqual([{ id: "rock", name: "Rock", color: "#112233" }]);
  });

  it("keeps the order of the file", () => {
    const two = {
      families: [
        { id: "b", name: "B", color: "#000000" },
        { id: "a", name: "A", color: "#ffffff" },
      ],
    };
    expect(parseFamilies(two).map((f) => f.id)).toEqual(["b", "a"]);
  });

  it.each([
    ["null", null],
    ["a string", "rock"],
    ["a number", 3],
    ["an array", []],
    ["an object with no families", {}],
    ["families that is not a list", { families: "rock" }],
    ["an empty list", { families: [] }],
  ])("rejects %s", (_name, value) => {
    expect(() => parseFamilies(value)).toThrow(FamilyConfigError);
  });

  it.each([
    ["a missing id", { name: "Rock", color: "#112233" }],
    ["an empty id", { id: "", name: "Rock", color: "#112233" }],
    ["an id that is not a string", { id: 4, name: "Rock", color: "#112233" }],
    ["a missing name", { id: "rock", color: "#112233" }],
    ["an empty name", { id: "rock", name: "  ", color: "#112233" }],
    ["a missing color", { id: "rock", name: "Rock" }],
    ["a color with no hash", { id: "rock", name: "Rock", color: "112233" }],
    ["a short color", { id: "rock", name: "Rock", color: "#123" }],
    ["a color that is not hex", { id: "rock", name: "Rock", color: "#12345z" }],
    ["a family that is null", null],
  ])("rejects a family with %s", (_name, family) => {
    expect(() => parseFamilies({ families: [family] })).toThrow(FamilyConfigError);
  });

  it("rejects two families with the same id", () => {
    const twice = {
      families: [
        { id: "rock", name: "Rock", color: "#112233" },
        { id: "rock", name: "Rock again", color: "#445566" },
      ],
    };
    expect(() => parseFamilies(twice)).toThrow(/rock/);
  });

  it("says which family is wrong", () => {
    expect(() => parseFamilies({ families: [{ id: "rock", name: "Rock", color: "red" }] })).toThrow(/rock/);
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

describe("the fixture family file", () => {
  const families = parseFamilies(fixture);

  it("is the same list the site reads until the real file lands", () => {
    expect(FIXTURE_FAMILY_FILE).toEqual(fixture);
  });

  /** The page colors, read from the stylesheet so the check follows the tokens. */
  const css = readFileSync(join(process.cwd(), "src/app/globals.css"), "utf8");
  const lightBg = /:root\s*{[^}]*--bg:\s*(#[0-9a-f]{6})/i.exec(css)?.[1];
  const darkBg = /prefers-color-scheme:\s*dark\)\s*{\s*:root\s*{[^}]*--bg:\s*(#[0-9a-f]{6})/i.exec(css)?.[1];

  it("holds the page colors it is checked against", () => {
    expect(lightBg).toBeDefined();
    expect(darkBg).toBeDefined();
  });

  it("has several families", () => {
    expect(families.length).toBeGreaterThanOrEqual(6);
  });

  it("gives every family a color that reads at 3 to 1 or better on the light and the dark page", () => {
    for (const family of families) {
      expect(contrastRatio(family.color, lightBg!), `${family.id} on light`).toBeGreaterThanOrEqual(3);
      expect(contrastRatio(family.color, darkBg!), `${family.id} on dark`).toBeGreaterThanOrEqual(3);
    }
  });

  it("gives every family its own color", () => {
    expect(new Set(families.map((f) => f.color)).size).toBe(families.length);
  });
});
