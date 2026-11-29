import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { colorDistance, contrastRatio, hexToHue, hueDistance } from "../src/lib/color";
import { MIN_COLOR_DISTANCE, MIN_CONTRAST, normalizeTagName, validateGenreFamilies } from "../src/lib/genre-families";
import { readPageBackgrounds, readThemeTokens } from "../src/lib/page-backgrounds";

const css = readFileSync(join(process.cwd(), "src", "app", "globals.css"), "utf8");
/** The page backgrounds, read from the site's own stylesheet. No test writes them again. */
const backgrounds = readPageBackgrounds(css);

const family = (overrides: Record<string, unknown> = {}) => ({
  slug: "family-01",
  name: "Family 01",
  color: "#3a7bd5",
  tags: ["synthetic rock", "synthetic indie rock"],
  ...overrides,
});

const file = (...families: unknown[]) => ({ families });

describe("validateGenreFamilies", () => {
  it("accepts a well-formed file", () => {
    const value = file(family(), family({ slug: "family-02", name: "Family 02", color: "#A1B", tags: ["synthetic jazz"] }));
    expect(validateGenreFamilies(value, backgrounds)).toEqual([]);
  });

  it("accepts a family with no tags yet, so the owner can add them by hand", () => {
    expect(validateGenreFamilies(file(family({ tags: [] })))).toEqual([]);
  });

  it("rejects a duplicate slug", () => {
    const problems = validateGenreFamilies(file(family(), family({ name: "Other", tags: ["synthetic jazz"] })));
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/slug "family-01".*more than once/);
  });

  it.each([
    ["a name instead of a hex code", "red"],
    ["a missing hash", "3a7bd5"],
    ["too few digits", "#3a7b"],
    ["too many digits", "#3a7bd5ff"],
    ["a letter that is not a hex digit", "#3a7bdg"],
    ["a number", 123456],
    ["null", null],
  ])("rejects a bad color: %s", (_label, color) => {
    const problems = validateGenreFamilies(file(family({ color })));
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/color/);
  });

  it("rejects a tag that sits in two families, and names both families", () => {
    const problems = validateGenreFamilies(
      file(family({ tags: ["synthetic rock", "synthetic jazz"] }), family({ slug: "family-02", name: "Two", tags: ["synthetic jazz"] })),
    );
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/"synthetic jazz".*family-01.*family-02/);
  });

  it("rejects a tag listed twice in one family", () => {
    const problems = validateGenreFamilies(file(family({ tags: ["synthetic rock", "synthetic rock"] })));
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/"synthetic rock".*more than once/);
  });

  it.each([
    ["capital letters", "Synthetic Rock"],
    ["a space at the start", " synthetic rock"],
    ["a space at the end", "synthetic rock "],
    ["two spaces in a row", "synthetic  rock"],
    ["an empty name", ""],
  ])("rejects a tag name that is not normalized: %s", (_label, tag) => {
    const problems = validateGenreFamilies(file(family({ tags: [tag] })));
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/tag/);
  });

  it("treats two spellings of one tag as the same tag", () => {
    // The second spelling is also not normalized, so it is reported on its own. The point is that it is not silently accepted.
    const problems = validateGenreFamilies(
      file(family({ tags: ["synthetic rock"] }), family({ slug: "family-02", name: "Two", tags: ["Synthetic  Rock"] })),
    );
    expect(problems.length).toBeGreaterThan(0);
    expect(problems.some((line) => /not normalized/.test(line))).toBe(true);
  });

  it.each([
    ["an empty slug", ""],
    ["capital letters", "Family"],
    ["a space", "family one"],
    ["an underscore", "family_one"],
    ["a leading hyphen", "-family"],
    ["a trailing hyphen", "family-"],
    ["a double hyphen", "family--one"],
    ["a number", 7],
  ])("rejects a bad slug: %s", (_label, slug) => {
    const problems = validateGenreFamilies(file(family({ slug })));
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/slug/);
  });

  it("rejects an empty or missing name", () => {
    expect(validateGenreFamilies(file(family({ name: "" })))[0]).toMatch(/name/);
    expect(validateGenreFamilies(file(family({ name: "   " })))[0]).toMatch(/name/);
    const without: Record<string, unknown> = family();
    delete without.name;
    expect(validateGenreFamilies(file(without))[0]).toMatch(/name/);
  });

  it("rejects tags that are not a list of text", () => {
    expect(validateGenreFamilies(file(family({ tags: "synthetic rock" })))[0]).toMatch(/tags/);
    expect(validateGenreFamilies(file(family({ tags: [1] })))[0]).toMatch(/tag/);
  });

  it("rejects a key it does not know, so a typo is not ignored", () => {
    const problems = validateGenreFamilies(file(family({ colour: "#000000" })));
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/colour/);
  });

  it.each([
    ["null", null],
    ["a list", []],
    ["text", "families"],
    ["an object with no families", {}],
    ["an object whose families is not a list", { families: {} }],
    ["no families at all", { families: [] }],
  ])("rejects a file that is %s", (_label, value) => {
    expect(validateGenreFamilies(value).length).toBeGreaterThan(0);
  });

  it("rejects a family that is not an object", () => {
    expect(validateGenreFamilies(file("family", null, 3, [])).length).toBe(4);
  });

  it("reports every problem in one pass", () => {
    const problems = validateGenreFamilies(
      file(family({ color: "red" }), family({ tags: ["synthetic rock"] }), family({ slug: "family-03", name: "Three", tags: ["synthetic rock"] })),
    );
    expect(problems.length).toBeGreaterThanOrEqual(3);
  });
});

