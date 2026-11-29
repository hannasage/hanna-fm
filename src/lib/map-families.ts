/** One genre family, as the family file names it. Only these three fields are read. */
export type Family = { id: string; name: string; color: string };

/** The family file is not in the shape this site reads. The message names the fault and holds no file content beyond an id. */
export class FamilyConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FamilyConfigError";
  }
}

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Reads `{ families: [{ id, name, color }] }`. Other fields are ignored. Throws a FamilyConfigError on any fault. */
export function parseFamilies(raw: unknown): Family[] {
  if (!isRecord(raw) || !Array.isArray(raw.families)) {
    throw new FamilyConfigError("The family file must be an object with a `families` list.");
  }
  if (raw.families.length === 0) throw new FamilyConfigError("The family file lists no families.");

  const seen = new Set<string>();
  return raw.families.map((entry, index): Family => {
    if (!isRecord(entry)) throw new FamilyConfigError(`Family ${index + 1} is not an object.`);
    const { id, name, color } = entry;
    if (typeof id !== "string" || id.trim() === "") throw new FamilyConfigError(`Family ${index + 1} has no id.`);
    if (typeof name !== "string" || name.trim() === "") throw new FamilyConfigError(`Family "${id}" has no name.`);
    if (typeof color !== "string" || !HEX_COLOR.test(color)) {
      throw new FamilyConfigError(`Family "${id}" needs a color written as #rrggbb.`);
    }
    if (seen.has(id)) throw new FamilyConfigError(`Family "${id}" appears twice.`);
    seen.add(id);
    return { id, name, color };
  });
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
