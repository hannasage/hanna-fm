import { describe, expect, it } from "vitest";
import { buildListModel, describeEntry, formatMinutes, memberKeys } from "../src/lib/map-list";
import type { Family } from "../src/lib/map-families";
import type { MapEdge, MapNode } from "../src/lib/map-types";

const families: Family[] = [
  { id: "rock", name: "Rock", color: "#777722" },
  { id: "jazz", name: "Jazz", color: "#2e7aa0" },
];

function n(key: string, kind: MapNode["kind"], family: string, minutes: number, name = key): MapNode {
  return { key, kind, name, family, minutes, x: 0, y: 0, z: 0 };
}

const nodes: MapNode[] = [
  n("family:rock", "family", "rock", 700, "Rock"),
  n("family:jazz", "family", "jazz", 1200, "Jazz"),
  n("genre:garage", "genre", "rock", 400, "Garage"),
  n("genre:punk", "genre", "rock", 300, "Punk"),
  n("genre:bebop", "genre", "jazz", 1200, "Bebop"),
  n("artist:a", "artist", "rock", 150, "Amber Owls"),
  n("artist:b", "artist", "rock", 250, "Brisk Tides"),
  n("artist:c", "artist", "rock", 300, "Cinder Hall"),
  n("artist:d", "artist", "jazz", 1200, "Dovetail Four"),
];
const edges: MapEdge[] = [
  { a: "artist:a", b: "genre:garage", weight: 0.4 },
  { a: "artist:b", b: "genre:garage", weight: 0.6 },
  { a: "artist:c", b: "genre:punk", weight: 1 },
  { a: "artist:d", b: "genre:bebop", weight: 1 },
  { a: "genre:garage", b: "genre:punk", weight: 0.2 },
  { a: "genre:garage", b: "family:rock", weight: 1 },
];

describe("buildListModel", () => {
  const model = buildListModel({ nodes, edges }, families);

  it("lists the families by minutes, most first", () => {
    expect(model.families.map((f) => f.name)).toEqual(["Jazz", "Rock"]);
  });

  it("carries the color of the family from the family file", () => {
    expect(model.families.find((f) => f.id === "rock")?.color).toBe("#777722");
  });

  it("lists the genres of a family by minutes, most first", () => {
    const rock = model.families.find((f) => f.id === "rock")!;
    expect(rock.genres.map((g) => g.name)).toEqual(["Garage", "Punk"]);
  });

  it("puts each artist under its genre, most played first", () => {
    const rock = model.families.find((f) => f.id === "rock")!;
    expect(rock.genres[0]!.artists.map((a) => a.name)).toEqual(["Brisk Tides", "Amber Owls"]);
    expect(rock.genres[1]!.artists.map((a) => a.name)).toEqual(["Cinder Hall"]);
  });

  it("carries minutes on every row", () => {
    const rock = model.families.find((f) => f.id === "rock")!;
    expect(rock.minutes).toBe(700);
    expect(rock.genres[0]!.minutes).toBe(400);
    expect(rock.genres[0]!.artists[0]!.minutes).toBe(250);
  });

  it("counts every row once", () => {
    expect(model.total).toBe(nodes.length);
  });

  it("puts an artist with two genre edges under the heavier one", () => {
    const two = buildListModel(
      { nodes, edges: [...edges, { a: "artist:a", b: "genre:punk", weight: 0.9 }] },
      families,
    );
    const rock = two.families.find((f) => f.id === "rock")!;
    expect(rock.genres.find((g) => g.name === "Punk")!.artists.map((a) => a.name)).toContain("Amber Owls");
    expect(rock.genres.find((g) => g.name === "Garage")!.artists.map((a) => a.name)).not.toContain("Amber Owls");
  });

  it("breaks a tie between two genre edges by genre key", () => {
    const tie = buildListModel(
      { nodes, edges: [{ a: "artist:a", b: "genre:punk", weight: 0.5 }, { a: "artist:a", b: "genre:garage", weight: 0.5 }] },
      families,
    );
    const rock = tie.families.find((f) => f.id === "rock")!;
    expect(rock.genres.find((g) => g.name === "Garage")!.artists.map((a) => a.name)).toContain("Amber Owls");
  });

  it("keeps an artist with no genre edge on its family, so nothing is lost", () => {
    const loose = buildListModel({ nodes, edges: edges.filter((e) => e.a !== "artist:c") }, families);
    const rock = loose.families.find((f) => f.id === "rock")!;
    expect(rock.looseArtists.map((a) => a.name)).toEqual(["Cinder Hall"]);
    expect(rock.genres.flatMap((g) => g.artists).map((a) => a.name)).not.toContain("Cinder Hall");
  });

  it("ignores edges that point at a dot that is not there", () => {
    const stray = buildListModel({ nodes, edges: [...edges, { a: "artist:a", b: "genre:gone", weight: 9 }] }, families);
    expect(stray.total).toBe(nodes.length);
  });

  it("gives a family that is not in the family file a name from its dot and a null color", () => {
    const odd = buildListModel({ nodes: [n("family:x", "family", "x", 5, "Odd one")], edges: [] }, families);
    expect(odd.families[0]).toMatchObject({ id: "x", name: "Odd one", color: null });
  });

  it("makes a family for genres whose family dot is missing", () => {
    const orphan = buildListModel({ nodes: [n("genre:q", "genre", "folk", 40, "Quiet folk")], edges: [] }, families);
    expect(orphan.families).toHaveLength(1);
    expect(orphan.families[0]).toMatchObject({ id: "folk", key: "family:folk", minutes: 40 });
    expect(orphan.families[0]!.genres[0]!.name).toBe("Quiet folk");
  });

  it("is empty for an empty month", () => {
    expect(buildListModel({ nodes: [], edges: [] }, families)).toMatchObject({ families: [], total: 0 });
  });

  it("does not change its input", () => {
    const before = JSON.stringify({ nodes, edges });
    buildListModel({ nodes, edges }, families);
    expect(JSON.stringify({ nodes, edges })).toBe(before);
  });
});

