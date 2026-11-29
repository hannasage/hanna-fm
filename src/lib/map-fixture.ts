import type { Family } from "./map-families";
import type { MapEdge, MapMonth, MapNode, TopTrack } from "./map-types";

/**
 * Invented listening data for the map. Nothing here comes from a person's library.
 * The numbers come from a fixed seed, so every call gives the same answer, and a dot keeps its place from month to month.
 */

const FIRST_YEAR = 2024;
const FIRST_MONTH = 12;
const MONTH_COUNT = 24;

/** Synthetic genre names by family id. A family the table does not know gets numbered styles. */
const GENRES: Record<string, readonly string[]> = {
  rock: ["Garage rock", "Post-punk", "Shoegaze", "Indie rock", "Psychedelic rock", "Punk"],
  electronic: ["Ambient", "House", "Techno", "Synthwave", "Drum and bass", "IDM"],
  "hip-hop": ["Boom bap", "Trap", "Lo-fi hip hop", "Cloud rap", "Jazz rap", "Conscious hip hop"],
  jazz: ["Bebop", "Cool jazz", "Modal jazz", "Fusion", "Spiritual jazz", "Big band"],
  classical: ["Baroque", "Romantic", "Minimalism", "Chamber music", "Opera", "Contemporary classical"],
  folk: ["Indie folk", "Bluegrass", "Singer-songwriter", "Freak folk", "Americana", "Celtic"],
  pop: ["Synth-pop", "Dream pop", "Art pop", "Bedroom pop", "Power pop", "City pop"],
  metal: ["Doom", "Black metal", "Post-metal", "Thrash", "Progressive metal", "Sludge"],
};
const GENRES_PER_FAMILY = 6;

const ADJECTIVES = [
  "Amber", "Brisk", "Cinder", "Dovetail", "Ember", "Fallow", "Gilt", "Hollow",
  "Indigo", "Juniper", "Kestrel", "Lantern", "Marrow", "Nettle", "Opal", "Pewter",
  "Quill", "Russet", "Sable", "Tallow", "Umber", "Velvet", "Willow", "Yarrow",
  "Zephyr", "Copper", "Distant", "Gentle", "Hidden", "Little", "Midnight", "Northern",
];
const NOUNS = [
  "Owls", "Tides", "Hall", "Four", "Orchard", "Signals", "Harbor", "Echoes",
  "Ferns", "Lanterns", "Moths", "Parade", "Quartet", "Rivers", "Static", "Trains",
  "Union", "Valley", "Wires", "Yard", "Anthem", "Bells", "Clocks", "Drifters",
  "Engines", "Fields", "Gardens", "Hours", "Islands", "Kites", "Letters", "Mirrors",
];
const TRACK_WORDS_A = ["Slow", "Paper", "Glass", "Winter", "Open", "Salt", "Quiet", "Borrowed", "Late", "Green", "Narrow", "Soft"];
const TRACK_WORDS_B = ["Light", "House", "Weather", "Letters", "Water", "Season", "Highway", "Morning", "Garden", "Signal", "Window", "Rain"];

/** FNV-1a: text to a 32-bit number. */
function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** A small seeded random source: the same seed gives the same run of numbers. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const round = (value: number, places: number) => Math.round(value * 10 ** places) / 10 ** places;

/** Points spread evenly on a sphere: the i-th of n. */
function spherePoint(i: number, n: number): [number, number, number] {
  const y = n === 1 ? 0 : 1 - (2 * i) / (n - 1);
  const radius = Math.sqrt(Math.max(0, 1 - y * y));
  const angle = i * Math.PI * (3 - Math.sqrt(5));
  return [Math.cos(angle) * radius, y, Math.sin(angle) * radius];
}

export class UnknownMonthError extends Error {
  constructor(month: string) {
    super(`The map has no month "${month.slice(0, 40)}".`);
    this.name = "UnknownMonthError";
  }
}

