import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { testEnv } from "./support/env";

/**
 * The tags, artist_tags and artist_tag_fetches tables, checked in the database and at the HTTP door.
 * Every row is synthetic. Database checks run inside a transaction that rolls back, so no
 * row is ever committed and no other test file sees one.
 */
const env = testEnv();
const TABLES = ["artist_tag_fetches", "artist_tags", "tags"] as const;
const SEQUENCES = ["tags_id_seq"] as const;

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

/** Runs one statement in a savepoint, so a refused row does not end the transaction. */
async function attempt(sql: string, values: unknown[] = []): Promise<{ code?: string }> {
  await db.query("savepoint attempt");
  try {
    await db.query(sql, values);
    await db.query("release savepoint attempt");
    return {};
  } catch (error) {
    await db.query("rollback to savepoint attempt");
    return { code: (error as { code?: string }).code };
  }
}

const UNIQUE = "23505";
const CHECK = "23514";
const FOREIGN_KEY = "23503";

let counter = 0;

async function addItem(kind: "artist" | "track"): Promise<number> {
  counter += 1;
  const mbid = `00000000-0000-4000-8000-${String(counter).padStart(12, "0")}`;
  const result = await db.query<{ id: string }>(
    `insert into public.items (kind, name, source_key, state, mbid, resolved_at)
     values ($1, $2, $3, 'resolved', $4, now()) returning id`,
    [kind, `Synthetic ${counter}`, `synthetic-${counter}`, mbid],
  );
  return Number(result.rows[0]!.id);
}

async function addTag(name: string): Promise<number> {
  const result = await db.query<{ id: string }>("insert into public.tags (name) values ($1) returning id", [name]);
  return Number(result.rows[0]!.id);
}

describe("the tables", () => {
  it("exist in public", async () => {
    const result = await db.query<{ relname: string }>(
      `select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relkind = 'r' and c.relname = any($1) order by 1`,
      [[...TABLES]],
    );
    expect(result.rows.map((r) => r.relname)).toEqual([...TABLES].sort());
  });

  it("have row-level security enabled and forced", async () => {
    const result = await db.query<{ relname: string; on: boolean; forced: boolean }>(
      `select c.relname, c.relrowsecurity as on, c.relforcerowsecurity as forced
         from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relname = any($1) order by 1`,
      [[...TABLES]],
    );
    expect(result.rows).toEqual([...TABLES].sort().map((relname) => ({ relname, on: true, forced: true })));
  });

  it("have no policy", async () => {
    const result = await db.query(
      `select tablename from pg_policies where schemaname = 'public' and tablename = any($1)`,
      [[...TABLES]],
    );
    expect(result.rows).toEqual([]);
  });
});

describe("privileges", () => {
  const PRIVS = "SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER";

  it.each(["anon", "authenticated"])("%s holds nothing on the tables or their columns", async (role) => {
    for (const table of TABLES) {
      const held = await db.query<{ table: boolean; column: boolean }>(
        `select has_table_privilege($1, $2::regclass, '${PRIVS}') as "table",
                has_any_column_privilege($1, $2::regclass, 'SELECT,INSERT,UPDATE,REFERENCES') as "column"`,
        [role, `public.${table}`],
      );
      expect(held.rows[0], `${role} on ${table}`).toEqual({ table: false, column: false });
    }
  });

  it.each(["anon", "authenticated"])("%s holds nothing on the sequences", async (role) => {
    for (const sequence of SEQUENCES) {
      const held = await db.query<{ held: boolean }>(
        `select has_sequence_privilege($1, $2::regclass, 'USAGE,SELECT,UPDATE') as held`,
        [role, `public.${sequence}`],
      );
      expect(held.rows[0]!.held, `${role} on ${sequence}`).toBe(false);
    }
  });

  it("PUBLIC holds nothing in any access list of the tables or sequences", async () => {
    const result = await db.query(
      `select c.relname, a.privilege_type
         from pg_class c join pg_namespace n on n.oid = c.relnamespace,
              lateral aclexplode(coalesce(c.relacl, acldefault((case when c.relkind = 'S' then 's' else 'r' end)::"char", c.relowner))) a
        where n.nspname = 'public' and c.relname = any($1) and a.grantee = 0`,
      [[...TABLES, ...SEQUENCES]],
    );
    expect(result.rows).toEqual([]);
  });

  it("the service role reaches the tables", async () => {
    const held = await db.query<{ table: string; ok: boolean }>(
      `select t as "table", has_table_privilege('service_role', ('public.' || t)::regclass, 'SELECT,INSERT,UPDATE,DELETE') as ok
         from unnest($1::text[]) as t order by 1`,
      [[...TABLES]],
    );
    expect(held.rows).toEqual([...TABLES].sort().map((table) => ({ table, ok: true })));
  });
});

