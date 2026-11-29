import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { colorDistance, contrastRatio, hexToHue, hueDistance, parseHexColor, relativeLuminance } from "../src/lib/color";
import { readPageBackgrounds, readThemeTokens } from "../src/lib/page-backgrounds";

const css = readFileSync(join(process.cwd(), "src", "app", "globals.css"), "utf8");

describe("parseHexColor", () => {
  it("reads #rrggbb and #rgb, in either case", () => {
    expect(parseHexColor("#3a7bd5")).toEqual([0x3a, 0x7b, 0xd5]);
    expect(parseHexColor("#3A7BD5")).toEqual([0x3a, 0x7b, 0xd5]);
    expect(parseHexColor("#a1b")).toEqual([0xaa, 0x11, 0xbb]);
  });

  it.each(["", "red", "3a7bd5", "#3a7b", "#3a7bd5ff", "#ggg", "#12345g"])("throws on %j", (value) => {
    expect(() => parseHexColor(value)).toThrow(/hex color/);
  });
});

describe("relativeLuminance and contrastRatio, as WCAG 2 defines them", () => {
  it("gives 0 for black and 1 for white", () => {
    expect(relativeLuminance("#000000")).toBe(0);
    expect(relativeLuminance("#ffffff")).toBe(1);
  });

  it("gives 21:1 between black and white, and 1:1 between a color and itself", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 10);
    expect(contrastRatio("#3a7bd5", "#3a7bd5")).toBe(1);
  });

  it("is the same whichever color comes first", () => {
    expect(contrastRatio("#3a7bd5", "#e9ecec")).toBe(contrastRatio("#e9ecec", "#3a7bd5"));
  });

  it("matches the published figure for #767676 on white: 4.54:1", () => {
    expect(contrastRatio("#767676", "#ffffff")).toBeCloseTo(4.54, 2);
  });

  it("treats #rgb as its long form", () => {
    expect(contrastRatio("#fff", "#000")).toBeCloseTo(21, 10);
  });

  it("uses the linear light values: mid grey is darker than half", () => {
    expect(relativeLuminance("#808080")).toBeCloseTo(0.2159, 3);
  });
});

describe("colorDistance (CIE76, the distance between two colors in CIELAB)", () => {
  it("is 0 for one color, and 100 between black and white", () => {
    expect(colorDistance("#3a7bd5", "#3A7BD5")).toBe(0);
    expect(colorDistance("#000000", "#ffffff")).toBeCloseTo(100, 1);
  });

  it("does not depend on the order, and reads #rgb", () => {
    expect(colorDistance("#38821f", "#1f8528")).toBe(colorDistance("#1f8528", "#38821f"));
    expect(colorDistance("#fff", "#000")).toBeCloseTo(100, 1);
  });

  it("matches the CIELAB values of pure red: L 53.24, a 80.09, b 67.20, so 53.24 from black", () => {
    expect(colorDistance("#ff0000", "#000000")).toBeCloseTo(Math.hypot(53.24, 80.09, 67.2), 0);
  });

  it("is small for two near greens and large for green and magenta", () => {
    expect(colorDistance("#38821f", "#1f8528")).toBeLessThan(15);
    expect(colorDistance("#00aa00", "#aa00aa")).toBeGreaterThan(60);
  });
});

describe("hexToHue and hueDistance", () => {
  it("reads the hue in degrees", () => {
    expect(hexToHue("#ff0000")).toBe(0);
    expect(hexToHue("#00ff00")).toBe(120);
    expect(hexToHue("#0000ff")).toBe(240);
  });

  it("measures the shorter way round the circle", () => {
    expect(hueDistance(350, 10)).toBe(20);
    expect(hueDistance(10, 350)).toBe(20);
    expect(hueDistance(0, 180)).toBe(180);
    expect(hueDistance(90, 90)).toBe(0);
  });
});

describe("readThemeTokens and readPageBackgrounds", () => {
  it("reads the light and the dark page background from the site's own CSS", () => {
    const backgrounds = readPageBackgrounds(css);
    expect(backgrounds.light).toMatch(/^#[0-9a-f]{6}$/i);
    expect(backgrounds.dark).toMatch(/^#[0-9a-f]{6}$/i);
    expect(backgrounds.light).not.toBe(backgrounds.dark);
    // The light page is the lighter of the two.
    expect(relativeLuminance(backgrounds.light)).toBeGreaterThan(relativeLuminance(backgrounds.dark));
  });

  it("lets the dark block override only what it names", () => {
    const tokens = readThemeTokens(css);
    expect(tokens.light["--ink"]).toBeDefined();
    expect(tokens.dark["--ink"]).toBeDefined();
    expect(tokens.dark["--ink"]).not.toBe(tokens.light["--ink"]);
    // A token the dark block does not name is the light one.
    expect(tokens.dark["--target"]).toBe(tokens.light["--target"]);
  });

  it("reads a small stylesheet", () => {
    const small = `/* comment { --bg: #000000; } */
      :root { --bg: #ffffff; --x: 1; }
      @media (prefers-color-scheme: dark) { :root { --bg: #101010; } }`;
    expect(readPageBackgrounds(small)).toEqual({ light: "#ffffff", dark: "#101010" });
    expect(readThemeTokens(small).dark["--x"]).toBe("1");
  });

  it("reads a last declaration that has no closing semicolon", () => {
    const bare = ":root { --x: 1; --bg: #ffffff } @media (prefers-color-scheme: dark) { :root { --bg: #101010 } }";
    expect(readPageBackgrounds(bare)).toEqual({ light: "#ffffff", dark: "#101010" });
    expect(readThemeTokens(bare).light["--x"]).toBe("1");
  });

  it("names the token and the theme when a background is not a hex color", () => {
    const light = ":root { --bg: white; } @media (prefers-color-scheme: dark) { :root { --bg: #000000; } }";
    expect(() => readPageBackgrounds(light)).toThrow(/--bg.*light|light.*--bg/);
    expect(() => readPageBackgrounds(light)).toThrow(/"white"/);
    const dark = ":root { --bg: #ffffff; } @media (prefers-color-scheme: dark) { :root { --bg: black; } }";
    expect(() => readPageBackgrounds(dark)).toThrow(/--bg.*dark|dark.*--bg/);
    expect(() => readPageBackgrounds(dark)).toThrow(/"black"/);
  });

  it("says plainly what is missing", () => {
    expect(() => readPageBackgrounds(":root { --x: 1; }")).toThrow(/--bg/);
    expect(() => readPageBackgrounds(":root { --bg: #ffffff; }")).toThrow(/dark/);
    expect(() => readPageBackgrounds(":root { --bg: white; } @media (prefers-color-scheme: dark) { :root { --bg: #000000; } }")).toThrow(/hex color/);
  });
});