type World = {
  months: string[];
  families: { family: Family; node: Pick<MapNode, "x" | "y" | "z"> }[];
  genres: { key: string; name: string; familyId: string; x: number; y: number; z: number; phase: number }[];
  artists: {
    key: string;
    name: string;
    familyId: string;
    genreKey: string;
    x: number;
    y: number;
    z: number;
    popularity: number;
    activity: number;
  }[];
  links: { a: string; b: string; weight: number }[];
};

let cached: { families: readonly Family[]; world: World } | null = null;

function buildMonths(): string[] {
  const months: string[] = [];
  for (let i = 0; i < MONTH_COUNT; i += 1) {
    const index = FIRST_MONTH - 1 + i;
    const year = FIRST_YEAR + Math.floor(index / 12);
    months.push(`${year}-${String((index % 12) + 1).padStart(2, "0")}`);
  }
  return months;
}

function artistName(index: number): string {
  const adjective = ADJECTIVES[index % ADJECTIVES.length]!;
  const block = Math.floor(index / ADJECTIVES.length);
  const noun = NOUNS[(block + (index % ADJECTIVES.length) * 5) % NOUNS.length]!;
  const lap = Math.floor(block / NOUNS.length);
  return lap === 0 ? `${adjective} ${noun}` : `${adjective} ${noun} ${lap + 1}`;
}

function buildWorld(families: readonly Family[]): World {
  const placed = families.map((family, i) => {
    const [ux, uy, uz] = spherePoint(i, families.length);
    return { family, node: { x: round(ux * 6.5, 3), y: round(uy * 6.5, 3), z: round(uz * 6.5, 3) } };
  });

  const genres: World["genres"] = [];
  const artists: World["artists"] = [];
  let artistIndex = 0;

  placed.forEach(({ family, node }) => {
    const names = GENRES[family.id] ?? Array.from({ length: GENRES_PER_FAMILY }, (_, k) => `${family.name} style ${k + 1}`);
    names.forEach((name, g) => {
      const [gx, gy, gz] = spherePoint(g, names.length);
      const genre = {
        key: `genre:${family.id}/${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
        name,
        familyId: family.id,
        x: round(node.x + gx * 2.4, 3),
        y: round(node.y + gy * 2.4, 3),
        z: round(node.z + gz * 2.4, 3),
        phase: (hash(`${family.id}/${name}`) % 628) / 100,
      };
      genres.push(genre);

      const random = mulberry32(hash(genre.key));
      const count = 10 + Math.floor(random() * 9);
      for (let k = 0; k < count; k += 1) {
        const label = artistName(artistIndex);
        const direction = spherePoint(Math.floor(random() * 997), 997);
        const distance = 0.7 + random() * 1.0;
        artists.push({
          key: `artist:${label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
          name: label,
          familyId: family.id,
          genreKey: genre.key,
          x: round(genre.x + direction[0] * distance, 3),
          y: round(genre.y + direction[1] * distance, 3),
          z: round(genre.z + direction[2] * distance, 3),
          // A few artists are played a lot and most are played a little.
          popularity: 20 / (random() + 0.01) ** 0.9,
          activity: 0.55 + random() * 0.43,
        });
        artistIndex += 1;
      }
    });
  });

  // A handful of links between genres of different families, in a fixed order.
  const links: World["links"] = [];
  const random = mulberry32(hash("genre-links"));
  for (let attempt = 0; attempt < 40 && links.length < 16; attempt += 1) {
    const one = genres[Math.floor(random() * genres.length)]!;
    const two = genres[Math.floor(random() * genres.length)]!;
    const weight = round(0.1 + random() * 0.5, 2);
    if (one.familyId === two.familyId || links.some((l) => (l.a === one.key && l.b === two.key) || (l.a === two.key && l.b === one.key))) continue;
    links.push({ a: one.key, b: two.key, weight });
  }

  return { months: buildMonths(), families: placed, genres, artists, links };
}