describe("the service role", () => {
  it("can write all three tables, through the database role and through the HTTP door with the service key", async () => {
    await rolledBack(async () => {
      const artist = await addItem("artist");
      await db.query("set local role service_role");
      const tag = await db.query<{ id: string }>("insert into public.tags (name) values ('synthetic rock') returning id");
      const tagId = Number(tag.rows[0]!.id);
      await db.query(
        "insert into public.artist_tags (artist_id, tag_id, source, vote_count) values ($1, $2, 'musicbrainz', 3)",
        [artist, tagId],
      );
      await db.query(
        `insert into public.artist_tag_fetches (artist_id, source, outcome, fetched_at, last_attempt_at)
         values ($1, 'musicbrainz', 'ok', now(), now())`,
        [artist],
      );
      await db.query("update public.artist_tags set vote_count = 4 where artist_id = $1", [artist]);
      expect((await db.query("select count(*)::int as n from public.artist_tags")).rows[0]).toEqual({ n: 1 });
      await db.query("delete from public.artist_tag_fetches where artist_id = $1", [artist]);
      await db.query("delete from public.artist_tags where artist_id = $1", [artist]);
      await db.query("delete from public.tags where id = $1", [tagId]);
    });
  });

  it("writes and reads a tag over HTTP with the service key, and cleans up", async () => {
    const headers = {
      apikey: env.serviceRoleKey,
      Authorization: `Bearer ${env.serviceRoleKey}`,
      "Content-Type": "application/json",
      Prefer: "return=representation",
    };
    const url = `${env.apiUrl}/rest/v1/tags`;
    const made = await fetch(url, { method: "POST", headers, body: JSON.stringify({ name: "synthetic http tag" }) });
    expect(made.status).toBe(201);
    const [row] = (await made.json()) as { id: number; name: string }[];
    expect(row?.name).toBe("synthetic http tag");
    const read = await fetch(`${url}?id=eq.${row!.id}&select=name`, { headers });
    expect(await read.json()).toEqual([{ name: "synthetic http tag" }]);
    const removed = await fetch(`${url}?id=eq.${row!.id}`, { method: "DELETE", headers });
    expect(removed.status).toBe(200);
  });
});

describe.each([
  ["anon key", () => env.anonKey],
  ["publishable key", () => env.publishableKey ?? ""],
] as [string, () => string][])("a browser request with the %s", (_label, getKey) => {
  const headers = (extra: Record<string, string> = {}) => ({
    apikey: getKey(),
    Authorization: `Bearer ${getKey()}`,
    "Content-Type": "application/json",
    ...extra,
  });

  const probes: [string, Record<string, unknown>, string][] = [
    ["tags", { name: "browser write" }, "id=gte.0"],
    ["artist_tags", { artist_id: 1, tag_id: 1, source: "musicbrainz", vote_count: 1 }, "artist_id=gte.0"],
    ["artist_tag_fetches", { artist_id: 1, source: "musicbrainz", outcome: "ok" }, "artist_id=gte.0"],
  ];

  it("has a key to send", () => {
    expect(getKey().length).toBeGreaterThan(0);
  });

  it.each(probes)("is refused with 42501 on every read and write of %s", async (table, row, filter) => {
    const url = `${env.apiUrl}/rest/v1/${table}`;
    const calls: [string, Response][] = [
      ["select", await fetch(`${url}?select=*`, { headers: headers() })],
      ["insert", await fetch(url, { method: "POST", headers: headers(), body: JSON.stringify(row) })],
      ["update", await fetch(`${url}?${filter}`, { method: "PATCH", headers: headers(), body: JSON.stringify(row) })],
      ["delete", await fetch(`${url}?${filter}`, { method: "DELETE", headers: headers() })],
    ];
    for (const [what, res] of calls) {
      const body = (await res.json().catch(() => null)) as { code?: string } | null;
      expect(body?.code, `${what} on ${table}: status ${res.status}`).toBe("42501");
    }
  });
});

