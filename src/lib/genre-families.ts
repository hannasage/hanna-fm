/**
 * The genre families file, `config/genre-families.json`. The owner edits it by hand: names, colors and
 * which tags sit in which family. This module checks the file and says what is wrong, in plain lines.
 * It reads no database and holds no secret, so a script and the tests can both use it.
 *
 * The file is an object with one key, `families`: a list. Each family has:
 *   slug   a short id in lower case with single hyphens, such as `family-01`. Unique.
 *   name   the label people see. Not empty.
 *   color  a hex color: `#rgb` or `#rrggbb`.
 *   tags   a list of tag names. Each is stored normalized (see `normalizeTagName`), is at most 100 characters,
 *          and sits in one family only.
 */

/** The most characters a tag name may hold. The database refuses a longer one. */
export const TAG_MAX_LENGTH = 100;

/** A surrogate half with no partner, which no database text can hold. */
const LONE_SURROGATE = /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g;

/**
 * The same rule the ingest tool applies before a tag is stored: NUL characters and lone surrogates dropped, lower case,
 * composed accents (Unicode NFC), every run of white space made one space, trimmed.
 */
export function normalizeTagName(name: string): string {
  return name
    .replaceAll("\u0000", "")
    .replace(LONE_SURROGATE, "")
    .toLowerCase()
    .normalize("NFC")
    .replace(/\s+/g, " ")
    .trim();
}

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const HEX_COLOR = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
const FAMILY_KEYS = new Set(["slug", "name", "color", "tags"]);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * Returns what is wrong with a parsed file, one line each. An empty list means the file is valid.
 * It checks the whole file and reports every problem, so the owner fixes them in one pass.
 */
export function validateGenreFamilies(value: unknown): string[] {
  if (!isRecord(value)) return ["The file must be an object with a `families` list."];
  const { families } = value;
  if (!Array.isArray(families)) return ["The file must hold a `families` list."];
  if (families.length === 0) return ["The `families` list is empty."];

  const problems: string[] = [];
  const slugs = new Map<string, number>();
  /** The first family that holds each tag, by normalized name: its position in the list and its label. */
  const owners = new Map<string, { index: number; label: string }>();

  families.forEach((entry: unknown, index) => {
    const where = `families[${index}]`;
    if (!isRecord(entry)) {
      problems.push(`${where}: a family must be an object.`);
      return;
    }
    for (const key of Object.keys(entry)) {
      if (!FAMILY_KEYS.has(key)) problems.push(`${where}: unknown key "${key}".`);
    }

    const { slug, name, color, tags } = entry;
    let label = where;
    if (typeof slug !== "string" || !SLUG.test(slug)) {
      problems.push(`${where}: slug must be lower case letters and digits, with single hyphens between them.`);
    } else {
      label = `${where} (${slug})`;
      slugs.set(slug, (slugs.get(slug) ?? 0) + 1);
    }
    if (typeof name !== "string" || name.trim() === "") problems.push(`${label}: name must be text that is not empty.`);
    if (typeof color !== "string" || !HEX_COLOR.test(color)) problems.push(`${label}: color must be a hex color such as #3a7bd5.`);

    if (!Array.isArray(tags)) {
      problems.push(`${label}: tags must be a list.`);
      return;
    }
    const seenHere = new Set<string>();
    tags.forEach((tag: unknown, position) => {
      if (typeof tag !== "string") {
        problems.push(`${label}: tag ${position} must be text.`);
        return;
      }
      const normalized = normalizeTagName(tag);
      if (tag === "" || normalized === "") {
        problems.push(`${label}: tag ${position} is empty.`);
        return;
      }
      if (Array.from(tag).length > TAG_MAX_LENGTH) {
        problems.push(`${label}: tag "${tag.slice(0, 20)}..." is longer than ${TAG_MAX_LENGTH} characters.`);
      }
      if (normalized !== tag) {
        problems.push(`${label}: tag "${tag}" is not normalized. Write it as "${normalized}".`);
      }
      if (seenHere.has(normalized)) {
        problems.push(`${label}: tag "${normalized}" is listed more than once.`);
        return;
      }
      seenHere.add(normalized);
      const owner = owners.get(normalized);
      if (owner === undefined) owners.set(normalized, { index, label });
      else if (owner.index !== index) problems.push(`tag "${normalized}" is in two families: ${owner.label} and ${label}.`);
    });
  });

  for (const [slug, count] of slugs) {
    if (count > 1) problems.push(`slug "${slug}" is used more than once.`);
  }
  return problems;
}