function worldFor(families: readonly Family[]): World {
  if (!cached || cached.families !== families) cached = { families, world: buildWorld(families) };
  return cached.world;
}

/** One month of the invented map. `month` must be one of `months`. */
export function fixtureMonth(families: readonly Family[], month?: string): MapMonth {
  const world = worldFor(families);
  const latest = world.months[world.months.length - 1]!;
  const chosen = month ?? latest;
  const position = world.months.indexOf(chosen);
  if (position === -1) throw new UnknownMonthError(chosen);

  const artistNodes: MapNode[] = [];
  const genreOfArtist = new Map<string, string>();
  const genreMinutes = new Map<string, number>();
  const familyMinutes = new Map<string, number>();
  const genreByKey = new Map(world.genres.map((g) => [g.key, g]));

  for (const artist of world.artists) {
    const random = mulberry32(hash(`${chosen}/${artist.key}`));
    if (random() > artist.activity) continue;
    const genre = genreByKey.get(artist.genreKey)!;
    const trend = 1 + 0.45 * Math.sin(position / 3 + genre.phase);
    const minutes = Math.max(1, Math.round(artist.popularity * trend * (0.6 + random() * 0.8)));
    genreOfArtist.set(artist.key, artist.genreKey);
    genreMinutes.set(genre.key, (genreMinutes.get(genre.key) ?? 0) + minutes);
    familyMinutes.set(artist.familyId, (familyMinutes.get(artist.familyId) ?? 0) + minutes);
    artistNodes.push({ key: artist.key, kind: "artist", name: artist.name, family: artist.familyId, minutes, x: artist.x, y: artist.y, z: artist.z });
  }

  const nodes: MapNode[] = [];
  for (const { family, node } of world.families) {
    const minutes = familyMinutes.get(family.id);
    if (minutes) nodes.push({ key: `family:${family.id}`, kind: "family", name: family.name, family: family.id, minutes, ...node });
  }
  for (const genre of world.genres) {
    const minutes = genreMinutes.get(genre.key);
    if (minutes) nodes.push({ key: genre.key, kind: "genre", name: genre.name, family: genre.familyId, minutes, x: genre.x, y: genre.y, z: genre.z });
  }
  nodes.push(...artistNodes);

  const edges: MapEdge[] = [];
  const weight = (part: number, whole: number) => Math.min(1, Math.max(0.001, round(part / whole, 3)));
  for (const artist of artistNodes) {
    const genreKey = genreOfArtist.get(artist.key)!;
    edges.push({ a: artist.key, b: genreKey, weight: weight(artist.minutes, genreMinutes.get(genreKey)!) });
  }
  for (const genre of world.genres) {
    const minutes = genreMinutes.get(genre.key);
    if (minutes) edges.push({ a: genre.key, b: `family:${genre.familyId}`, weight: weight(minutes, familyMinutes.get(genre.familyId)!) });
  }
  for (const link of world.links) {
    if (genreMinutes.has(link.a) && genreMinutes.has(link.b)) edges.push({ ...link });
  }

  return { month: chosen, months: [...world.months], nodes, edges };
}

/** Five invented tracks for an artist of the fixture, most played first. Anything else gets none. */
export function fixtureTopTracks(families: readonly Family[], key: string): TopTrack[] {
  const artist = worldFor(families).artists.find((a) => a.key === key);
  if (!artist) return [];
  const random = mulberry32(hash(`tracks/${key}`));
  const used = new Set<string>();
  const tracks: TopTrack[] = [];
  const top = 40 + Math.floor(random() * 500);
  while (tracks.length < 5) {
    const name = `${TRACK_WORDS_A[Math.floor(random() * TRACK_WORDS_A.length)]} ${TRACK_WORDS_B[Math.floor(random() * TRACK_WORDS_B.length)]}`;
    if (used.has(name)) continue;
    used.add(name);
    tracks.push({ name, minutes: Math.max(1, Math.round(top * 0.74 ** tracks.length)) });
  }
  return tracks;
}