describe("tags", () => {
  it("holds one row per name", async () => {
    await rolledBack(async () => {
      await addTag("synthetic rock");
      expect((await attempt("insert into public.tags (name) values ('synthetic rock')")).code).toBe(UNIQUE);
      expect((await attempt("insert into public.tags (name) values ('synthetic jazz')")).code).toBeUndefined();
    });
  });

  it.each([
    ["an empty name", ""],
    ["a name with a space at the start", " synthetic rock"],
    ["a name with a space at the end", "synthetic rock "],
    ["a name with two spaces in a row", "synthetic  rock"],
    ["a name over 100 characters", "x".repeat(101)],
  ])("refuses %s", async (_label, name) => {
    await rolledBack(async () => {
      expect((await attempt("insert into public.tags (name) values ($1)", [name])).code).toBe(CHECK);
    });
  });

  it.each([
    ["a tab at the start", "\tsynthetic rock"],
    ["a new line at the end", "synthetic rock\n"],
    ["a no-break space at the start", " synthetic rock"],
    ["a no-break space at the end", "synthetic rock "],
    ["a tab inside", "synthetic\trock"],
    ["a no-break space inside", "synthetic rock"],
    ["an ideographic space inside", "synthetic　rock"],
  ])("refuses %s, because the ingest tool turns every kind of white space into one plain space", async (_label, name) => {
    await rolledBack(async () => {
      expect((await attempt("insert into public.tags (name) values ($1)", [name])).code).toBe(CHECK);
    });
  });

  it("accepts a name of exactly 100 characters, and one with a single inner space", async () => {
    await rolledBack(async () => {
      expect((await attempt("insert into public.tags (name) values ($1)", ["x".repeat(100)])).code).toBeUndefined();
      expect((await attempt("insert into public.tags (name) values ('synthetic indie rock')")).code).toBeUndefined();
    });
  });

  it("refuses a null name", async () => {
    await rolledBack(async () => {
      expect((await attempt("insert into public.tags (name) values (null)")).code).toBe("23502");
    });
  });
});

