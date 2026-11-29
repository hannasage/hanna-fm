import { describe, expect, it, vi } from "vitest";

// `server-only` throws outside a server build. Tests run in Node, so stub it.
vi.mock("server-only", () => ({}));

import { getArtistTopTracks, getMapMonth, loadFamilies, UnknownMonthError } from "../src/lib/map-data";
import { isMonthKey } from "../src/lib/map-months";
import { DESKTOP_MAX_NODES, PHONE_MAX_NODES } from "../src/lib/map-scene";

describe("getMapMonth, the fixture", () => {
  it("returns the contract: month, months, nodes and edges", async () => {
    const data = await getMapMonth();
    expect(Object.keys(data).sort()).toEqual(["edges", "month", "months", "nodes"]);
    expect(isMonthKey(data.month)).toBe(true);
    expect(Array.isArray(data.months)).toBe(true);
    expect(data.months.every((m) => typeof m === "string")).toBe(true);
    for (const node of data.nodes) {
      expect(Object.keys(node).sort()).toEqual(["family", "key", "kind", "minutes", "name", "x", "y", "z"]);
      expect(typeof node.key).toBe("string");
      expect(["family", "genre", "artist"]).toContain(node.kind);
      expect(typeof node.name).toBe("string");
      expect(typeof node.family).toBe("string");
      for (const value of [node.minutes, node.x, node.y, node.z]) expect(typeof value).toBe("number");
    }
    for (const edge of data.edges) {
      expect(Object.keys(edge).sort()).toEqual(["a", "b", "weight"]);
      expect(typeof edge.a).toBe("string");
      expect(typeof edge.b).toBe("string");
      expect(typeof edge.weight).toBe("number");
    }
  });

  it("opens on the latest month when no month is asked for", async () => {
    const data = await getMapMonth();
    expect(data.month).toBe(data.months[data.months.length - 1]);
  });

  it("lists two years of months, oldest first, with no repeats", async () => {
    const { months } = await getMapMonth();
    expect(months).toHaveLength(24);
    expect(months.every(isMonthKey)).toBe(true);
    expect([...months].sort()).toEqual(months);
    expect(new Set(months).size).toBe(months.length);
  });

  it("returns the month that was asked for, and the same month list for every month", async () => {
    const { months } = await getMapMonth();
    const first = await getMapMonth(months[0]);
    const middle = await getMapMonth(months[10]);
    expect(first.month).toBe(months[0]);
    expect(middle.month).toBe(months[10]);
    expect(first.months).toEqual(months);
    expect(middle.months).toEqual(months);
  });

  it("rejects a month it does not have", async () => {
    await expect(getMapMonth("1999-01")).rejects.toBeInstanceOf(UnknownMonthError);
    await expect(getMapMonth("not a month")).rejects.toBeInstanceOf(UnknownMonthError);
    await expect(getMapMonth("")).rejects.toBeInstanceOf(UnknownMonthError);
  });

  it("is the same on every call", async () => {
    const { months } = await getMapMonth();
    expect(await getMapMonth(months[5])).toEqual(await getMapMonth(months[5]));
  });

  it("has all three kinds, with unique keys and sane values", async () => {
    const { nodes } = await getMapMonth();
    expect(new Set(nodes.map((n) => n.kind))).toEqual(new Set(["family", "genre", "artist"]));
    expect(new Set(nodes.map((n) => n.key)).size).toBe(nodes.length);
    for (const node of nodes) {
      expect(node.name.trim().length).toBeGreaterThan(0);
      expect(Number.isInteger(node.minutes)).toBe(true);
      expect(node.minutes).toBeGreaterThan(0);
      for (const axis of [node.x, node.y, node.z]) expect(Number.isFinite(axis)).toBe(true);
    }
  });

  it("names every family in the family file, and no node names another family", async () => {
    const data = await getMapMonth();
    const ids = new Set((await loadFamilies()).map((f) => f.id));
    expect(new Set(data.nodes.filter((n) => n.kind === "family").map((n) => n.family))).toEqual(ids);
    for (const node of data.nodes) expect(ids.has(node.family), node.key).toBe(true);
  });

  it("takes its genres from the tags of each family in the file, and its artists from them", async () => {
    const data = await getMapMonth();
    const families = await loadFamilies();
    const tagsOf = new Map(families.map((f) => [f.id, new Set(f.tags.map((t) => t.toLowerCase()))]));
    const genres = data.nodes.filter((n) => n.kind === "genre");
    expect(genres.length).toBeGreaterThan(families.length);
    for (const genre of genres) expect(tagsOf.get(genre.family)!.has(genre.name.toLowerCase()), genre.name).toBe(true);
  });

  it("keeps the families of different slugs apart in space", async () => {
    const { nodes } = await getMapMonth();
    const hubs = nodes.filter((n) => n.kind === "family");
    for (let i = 0; i < hubs.length; i += 1) {
      for (let j = i + 1; j < hubs.length; j += 1) {
        expect(Math.hypot(hubs[i]!.x - hubs[j]!.x, hubs[i]!.y - hubs[j]!.y, hubs[i]!.z - hubs[j]!.z)).toBeGreaterThan(4);
      }
    }
  });

  it("has more dots than a phone may draw, and fewer than a desktop may", async () => {
    const { nodes } = await getMapMonth();
    expect(nodes.length).toBeGreaterThan(PHONE_MAX_NODES);
    expect(nodes.length).toBeLessThanOrEqual(DESKTOP_MAX_NODES);
  });

  it("points every edge at two dots that are there, with a weight above 0 and at most 1", async () => {
    const { nodes, edges } = await getMapMonth();
    const keys = new Set(nodes.map((n) => n.key));
    expect(edges.length).toBeGreaterThan(0);
    for (const edge of edges) {
      expect(keys.has(edge.a), edge.a).toBe(true);
      expect(keys.has(edge.b), edge.b).toBe(true);
      expect(edge.a).not.toBe(edge.b);
      expect(edge.weight).toBeGreaterThan(0);
      expect(edge.weight).toBeLessThanOrEqual(1);
    }
  });

  it("links every artist to a genre", async () => {
    const { nodes, edges } = await getMapMonth();
    const kind = new Map(nodes.map((n) => [n.key, n.kind]));
    for (const artist of nodes.filter((n) => n.kind === "artist")) {
      const linked = edges.some(
        (e) => (e.a === artist.key && kind.get(e.b) === "genre") || (e.b === artist.key && kind.get(e.a) === "genre"),
      );
      expect(linked, artist.key).toBe(true);
    }
  });

  it("adds up: a genre holds the minutes of its artists, and a family the minutes of its genres", async () => {
    const { nodes, edges } = await getMapMonth();
    const byKey = new Map(nodes.map((n) => [n.key, n]));
    const sum = new Map<string, number>();
    for (const edge of edges) {
      const a = byKey.get(edge.a)!;
      const b = byKey.get(edge.b)!;
      if (a.kind === "artist" && b.kind === "genre") sum.set(b.key, (sum.get(b.key) ?? 0) + a.minutes);
    }
    for (const genre of nodes.filter((n) => n.kind === "genre")) expect(sum.get(genre.key), genre.key).toBe(genre.minutes);

    const familyMinutes = new Map<string, number>();
    for (const genre of nodes.filter((n) => n.kind === "genre")) {
      familyMinutes.set(genre.family, (familyMinutes.get(genre.family) ?? 0) + genre.minutes);
    }
    for (const family of nodes.filter((n) => n.kind === "family")) {
      expect(familyMinutes.get(family.family), family.key).toBe(family.minutes);
    }
  });

  it("keeps a dot where it is from month to month, and changes the minutes", async () => {
    const { months } = await getMapMonth();
    const early = await getMapMonth(months[2]);
    const late = await getMapMonth(months[20]);
    const lateByKey = new Map(late.nodes.map((n) => [n.key, n]));
    const shared = early.nodes.filter((n) => lateByKey.has(n.key));
    expect(shared.length).toBeGreaterThan(50);
    for (const node of shared) {
      const other = lateByKey.get(node.key)!;
      expect([other.x, other.y, other.z]).toEqual([node.x, node.y, node.z]);
    }
    expect(shared.some((n) => lateByKey.get(n.key)!.minutes !== n.minutes)).toBe(true);
  });

  it("does not play every artist in every month", async () => {
    const { months } = await getMapMonth();
    const counts = new Set<number>();
    for (const month of months.slice(0, 6)) counts.add((await getMapMonth(month)).nodes.length);
    expect(counts.size).toBeGreaterThan(1);
  });
});

