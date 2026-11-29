"use server";

import { getArtistTopTracks } from "./map-data";
import type { TopTrack } from "./map-types";

/** The longest key the action looks up. A key is `artist:` and a short slug, so this leaves plenty of room. */
const MAX_KEY_LENGTH = 200;

/**
 * Called from the browser when an artist is chosen. A server action is a public endpoint, so the argument is checked
 * as if it came from anyone: anything that is not a short text gives an empty list.
 */
export async function loadTopTracks(artistKey: string): Promise<TopTrack[]> {
  if (typeof artistKey !== "string" || artistKey.length === 0 || artistKey.length > MAX_KEY_LENGTH) return [];
  return getArtistTopTracks(artistKey);
}