describe("artist_tags", () => {
  const insertSql = `insert into public.artist_tags (artist_id, tag_id, source, vote_count) values ($1, $2, $3, $4)`;

  it("stores a tag for an artist, with defaults for is_genre and fetched_at", async () => {
    await rolledBack(async () => {
      const artist = await addItem("artist");
      const tag = await addTag("synthetic rock");
      expect((await attempt(insertSql, [artist, tag, "musicbrainz", 3])).code).toBeUndefined();
      const row = await db.query("select is_genre, vote_count, fetched_at is not null as stamped from public.artist_tags");
      expect(row.rows).toEqual([{ is_genre: false, vote_count: 3, stamped: true }]);
    });
  });

  it("holds one row for each artist, tag and source", async () => {
    await rolledBack(async () => {
      const artist = await addItem("artist");
      const tag = await addTag("synthetic rock");
      await db.query(insertSql, [artist, tag, "musicbrainz", 1]);
      expect((await attempt(insertSql, [artist, tag, "musicbrainz", 2])).code).toBe(UNIQUE);
    });
  });

  it("allows the same tag from a second source, so Last.fm needs no migration", async () => {
    await rolledBack(async () => {
      const artist = await addItem("artist");
      const tag = await addTag("synthetic rock");
      await db.query(insertSql, [artist, tag, "musicbrainz", 1]);
      expect((await attempt(insertSql, [artist, tag, "lastfm", 40])).code).toBeUndefined();
    });
  });

  it("refuses an unknown source and a negative vote count", async () => {
    await rolledBack(async () => {
      const artist = await addItem("artist");
      const tag = await addTag("synthetic rock");
      expect((await attempt(insertSql, [artist, tag, "spotify", 1])).code).toBe(CHECK);
      expect((await attempt(insertSql, [artist, tag, "musicbrainz", -1])).code).toBe(CHECK);
    });
  });

  it("refuses an artist that does not exist, a tag that does not exist, and an item that is not an artist", async () => {
    await rolledBack(async () => {
      const artist = await addItem("artist");
      const track = await addItem("track");
      const tag = await addTag("synthetic rock");
      expect((await attempt(insertSql, [999999999, tag, "musicbrainz", 1])).code).toBe(FOREIGN_KEY);
      expect((await attempt(insertSql, [artist, 999999999, "musicbrainz", 1])).code).toBe(FOREIGN_KEY);
      expect((await attempt(insertSql, [track, tag, "musicbrainz", 1])).code).toBe(FOREIGN_KEY);
    });
  });

  it("goes with its artist and with its tag", async () => {
    await rolledBack(async () => {
      const first = await addItem("artist");
      const second = await addItem("artist");
      const tagA = await addTag("synthetic rock");
      const tagB = await addTag("synthetic jazz");
      await db.query(insertSql, [first, tagA, "musicbrainz", 1]);
      await db.query(insertSql, [second, tagA, "musicbrainz", 1]);
      await db.query(insertSql, [second, tagB, "musicbrainz", 1]);

      await db.query("delete from public.items where id = $1", [first]);
      expect((await db.query("select count(*)::int as n from public.artist_tags")).rows[0]).toEqual({ n: 2 });
      await db.query("delete from public.tags where id = $1", [tagB]);
      expect((await db.query("select count(*)::int as n from public.artist_tags")).rows[0]).toEqual({ n: 1 });
    });
  });
});

