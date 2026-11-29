import type { Family } from "./map-families";
import type { MapEdge, MapNode, MapNodeKind } from "./map-types";

export type ListArtist = { key: string; name: string; minutes: number };
export type ListGenre = { key: string; name: string; minutes: number; artists: ListArtist[] };
export type ListFamily = {
  key: string;
  id: string;
  name: string;
  /** From the family file. Null for a family the file does not name. */
  color: string | null;
  minutes: number;
  genres: ListGenre[];
  /** Artists with no genre link. They stay on the family so nothing drops out of the list. */
  looseArtists: ListArtist[];
};

export type TrailItem = { key: string; name: string; kind: MapNodeKind };

/** What the detail panel shows for one dot. */
export type ListEntry = {
  key: string;
  kind: MapNodeKind;
  name: string;
  minutes: number;
  color: string | null;
  /** The family, then the genre, that this dot sits under. Empty for a family. */
  trail: TrailItem[];
  /** For a family or a genre: every artist under it, most played first. Empty for an artist. */
  artists: ListArtist[];
  /** Keys of the dots that belong with this one, for highlighting: itself and everything below it. */
  members: string[];
};

export type ListModel = {
  families: ListFamily[];
  /** The number of dots in the month. */
  total: number;
  entries: Map<string, ListEntry>;
};

const byMinutes = <T extends { minutes: number; name: string; key: string }>(p: T, q: T) =>
  q.minutes - p.minutes || p.name.localeCompare(q.name, "en") || (p.key < q.key ? -1 : p.key > q.key ? 1 : 0);

/**
 * The month as a tree: family, genre, artist, each with minutes. This is the text of the 2D list, and the panel
 * and the highlight read it too, so the list, the panel and the scene never disagree.
 * An artist sits under the genre it is linked to by the heaviest edge, and a tie goes to the lower genre key.
 */
