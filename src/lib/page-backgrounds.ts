/**
 * Reads the site's colour tokens out of its stylesheet text, so the genre families check takes the page backgrounds from
 * `src/app/globals.css` and no second copy of them exists. It reads text it is given and touches no file itself.
 * The stylesheet's shape is: a `:root { ... }` block of light tokens, then an
 * `@media (prefers-color-scheme: dark) { :root { ... } }` block that overrides some of them.
 */
import { parseHexColor } from "./color.ts";

export type PageBackgrounds = { light: string; dark: string };
export type ThemeTokens = { light: Record<string, string>; dark: Record<string, string> };

function declarations(block: string): Record<string, string> {
  const found: Record<string, string> = {};
  // A declaration ends at a semicolon or at the end of its block, so the last one may leave the semicolon out.
  for (const match of block.matchAll(/(--[\w-]+)\s*:\s*([^;]+?)\s*(?:;|$)/g)) found[match[1]!] = match[2]!.trim();
  return found;
}

/** The custom properties (`--name: value`) of each theme. The dark theme is the light one with the dark block laid over it. */
export function readThemeTokens(css: string): ThemeTokens {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const dark = /@media\s*\(\s*prefers-color-scheme\s*:\s*dark\s*\)\s*\{\s*:root\s*\{([^}]*)\}/.exec(text);
  const withoutDark = dark ? text.replace(dark[0], "") : text;
  const light = /:root\s*\{([^}]*)\}/.exec(withoutDark);
  const lightTokens = light ? declarations(light[1]!) : {};
  return { light: lightTokens, dark: { ...lightTokens, ...(dark ? declarations(dark[1]!) : {}) } };
}

/** The page background of each theme: the `--bg` token. Throws, saying what is missing, rather than guess. */
export function readPageBackgrounds(css: string): PageBackgrounds {
  const tokens = readThemeTokens(css);
  const light = tokens.light["--bg"];
  if (light === undefined) throw new Error("The stylesheet has no --bg token in its :root block, so the light page background is unknown.");
  const dark = /@media\s*\(\s*prefers-color-scheme\s*:\s*dark\s*\)\s*\{\s*:root\s*\{[^}]*--bg\s*:/.test(css.replace(/\/\*[\s\S]*?\*\//g, ""))
    ? tokens.dark["--bg"]
    : undefined;
  if (dark === undefined) throw new Error("The stylesheet's dark block sets no --bg token, so the dark page background is unknown.");
  for (const [theme, value] of [["light", light], ["dark", dark]] as const) {
    try {
      parseHexColor(value);
    } catch {
      throw new Error(`The --bg token of the ${theme} theme is "${value}", which is not a hex color (#rgb or #rrggbb).`);
    }
  }
  return { light, dark };
}