describe("artist_tag_fetches", () => {
  const ok = `insert into public.artist_tag_fetches (artist_id, source, outcome, fetched_at, last_attempt_at)
              values ($1, 'musicbrainz', 'ok', now(), now())`;
  const failed = `insert into public.artist_tag_fetches (artist_id, source, outcome, failure_kind, failures, last_attempt_at)
                  values ($1, 'musicbrainz', 'failed', $2, 1, now())`;

  it("records a good fetch and a failed one", async () => {
    await rolledBack(async () => {
      const first = await addItem("artist");
      const second = await addItem("artist");
      expect((await attempt(ok, [first])).code).toBeUndefined();
      expect((await attempt(failed, [second, "http_503"])).code).toBeUndefined();
    });
  });

  it("holds one row for each artist and source", async () => {
    await rolledBack(async () => {
      const artist = await addItem("artist");
      await db.query(ok, [artist]);
      expect((await attempt(ok, [artist])).code).toBe(UNIQUE);
    });
  });

  it("refuses a good fetch with no fetched_at or with a failure kind, and a failed one with no failure kind", async () => {
    await rolledBack(async () => {
      const artist = await addItem("artist");
      expect(
        (await attempt(
          `insert into public.artist_tag_fetches (artist_id, source, outcome, last_attempt_at) values ($1, 'musicbrainz', 'ok', now())`,
          [artist],
        )).code,
      ).toBe(CHECK);
      expect(
        (await attempt(
          `insert into public.artist_tag_fetches (artist_id, source, outcome, fetched_at, failure_kind, last_attempt_at)
           values ($1, 'musicbrainz', 'ok', now(), 'http_503', now())`,
          [artist],
        )).code,
      ).toBe(CHECK);
      expect(
        (await attempt(
          `insert into public.artist_tag_fetches (artist_id, source, outcome, last_attempt_at) values ($1, 'musicbrainz', 'failed', now())`,
          [artist],
        )).code,
      ).toBe(CHECK);
    });
  });

  it("refuses a good fetch that holds failures, and a failed one that holds none", async () => {
    await rolledBack(async () => {
      const artist = await addItem("artist");
      expect(
        (await attempt(
          `insert into public.artist_tag_fetches (artist_id, source, outcome, fetched_at, failures, last_attempt_at)
           values ($1, 'musicbrainz', 'ok', now(), 2, now())`,
          [artist],
        )).code,
      ).toBe(CHECK);
      expect(
        (await attempt(
          `insert into public.artist_tag_fetches (artist_id, source, outcome, failure_kind, failures, last_attempt_at)
           values ($1, 'musicbrainz', 'failed', 'timeout', 0, now())`,
          [artist],
        )).code,
      ).toBe(CHECK);
    });
  });

  it("keeps the last good fetch time on a failed refetch", async () => {
    await rolledBack(async () => {
      const artist = await addItem("artist");
      await db.query(
        `insert into public.artist_tag_fetches (artist_id, source, outcome, fetched_at, failure_kind, failures, last_attempt_at)
         values ($1, 'musicbrainz', 'failed', now() - interval '100 days', 'timeout', 1, now())`,
        [artist],
      );
      const row = await db.query("select outcome, fetched_at is not null as had_good_fetch from public.artist_tag_fetches");
      expect(row.rows).toEqual([{ outcome: "failed", had_good_fetch: true }]);
    });
  });

  it("refuses a failure kind that is not one plain word, so no message or address is stored", async () => {
    await rolledBack(async () => {
      const artist = await addItem("artist");
      expect((await attempt(failed, [artist, "https://example.invalid/x"])).code).toBe(CHECK);
      expect((await attempt(failed, [artist, "x".repeat(65)])).code).toBe(CHECK);
      expect((await attempt(failed, [artist, ""])).code).toBe(CHECK);
    });
  });

  it("refuses an unknown source, a negative failure count, and an item that is not an artist", async () => {
    await rolledBack(async () => {
      const artist = await addItem("artist");
      const track = await addItem("track");
      expect(
        (await attempt(
          `insert into public.artist_tag_fetches (artist_id, source, outcome, fetched_at, last_attempt_at) values ($1, 'spotify', 'ok', now(), now())`,
          [artist],
        )).code,
      ).toBe(CHECK);
      expect(
        (await attempt(
          `insert into public.artist_tag_fetches (artist_id, source, outcome, failure_kind, failures, last_attempt_at)
           values ($1, 'musicbrainz', 'failed', 'timeout', -1, now())`,
          [artist],
        )).code,
      ).toBe(CHECK);
      expect((await attempt(ok, [track])).code).toBe(FOREIGN_KEY);
    });
  });

  it("goes with its artist", async () => {
    await rolledBack(async () => {
      const artist = await addItem("artist");
      await db.query(ok, [artist]);
      await db.query("delete from public.items where id = $1", [artist]);
      expect((await db.query("select count(*)::int as n from public.artist_tag_fetches")).rows[0]).toEqual({ n: 0 });
    });
  });
});