describe("the contrast of a family color", () => {
  it("must reach 3:1 on the light and on the dark page background", () => {
    expect(MIN_CONTRAST).toBe(3);
    const passing = validateGenreFamilies(file(family({ color: "#3a7bd5" })), backgrounds);
    expect(passing).toEqual([]);
    expect(contrastRatio("#3a7bd5", backgrounds.light)).toBeGreaterThanOrEqual(3);
    expect(contrastRatio("#3a7bd5", backgrounds.dark)).toBeGreaterThanOrEqual(3);
  });

  it("names the family, the color, the ratio and the theme that fails, for the light page", () => {
    const problems = validateGenreFamilies(file(family({ slug: "family-07", color: "#c0c0c0" })), backgrounds);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("family-07");
    expect(problems[0]).toContain("#c0c0c0");
    expect(problems[0]).toMatch(/light/);
    expect(problems[0]).not.toMatch(/dark/);
    expect(problems[0]).toContain(`${(Math.floor(contrastRatio("#c0c0c0", backgrounds.light) * 100) / 100).toFixed(2)}:1`);
    expect(problems[0]).toContain("3:1");
    expect(problems[0]).toContain(backgrounds.light);
  });

  it("names the dark page when the dark page fails", () => {
    const problems = validateGenreFamilies(file(family({ slug: "family-08", color: "#222222" })), backgrounds);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("family-08");
    expect(problems[0]).toMatch(/dark/);
    expect(problems[0]).not.toMatch(/light/);
  });

  it("names both pages when both fail, in two lines", () => {
    const bad = { ...backgrounds, light: "#808080", dark: "#808080" };
    const problems = validateGenreFamilies(file(family({ color: "#808080" })), bad);
    expect(problems).toHaveLength(2);
    expect(problems.join("\n")).toMatch(/light/);
    expect(problems.join("\n")).toMatch(/dark/);
  });

  it("never shows a failing ratio as 3.00:1", () => {
    // Look for a grey on a grey whose ratio is just under 3, so the case is always tested. 256 x 256 pairs hold many.
    let pair: { color: string; background: string } | undefined;
    const grey = (value: number): string => `#${value.toString(16).padStart(2, "0").repeat(3)}`;
    for (let first = 0; first < 256 && pair === undefined; first += 1) {
      for (let second = 0; second < 256 && pair === undefined; second += 1) {
        const ratio = contrastRatio(grey(first), grey(second));
        if (ratio < 3 && ratio > 2.995) pair = { color: grey(first), background: grey(second) };
      }
    }
    expect(pair, "no grey pair with a ratio between 2.995 and 3").toBeDefined();
    const problems = validateGenreFamilies(file(family({ color: pair!.color })), { light: pair!.background, dark: "#000000" });
    const mine = problems.filter((line) => /light/.test(line));
    expect(mine).toHaveLength(1);
    expect(mine[0]).not.toContain("3.00:1");
    expect(mine[0]).toMatch(/2\.99:1/);
  });

  it("is reported for each failing family, and a color that is not a color is reported once, not as a contrast", () => {
    const problems = validateGenreFamilies(
      file(family({ color: "#ffffff" }), family({ slug: "family-02", tags: ["a"], color: "#000000" }), family({ slug: "family-03", tags: ["b"], color: "red" })),
      backgrounds,
    );
    expect(problems.filter((line) => /contrast/.test(line))).toHaveLength(2);
    expect(problems.filter((line) => /hex color/.test(line))).toHaveLength(1);
  });

  it("is not checked when no backgrounds are given, so the rest of the file can be checked on its own", () => {
    expect(validateGenreFamilies(file(family({ color: "#ffffff" })))).toEqual([]);
  });

  it("is refused outright when a background is not a hex color", () => {
    expect(() => validateGenreFamilies(file(family()), { light: "white", dark: "#000000" })).toThrow(/hex color/);
  });
});