export function buildListModel(map: { nodes: readonly MapNode[]; edges: readonly MapEdge[] }, families: readonly Family[]): ListModel {
  const config = new Map(families.map((family) => [family.id, family]));
  const nodeByKey = new Map(map.nodes.map((node) => [node.key, node]));

  type Draft = { family: ListFamily; genres: Map<string, ListGenre> };
  const drafts = new Map<string, Draft>();
  const draftFor = (id: string, node?: MapNode): Draft => {
    let draft = drafts.get(id);
    if (!draft) {
      const known = config.get(id);
      draft = {
        genres: new Map(),
        family: {
          key: node?.key ?? `family:${id}`,
          id,
          name: node?.name ?? known?.name ?? id,
          color: known?.color ?? null,
          minutes: node?.minutes ?? 0,
          genres: [],
          looseArtists: [],
        },
      };
      drafts.set(id, draft);
    }
    return draft;
  };

  const hasFamilyDot = new Set<string>();
  for (const node of map.nodes) {
    if (node.kind === "family") {
      draftFor(node.family, node);
      hasFamilyDot.add(node.family);
    }
  }
  for (const node of map.nodes) {
    if (node.kind === "genre") {
      draftFor(node.family).genres.set(node.key, { key: node.key, name: node.name, minutes: node.minutes, artists: [] });
    }
  }

  // The genre each artist belongs to: the heaviest edge to a genre dot, a tie to the lower key.
  const genreOf = new Map<string, { genre: string; weight: number }>();
  for (const edge of map.edges) {
    const a = nodeByKey.get(edge.a);
    const b = nodeByKey.get(edge.b);
    if (!a || !b) continue;
    const pair = a.kind === "artist" && b.kind === "genre" ? [a, b] : b.kind === "artist" && a.kind === "genre" ? [b, a] : null;
    if (!pair) continue;
    const [artist, genre] = pair as [MapNode, MapNode];
    const best = genreOf.get(artist.key);
    if (!best || edge.weight > best.weight || (edge.weight === best.weight && genre.key < best.genre)) {
      genreOf.set(artist.key, { genre: genre.key, weight: edge.weight });
    }
  }

  const genreByKey = new Map<string, ListGenre>();
  for (const draft of drafts.values()) for (const genre of draft.genres.values()) genreByKey.set(genre.key, genre);

  const artistParent = new Map<string, { family: ListFamily; genre: ListGenre | null }>();
  for (const node of map.nodes) {
    if (node.kind !== "artist") continue;
    const row: ListArtist = { key: node.key, name: node.name, minutes: node.minutes };
    const linked = genreOf.get(node.key);
    const genre = linked ? genreByKey.get(linked.genre) : undefined;
    if (genre) {
      genre.artists.push(row);
      const owner = nodeByKey.get(genre.key)!;
      artistParent.set(node.key, { family: draftFor(owner.family).family, genre });
    } else {
      const family = draftFor(node.family).family;
      family.looseArtists.push(row);
      artistParent.set(node.key, { family, genre: null });
    }
  }

  const result: ListFamily[] = [];
  for (const [id, draft] of drafts) {
    const family = draft.family;
    family.genres = [...draft.genres.values()].sort(byMinutes);
    for (const genre of family.genres) genre.artists.sort(byMinutes);
    family.looseArtists.sort(byMinutes);
    if (!hasFamilyDot.has(id)) {
      family.minutes = family.genres.reduce((sum, g) => sum + g.minutes, 0) + family.looseArtists.reduce((sum, a) => sum + a.minutes, 0);
    }
    result.push(family);
  }
  result.sort(byMinutes);

  const entries = new Map<string, ListEntry>();
  for (const family of result) {
    const allArtists = [...family.genres.flatMap((g) => g.artists), ...family.looseArtists].sort(byMinutes);
    const familyTrail: TrailItem[] = [];
    entries.set(family.key, {
      key: family.key,
      kind: "family",
      name: family.name,
      minutes: family.minutes,
      color: family.color,
      trail: familyTrail,
      artists: allArtists,
      members: [family.key, ...family.genres.map((g) => g.key), ...allArtists.map((a) => a.key)],
    });
    const familyItem: TrailItem = { key: family.key, name: family.name, kind: "family" };
    for (const genre of family.genres) {
      entries.set(genre.key, {
        key: genre.key,
        kind: "genre",
        name: genre.name,
        minutes: genre.minutes,
        color: family.color,
        trail: [familyItem],
        artists: genre.artists,
        members: [genre.key, ...genre.artists.map((a) => a.key)],
      });
    }
  }
  for (const [key, parent] of artistParent) {
    const node = nodeByKey.get(key)!;
    const genreItem: TrailItem[] = parent.genre ? [{ key: parent.genre.key, name: parent.genre.name, kind: "genre" }] : [];
    entries.set(key, {
      key,
      kind: "artist",
      name: node.name,
      minutes: node.minutes,
      color: parent.family.color,
      trail: [{ key: parent.family.key, name: parent.family.name, kind: "family" }, ...genreItem],
      artists: [],
      members: [key],
    });
  }

  return { families: result, total: map.nodes.length, entries };
}

/** The panel's view of one dot, or null when the key is not in the month. */
export function describeEntry(model: ListModel, key: string | null): ListEntry | null {
  if (!key) return null;
  return model.entries.get(key) ?? null;
}

/** The dot itself and everything under it. Empty for no choice or a key that is not in the month. */
export function memberKeys(model: ListModel, key: string | null): Set<string> {
  return new Set(describeEntry(model, key)?.members ?? []);
}

const NUMBER = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });

/** Whole minutes with a thousands separator: `1,234 min`. A value that is not a number, or is negative, reads `0 min`. */
export function formatMinutes(minutes: number): string {
  const whole = Number.isFinite(minutes) && minutes > 0 ? Math.round(minutes) : 0;
  return `${NUMBER.format(whole)} min`;
}
