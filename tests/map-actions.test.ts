import { describe, expect, it, vi } from "vitest";

// `server-only` throws outside a server build. Tests run in Node, so stub it.
vi.mock("server-only", () => ({}));

import { getMapMonth } from "../src/lib/map-data";
import { loadTopTracks } from "../src/lib/map-actions";

describe("the top tracks action", () => {
  it("returns the tracks of an artist", async () => {
    const { nodes } = await getMapMonth();
    const artist = nodes.find((n) => n.kind === "artist")!;
    const tracks = await loadTopTracks(artist.key);
    expect(tracks.length).toBeGreaterThan(0);
  });

  it.each([null, undefined, 4, {}, [], "", "x".repeat(500)])("returns nothing for %j", async (value) => {
    expect(await loadTopTracks(value as unknown as string)).toEqual([]);
  });
});
