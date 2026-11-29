import { validateGenreFamilies } from "./genre-families";

/** What the map needs of a genre family: the slug as its id, the label, and a color written `#rrggbb`. */
export type Family = { id: string; name: string; color: string };

/** A family as `config/genre-families.json` holds it. The map uses the tags as the genres of the family. */
export type FamilyConfig = Family & { tags: string[] };

/** The family file is not in the shape the site reads. The message lists every problem the validator found. */
export class FamilyConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FamilyConfigError";
  }
}

/** `#abc` and `#AABBCC` both become `#aabbcc`, so every reader sees one form. */
function fullHex(color: string): string {
  const lower = color.toLowerCase();
  return lower.length === 4 ? `#${lower[1]}${lower[1]}${lower[2]}${lower[2]}${lower[3]}${lower[3]}` : lower;
}

/**
 * Reads the family file. The file is checked by the same validator the owner's `config:check` script uses
 * (`src/lib/genre-families.ts`), so the two cannot disagree. Throws a FamilyConfigError that lists every problem.
 */
export function parseFamilies(raw: unknown): FamilyConfig[] {
  const problems = validateGenreFamilies(raw);
  if (problems.length > 0) throw new FamilyConfigError(problems.join(" "));
  const { families } = raw as { families: { slug: string; name: string; color: string; tags: string[] }[] };
  return families.map(({ slug, name, color, tags }) => ({ id: slug, name, color: fullHex(color), tags: [...tags] }));
}

function channel(hex: string, start: number): number {
  const value = parseInt(hex.slice(start, start + 2), 16) / 255;
  return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

function luminance(hex: string): number {
  return 0.2126 * channel(hex, 1) + 0.7152 * channel(hex, 3) + 0.0722 * channel(hex, 5);
}

/** The WCAG contrast ratio of two `#rrggbb` colors: 1 for the same color, 21 for black on white. */
export function contrastRatio(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}