describe("how far apart family colors are", () => {
  it("must be at least 15 apart (CIE76) for every pair, when the backgrounds are given", () => {
    expect(MIN_COLOR_DISTANCE).toBe(15);
    expect(validateGenreFamilies(file(family({ color: "#1f843c" }), family({ slug: "family-02", tags: ["a"], color: "#9c4bd5" })), backgrounds)).toEqual([]);
  });

  it("names both families, both colors and the distance when two are too alike", () => {
    const problems = validateGenreFamilies(
      file(family({ slug: "family-06", color: "#38821f" }), family({ slug: "family-13", tags: ["a"], color: "#1f8528" })),
      backgrounds,
    );
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("family-06");
    expect(problems[0]).toContain("family-13");
    expect(problems[0]).toContain("#38821f");
    expect(problems[0]).toContain("#1f8528");
    expect(problems[0]).toContain(`${(Math.floor(colorDistance("#38821f", "#1f8528") * 10) / 10).toFixed(1)}`);
    expect(problems[0]).toContain("15");
  });

  it("reports every close pair, once each, and compares non-neighbors too", () => {
    const problems = validateGenreFamilies(
      file(
        family({ slug: "family-01", color: "#38821f" }),
        family({ slug: "family-02", tags: ["a"], color: "#9c4bd5" }),
        family({ slug: "family-03", tags: ["b"], color: "#1f8528" }),
      ),
      backgrounds,
    );
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("family-01");
    expect(problems[0]).toContain("family-03");
  });

  it("is not checked when no backgrounds are given", () => {
    expect(validateGenreFamilies(file(family(), family({ slug: "family-02", tags: ["a"] })))).toEqual([]);
  });
});

describe("the shared validation cases", () => {
  // The same file is in hanna-fm-ingest, whose own check runs the same cases. Keep the two copies identical.
  const { cases } = JSON.parse(readFileSync(join(process.cwd(), "tests", "fixtures", "family-validation-cases.fixture.json"), "utf8")) as {
    cases: { name: string; valid: boolean; value: unknown }[];
  };

  it("has valid and invalid cases", () => {
    expect(cases.filter((each) => each.valid).length).toBeGreaterThan(5);
    expect(cases.filter((each) => !each.valid).length).toBeGreaterThan(30);
  });

  it.each(cases.map((each) => [each.name, each] as const))("%s", (_name, each) => {
    const problems = validateGenreFamilies(each.value, backgrounds);
    if (each.valid) expect(problems).toEqual([]);
    else expect(problems.length).toBeGreaterThan(0);
  });
});

describe("normalizeTagName", () => {
  it("lowercases, trims and collapses spaces, as the ingest side does", () => {
    expect(normalizeTagName("  Synthetic   Indie  ROCK ")).toBe("synthetic indie rock");
    expect(normalizeTagName("synthetic\trock\n")).toBe("synthetic rock");
  });

  it("makes composed and decomposed accents one name, and drops NUL characters and lone surrogates", () => {
    expect(normalizeTagName("cafe\u0301")).toBe("caf\u00e9");
    expect(normalizeTagName("ro\u0000ck")).toBe("rock");
    expect(normalizeTagName("ro\ud800ck")).toBe("rock");
    expect(normalizeTagName("\ud83c\udfb8 rock")).toBe("\ud83c\udfb8 rock");
  });
});

