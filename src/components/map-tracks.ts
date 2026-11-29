import { loadTopTracks } from "../lib/map-actions";
import type { TopTrack } from "../lib/map-types";

const MAX_CACHED = 100;
const cache = new Map<string, Promise<TopTrack[]>>();

/**
 * The top tracks of one artist, as one promise per artist, so a render can read it with `use` and a second look is free.
 * A failed answer is dropped from the cache, so "Try again" asks the server again.
 */
export function topTracksFor(artistKey: string): Promise<TopTrack[]> {
  const known = cache.get(artistKey);
  if (known) return known;
  const fresh = loadTopTracks(artistKey).catch((error: unknown) => {
    cache.delete(artistKey);
    throw error;
  });
  if (cache.size >= MAX_CACHED) {
    const oldest = cache.keys().next();
    if (!oldest.done) cache.delete(oldest.value);
  }
  cache.set(artistKey, fresh);
  return fresh;
}
