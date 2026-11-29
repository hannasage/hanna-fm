import "server-only";
import familyFile from "../../config/genre-families.json";
import { parseFamilies, type FamilyConfig } from "./map-families";
import { UnknownMonthError } from "./map-errors";
import { fixtureMonth, fixtureTopTracks } from "./map-fixture";
import type { MapMonth, TopTrack } from "./map-types";

/**
 * The one door to the map's data. Today it answers from invented data. The families, their colors and their tags come from
 * `config/genre-families.json`. A later change swaps the map functions for the database, and nothing else moves.
 */

export { UnknownMonthError };

const FAMILIES: readonly FamilyConfig[] = parseFamilies(familyFile);

export async function loadFamilies(): Promise<FamilyConfig[]> {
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