describe("config/genre-families.json", () => {
  const path = join(process.cwd(), "config", "genre-families.json");

  it("is valid, and every color reaches 3:1 on both page backgrounds", () => {
    const value: unknown = JSON.parse(readFileSync(path, "utf8"));
    expect(validateGenreFamilies(value, backgrounds)).toEqual([]);
  });

  it("keeps every pair of family colors at least 15 apart (CIE76), and every color away from the map's selected-dot orange", () => {
    const { families } = JSON.parse(readFileSync(path, "utf8")) as { families: { slug: string; color: string }[] };
    const tokens = readThemeTokens(css);
    const signals = [tokens.light["--signal"]!, tokens.dark["--signal"]!].map(hexToHue);
    for (const family of families) {
      for (const signal of signals) expect(hueDistance(hexToHue(family.color), signal), `${family.slug} against the selected-dot orange`).toBeGreaterThanOrEqual(25);
    }
    for (const [index, first] of families.entries()) {
      for (const second of families.slice(index + 1)) {
        expect(colorDistance(first.color, second.color), `${first.slug} and ${second.slug}`).toBeGreaterThanOrEqual(15);
      }
    }
  });

  it("holds about fifteen draft families, each with placeholder text only", () => {
    const value = JSON.parse(readFileSync(path, "utf8")) as { families: { slug: string; name: string; tags: string[] }[] };
    expect(value.families.length).toBeGreaterThanOrEqual(12);
    expect(value.families.length).toBeLessThanOrEqual(18);
    for (const each of value.families) expect(each.name).toBe(`Family ${each.slug.replace("family-", "")}`);
  });

  it("is checked by `npm run config:check`", () => {
    const run = spawnSync(process.execPath, ["config/check-genre-families.ts"], { encoding: "utf8" });
    expect(run.status).toBe(0);
    expect(run.stdout).toMatch(/config\/genre-families\.json is valid/);
  });
});

describe("config/check-genre-families.ts", () => {
  function runOn(contents: string): { status: number | null; stdout: string; stderr: string } {
    const dir = mkdtempSync(join(tmpdir(), "genre-families-"));
    try {
      const target = join(dir, "families.json");
      writeFileSync(target, contents);
      const run = spawnSync(process.execPath, ["config/check-genre-families.ts", target], { encoding: "utf8" });
      return { status: run.status, stdout: run.stdout, stderr: run.stderr };
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }

  it("exits 0 on a good file", () => {
    expect(runOn(JSON.stringify(file(family()))).status).toBe(0);
  });

  it("exits 1 on a color under 3:1, naming the family, the color, the ratio and the page", () => {
    const run = runOn(JSON.stringify(file(family({ slug: "family-09", color: "#c0c0c0" }))));
    expect(run.status).toBe(1);
    expect(run.stderr).toContain("family-09");
    expect(run.stderr).toContain("#c0c0c0");
    expect(run.stderr).toMatch(/\d\.\d\d:1/);
    expect(run.stderr).toMatch(/light/);
  });

  it("exits 1 on a duplicate slug, a bad color and a tag in two families, and names each", () => {
    const bad = file(
      family({ tags: ["synthetic rock"] }),
      family({ name: "Same slug", color: "blue", tags: ["synthetic rock"] }),
    );
    const run = runOn(JSON.stringify(bad));
    expect(run.status).toBe(1);
    expect(run.stderr).toMatch(/more than once/);
    expect(run.stderr).toMatch(/color/);
    expect(run.stderr).toMatch(/"synthetic rock"/);
  });

  it("exits 1 on text that is not JSON", () => {
    const run = runOn("{ not json");
    expect(run.status).toBe(1);
    expect(run.stderr).toMatch(/not valid JSON/);
  });

  it("exits 1 when the file is missing", () => {
    const run = spawnSync(process.execPath, ["config/check-genre-families.ts", join(tmpdir(), "no-such-families-file.json")], { encoding: "utf8" });
    expect(run.status).toBe(1);
    expect(run.stderr).toMatch(/could not read/);
  });
});
