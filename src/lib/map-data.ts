import "server-only";
import { FIXTURE_FAMILY_FILE } from "./map-families-fixture";
import { parseFamilies, type Family } from "./map-families";
import { UnknownMonthError } from "./map-errors";
import { fixtureMonth, fixtureTopTracks } from "./map-fixture";
import type { MapMonth, TopTrack } from "./map-types";

/**
 * The one door to the map's data. Today it answers from invented data, and the family list comes from the fixture file.
 * A later change swaps these three functions for the database and for `config/genre-families.json`, and nothing else moves.
 */

export { UnknownMonthError };

const FAMILIES: readonly Family[] = parseFamilies(FIXTURE_FAMILY_FILE);

export async function loadFamilies(): Promise<Family[]> {
  return [...FAMILIES];
}

/** One month of the map. With no month it is the latest. A month the map does not have rejects with UnknownMonthError. */
export async function getMapMonth(month?: string): Promise<MapMonth> {
  return fixtureMonth(FAMILIES, month);
}

/** The most played tracks of one artist in the library. A key that is not an artist gives an empty list. */
export async function getArtistTopTracks(artistKey: string): Promise<TopTrack[]> {
  return fixtureTopTracks(FAMILIES, artistKey);
}