describe("describeEntry", () => {
  const model = buildListModel({ nodes, edges }, families);

  it("describes a family with all of its artists, most played first", () => {
    const entry = describeEntry(model, "family:rock")!;
    expect(entry).toMatchObject({ kind: "family", name: "Rock", minutes: 700, trail: [] });
    expect(entry.artists.map((a) => a.name)).toEqual(["Cinder Hall", "Brisk Tides", "Amber Owls"]);
  });

  it("describes a genre with its artists and its family", () => {
    const entry = describeEntry(model, "genre:garage")!;
    expect(entry.kind).toBe("genre");
    expect(entry.trail.map((t) => t.name)).toEqual(["Rock"]);
    expect(entry.artists.map((a) => a.name)).toEqual(["Brisk Tides", "Amber Owls"]);
  });

  it("describes an artist with its genre and family, and no artists", () => {
    const entry = describeEntry(model, "artist:b")!;
    expect(entry.kind).toBe("artist");
    expect(entry.trail.map((t) => t.name)).toEqual(["Rock", "Garage"]);
    expect(entry.artists).toEqual([]);
    expect(entry.minutes).toBe(250);
  });

  it("describes a loose artist with its family only", () => {
    const loose = buildListModel({ nodes, edges: edges.filter((e) => e.a !== "artist:c") }, families);
    expect(describeEntry(loose, "artist:c")!.trail.map((t) => t.name)).toEqual(["Rock"]);
  });

  it("gives every entry the color of its family", () => {
    expect(describeEntry(model, "artist:d")!.color).toBe("#2e7aa0");
    expect(describeEntry(model, "genre:punk")!.color).toBe("#777722");
  });

  it("returns null for a key that is not in the month, null or empty", () => {
    expect(describeEntry(model, "artist:nobody")).toBeNull();
    expect(describeEntry(model, "")).toBeNull();
    expect(describeEntry(model, null)).toBeNull();
  });
});

describe("memberKeys", () => {
  const model = buildListModel({ nodes, edges }, families);

  it("holds a family, its genres and its artists", () => {
    expect([...memberKeys(model, "family:rock")].sort()).toEqual(
      ["artist:a", "artist:b", "artist:c", "family:rock", "genre:garage", "genre:punk"].sort(),
    );
  });

  it("holds a genre and its artists", () => {
    expect([...memberKeys(model, "genre:garage")].sort()).toEqual(["artist:a", "artist:b", "genre:garage"]);
  });

  it("holds an artist alone", () => {
    expect([...memberKeys(model, "artist:d")]).toEqual(["artist:d"]);
  });

  it("is empty for no choice or an unknown key", () => {
    expect(memberKeys(model, null).size).toBe(0);
    expect(memberKeys(model, "nope").size).toBe(0);
  });
});

describe("formatMinutes", () => {
  it("writes whole minutes with a thousands separator", () => {
    expect(formatMinutes(0)).toBe("0 min");
    expect(formatMinutes(59)).toBe("59 min");
    expect(formatMinutes(1234)).toBe("1,234 min");
    expect(formatMinutes(1234567)).toBe("1,234,567 min");
  });

  it("rounds a fraction and treats a value that is not a number as zero", () => {
    expect(formatMinutes(12.6)).toBe("13 min");
    expect(formatMinutes(Number.NaN)).toBe("0 min");
    expect(formatMinutes(-4)).toBe("0 min");
  });
});