describe("getArtistTopTracks, the fixture", () => {
  it("returns a few tracks for an artist, most played first", async () => {
    const { nodes } = await getMapMonth();
    const artist = nodes.find((n) => n.kind === "artist")!;
    const tracks = await getArtistTopTracks(artist.key);
    expect(tracks.length).toBeGreaterThanOrEqual(3);
    expect(tracks.length).toBeLessThanOrEqual(10);
    for (const track of tracks) {
      expect(track.name.trim().length).toBeGreaterThan(0);
      expect(track.minutes).toBeGreaterThan(0);
    }
    const minutes = tracks.map((t) => t.minutes);
    expect([...minutes].sort((a, b) => b - a)).toEqual(minutes);
  });

  it("gives the same tracks every time", async () => {
    const { nodes } = await getMapMonth();
    const artist = nodes.find((n) => n.kind === "artist")!;
    expect(await getArtistTopTracks(artist.key)).toEqual(await getArtistTopTracks(artist.key));
  });

  it("gives different artists different tracks", async () => {
    const { nodes } = await getMapMonth();
    const [one, two] = nodes.filter((n) => n.kind === "artist");
    expect(await getArtistTopTracks(one!.key)).not.toEqual(await getArtistTopTracks(two!.key));
  });

  it("returns nothing for a family, a genre, an unknown key or text that is not a key", async () => {
    const { nodes } = await getMapMonth();
    const family = nodes.find((n) => n.kind === "family")!;
    const genre = nodes.find((n) => n.kind === "genre")!;
    expect(await getArtistTopTracks(family.key)).toEqual([]);
    expect(await getArtistTopTracks(genre.key)).toEqual([]);
    expect(await getArtistTopTracks("artist:nobody-by-that-name")).toEqual([]);
    expect(await getArtistTopTracks("")).toEqual([]);
    expect(await getArtistTopTracks("x".repeat(10_000))).toEqual([]);
  });
});

describe("loadFamilies", () => {
  it("returns the families with a color each", async () => {
    const families = await loadFamilies();
    expect(families.length).toBeGreaterThanOrEqual(6);
    for (const family of families) expect(family.color).toMatch(/^#[0-9a-f]{6}$/i);
  });
});