describe("the hardening migration on a database that already holds untidy rows", () => {
  const sql = readFileSync(join(process.cwd(), "supabase", "migrations", "20261124010000_tags_hardening.sql"), "utf8");

  /** Puts the tags table back as the first migration left it, so rows the new check refuses can be seeded. */
  async function seedUntidy(names: string[]): Promise<Map<string, number>> {
    await db.query("alter table public.tags drop constraint tags_name_check");
    await db.query(
      `alter table public.tags add constraint tags_name_check check (
         length(name) between 1 and 100 and name = btrim(name) and position('  ' in name) = 0)`,
    );
    const ids = new Map<string, number>();
    for (const name of names) {
      const row = await db.query<{ id: string }>("insert into public.tags (name) values ($1) returning id", [name]);
      ids.set(name, Number(row.rows[0]!.id));
    }
    return ids;
  }

  const names = async (): Promise<string[]> => (await db.query<{ name: string }>("select name from public.tags order by name")).rows.map((row) => row.name);

  it("trims the ends and turns inner white space into one space, so the new check can be added", async () => {
    await rolledBack(async () => {
      await seedUntidy(["rock\t", "\u00a0jazz", "a\u3000b", "c\nd", "fine"]);
      await db.query(sql);
      expect(await names()).toEqual(["a b", "c d", "fine", "jazz", "rock"]);
    });
  });

  it("merges a row into the one that holds the trimmed name, with its artist links, and keeps the survivor's own link", async () => {
    await rolledBack(async () => {
      const ids = await seedUntidy(["jazz", "\u00a0jazz", "x\n", "x\t"]);
      const first = await addItem("artist");
      const second = await addItem("artist");
      const link = "insert into public.artist_tags (artist_id, tag_id, source, vote_count) values ($1, $2, 'musicbrainz', $3)";
      await db.query(link, [first, ids.get("jazz"), 5]);
      await db.query(link, [first, ids.get("\u00a0jazz"), 9]);
      await db.query(link, [second, ids.get("\u00a0jazz"), 2]);
      await db.query(link, [second, ids.get("x\t"), 4]);

      await db.query(sql);

      expect(await names()).toEqual(["jazz", "x"]);
      const rows = await db.query(
        "select a.artist_id, t.name, a.vote_count from public.artist_tags a join public.tags t on t.id = a.tag_id order by a.artist_id, t.name",
      );
      expect(rows.rows).toEqual([
        { artist_id: String(first), name: "jazz", vote_count: 5 },
        { artist_id: String(second), name: "jazz", vote_count: 2 },
        { artist_id: String(second), name: "x", vote_count: 4 },
      ].map((row) => ({ ...row, artist_id: row.artist_id })));
    });
  });

  it("deletes a tag that is nothing but white space, with its links", async () => {
    await rolledBack(async () => {
      const ids = await seedUntidy(["\t", "ok"]);
      const artist = await addItem("artist");
      await db.query("insert into public.artist_tags (artist_id, tag_id, source, vote_count) values ($1, $2, 'musicbrainz', 1)", [artist, ids.get("\t")]);
      await db.query(sql);
      expect(await names()).toEqual(["ok"]);
      expect((await db.query("select count(*)::int as n from public.artist_tags")).rows[0]).toEqual({ n: 0 });
    });
  });

  it("leaves the database holding the new check, which then refuses an untidy name", async () => {
    await rolledBack(async () => {
      await seedUntidy(["rock\t"]);
      await db.query(sql);
      expect((await attempt("insert into public.tags (name) values ('a\tb')")).code).toBe(CHECK);
    });
  });

  it("corrects fetch records that break the new rule", async () => {
    await rolledBack(async () => {
      const artist = await addItem("artist");
      const other = await addItem("artist");
      // The check as the first migration left it.
      await db.query("alter table public.artist_tag_fetches drop constraint artist_tag_fetches_check");
      await db.query(
        `alter table public.artist_tag_fetches add constraint artist_tag_fetches_check check (
           (outcome = 'ok' and fetched_at is not null and failure_kind is null)
           or (outcome = 'failed' and failure_kind is not null))`,
      );
      await db.query(
        `insert into public.artist_tag_fetches (artist_id, source, outcome, fetched_at, failures, last_attempt_at)
         values ($1, 'musicbrainz', 'ok', now(), 3, now())`,
        [artist],
      );
      await db.query(
        `insert into public.artist_tag_fetches (artist_id, source, outcome, failure_kind, failures, last_attempt_at)
         values ($1, 'musicbrainz', 'failed', 'timeout', 0, now())`,
        [other],
      );
      await db.query(sql);
      const rows = await db.query("select artist_id, outcome, failures from public.artist_tag_fetches order by artist_id");
      expect(rows.rows).toEqual([
        { artist_id: String(artist), outcome: "ok", failures: 0 },
        { artist_id: String(other), outcome: "failed", failures: 1 },
      ]);
    });
  });
});
