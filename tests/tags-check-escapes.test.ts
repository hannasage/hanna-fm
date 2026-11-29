import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { testEnv } from "./support/env";

/**
 * 20261124020000_tags_check_escapes.sql writes the tags.name check again with every white space character as an escape,
 * never as the character itself. The merged migration before it holds the characters themselves, so a viewer that
 * hides them hid the rule. Only the new file is checked here: the merged one is final and cannot change.
 */
const env = testEnv();
const migrations = join(process.cwd(), "supabase", "migrations");
const NAME = "20261124020000_tags_check_escapes.sql";
const sql = readFileSync(join(migrations, NAME), "utf8");
const CHECK = "23514";

/** Tab, new line, carriage return, form feed, vertical tab, U+00A0, U+1680, U+2000 to U+200A, U+2028, U+2029, U+202F, U+205F, U+3000, U+FEFF. */
const REFUSED: number[] = [
  0x09, 0x0a, 0x0d, 0x0c, 0x0b, 0xa0, 0x1680,
  ...Array.from({ length: 0x200a - 0x2000 + 1 }, (_, n) => 0x2000 + n),
  0x2028, 0x2029, 0x202f, 0x205f, 0x3000, 0xfeff,
];
const hex = (code: number): string => `U+${code.toString(16).toUpperCase().padStart(4, "0")}`;

let db: Client;

beforeAll(async () => {
  db = new Client({ connectionString: env.dbUrl });
  await db.connect();
});

afterAll(async () => {
  await db?.end();
});

async function rolledBack<T>(body: () => Promise<T>): Promise<T> {
  await db.query("begin");
  try {
    return await body();
  } finally {
    await db.query("rollback");
  }
}

async function attempt(name: string): Promise<{ code?: string }> {
  await db.query("savepoint attempt");
  try {
    await db.query("insert into public.tags (name) values ($1)", [name]);
    await db.query("release savepoint attempt");
    return {};
  } catch (error) {
    await db.query("rollback to savepoint attempt");
    return { code: (error as { code?: string }).code };
  }
}

describe("the migration file", () => {
  it("sorts after the hardening migration", () => {
    const files = readdirSync(migrations).filter((name) => name.endsWith(".sql")).sort();
    expect(files.indexOf(NAME)).toBeGreaterThan(files.indexOf("20261124010000_tags_hardening.sql"));
  });

  it("and every migration after it, holds no character from the white space set, only escapes", () => {
    // The hardening migration before it is merged and final, and holds the characters themselves. It is not checked.
    const files = readdirSync(migrations).filter((name) => name.endsWith(".sql")).sort();
    const later = files.slice(files.indexOf(NAME));
    expect(later[0]).toBe(NAME);
    for (const file of later) {
      const text = readFileSync(join(migrations, file), "utf8");
      const found = [...text].filter((char) => char !== "\n" && REFUSED.includes(char.codePointAt(0)!));
      expect(found.map((char) => hex(char.codePointAt(0)!)), file).toEqual([]);
    }
  });

  it("holds no character from the white space set, and no tab or other control character, only escapes", () => {
    const found = [...sql].filter((char) => char !== "\n" && REFUSED.includes(char.codePointAt(0)!));
    expect(found.map((char) => hex(char.codePointAt(0)!))).toEqual([]);
    expect([...sql].filter((char) => char.codePointAt(0)! > 0x7e).map((char) => hex(char.codePointAt(0)!))).toEqual([]);
  });

  it("names every character of the set as an escape", () => {
    const class_ = /name !~ '\[([^\]]*)\]'/.exec(sql)?.[1];
    expect(class_, "the check's character class").toBeDefined();
    for (const escape of ["\\t", "\\n", "\\r", "\\f", "\\v", "\\u00a0", "\\u1680", "\\u2000-\\u200a", "\\u2028", "\\u2029", "\\u202f", "\\u205f", "\\u3000", "\\ufeff"]) {
      expect(class_, escape).toContain(escape);
    }
  });

  it("drops the old check only if it is there, and adds it once", () => {
    expect(sql).toMatch(/alter table public\.tags drop constraint if exists tags_name_check;/);
    expect(sql.match(/add constraint tags_name_check/g)).toHaveLength(1);
    expect(sql).not.toMatch(/drop constraint (?!if exists)/);
  });
});

describe("the tags.name check after the migration", () => {
  it.each(REFUSED.map((code) => [hex(code), code] as const))("refuses %s inside a name, at the start and at the end", async (_label, code) => {
    await rolledBack(async () => {
      const char = String.fromCodePoint(code);
      expect((await attempt(`a${char}b`)).code).toBe(CHECK);
      expect((await attempt(`${char}ab`)).code).toBe(CHECK);
      expect((await attempt(`ab${char}`)).code).toBe(CHECK);
    });
  });

  it("still accepts a plain name, a single inner space, accents, and characters that are not white space", async () => {
    await rolledBack(async () => {
      for (const name of ["rock", "indie rock", "post-punk", "r&b", "caf\u00e9", "a\u200bb", "x".repeat(100)]) {
        expect((await attempt(name)).code, name).toBeUndefined();
      }
    });
  });

  it("still refuses an empty name, a name over 100 characters, a space at either end and two spaces in a row", async () => {
    await rolledBack(async () => {
      for (const name of ["", "x".repeat(101), " a", "a ", "a  b"]) expect((await attempt(name)).code, JSON.stringify(name)).toBe(CHECK);
    });
  });

  it("can be run again, with the same result", async () => {
    await rolledBack(async () => {
      await db.query(sql);
      await db.query(sql);
      expect((await attempt("a\tb")).code).toBe(CHECK);
      expect((await attempt("a b")).code).toBeUndefined();
    });
  });

  it("can be run on a table that already holds names", async () => {
    await rolledBack(async () => {
      await db.query("insert into public.tags (name) values ('rock'), ('jazz')");
      await db.query(sql);
      expect((await db.query("select count(*)::int as n from public.tags")).rows[0]).toEqual({ n: 2 });
    });
  });
});
