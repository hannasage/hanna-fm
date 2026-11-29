import { beforeEach, describe, expect, it, vi } from "vitest";

const loadTopTracks = vi.fn();
vi.mock("../src/lib/map-actions", () => ({ loadTopTracks: (key: string) => loadTopTracks(key) }));

import { topTracksFor } from "../src/components/map-tracks";

describe("topTracksFor", () => {
  beforeEach(() => loadTopTracks.mockReset());

  it("asks once per artist and shares the answer", async () => {
    loadTopTracks.mockResolvedValue([{ name: "One", minutes: 3 }]);
    const a = topTracksFor("artist:share");
    const b = topTracksFor("artist:share");
    expect(a).toBe(b);
    expect(await a).toEqual([{ name: "One", minutes: 3 }]);
    expect(loadTopTracks).toHaveBeenCalledTimes(1);
  });

  it("forgets a failure, so a second look asks again", async () => {
    loadTopTracks.mockRejectedValueOnce(new Error("down")).mockResolvedValueOnce([]);
    await expect(topTracksFor("artist:retry")).rejects.toThrow("down");
    await expect(topTracksFor("artist:retry")).resolves.toEqual([]);
    expect(loadTopTracks).toHaveBeenCalledTimes(2);
  });

  it("keeps working past its size limit and drops the oldest answers first", async () => {
    loadTopTracks.mockResolvedValue([]);
    for (let i = 0; i < 150; i += 1) await topTracksFor(`artist:fill-${i}`);
    loadTopTracks.mockClear();
    await topTracksFor("artist:fill-149");
    expect(loadTopTracks).not.toHaveBeenCalled();
    await topTracksFor("artist:fill-0");
    expect(loadTopTracks).toHaveBeenCalledTimes(1);
  });
});
