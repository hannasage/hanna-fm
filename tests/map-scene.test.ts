import { describe, expect, it } from "vitest";
import {
  DESKTOP_MAX_NODES,
  PHONE_MAX_NODES,
  boundingRadius,
  cameraDistance,
  capNodes,
  easeOutCubic,
  nodeRadius,
  renderProfile,
  tweenProgress,
  visualState,
  SELECTED_SCALE,
  sameKeys,
} from "../src/lib/map-scene";
import type { MapEdge, MapNode } from "../src/lib/map-types";

function node(key: string, kind: MapNode["kind"], minutes: number, at: [number, number, number] = [0, 0, 0]): MapNode {
  return { key, kind, name: key, family: "rock", minutes, x: at[0], y: at[1], z: at[2] };
}

describe("capNodes", () => {
  const nodes: MapNode[] = [
    node("artist:a", "artist", 50),
    node("family:rock", "family", 500),
    node("artist:b", "artist", 300),
    node("genre:garage", "genre", 400),
    node("artist:c", "artist", 10),
    node("genre:punk", "genre", 100),
  ];
  const edges: MapEdge[] = [
    { a: "artist:a", b: "genre:garage", weight: 0.5 },
    { a: "artist:b", b: "genre:garage", weight: 0.5 },
    { a: "artist:c", b: "genre:punk", weight: 1 },
    { a: "genre:garage", b: "family:rock", weight: 1 },
  ];

  it("returns everything when the cap is not reached", () => {
    const capped = capNodes({ nodes, edges }, 10);
    expect(capped.nodes).toEqual(nodes);
    expect(capped.edges).toEqual(edges);
    expect(capped.dropped).toBe(0);
  });

  it("keeps the families and genres first, then the artists that were played most", () => {
    const capped = capNodes({ nodes, edges }, 4);
    expect(capped.nodes.map((n) => n.key).sort()).toEqual(["artist:b", "family:rock", "genre:garage", "genre:punk"]);
    expect(capped.dropped).toBe(2);
  });

  it("keeps the order of the input", () => {
    const capped = capNodes({ nodes, edges }, 5);
    expect(capped.nodes.map((n) => n.key)).toEqual(["artist:a", "family:rock", "artist:b", "genre:garage", "genre:punk"]);
  });

  it("drops every edge that touches a dropped node", () => {
    const capped = capNodes({ nodes, edges }, 4);
    const kept = new Set(capped.nodes.map((n) => n.key));
    expect(capped.edges.length).toBeGreaterThan(0);
    for (const edge of capped.edges) {
      expect(kept.has(edge.a)).toBe(true);
      expect(kept.has(edge.b)).toBe(true);
    }
    expect(capped.edges).toEqual([
      { a: "artist:b", b: "genre:garage", weight: 0.5 },
      { a: "genre:garage", b: "family:rock", weight: 1 },
    ]);
  });

  it("keeps the largest families when the cap is below the number of families", () => {
    const many = [node("family:a", "family", 1), node("family:b", "family", 9), node("family:c", "family", 5), node("artist:x", "artist", 999)];
    const capped = capNodes({ nodes: many, edges: [] }, 2);
    expect(capped.nodes.map((n) => n.key)).toEqual(["family:b", "family:c"]);
  });

  it("breaks a tie by key, so the same input always gives the same answer", () => {
    const tied = [node("artist:z", "artist", 5), node("artist:m", "artist", 5), node("artist:a", "artist", 5)];
    const first = capNodes({ nodes: tied, edges: [] }, 2).nodes.map((n) => n.key);
    const second = capNodes({ nodes: [...tied].reverse(), edges: [] }, 2).nodes.map((n) => n.key).sort();
    expect(first.sort()).toEqual(["artist:a", "artist:m"]);
    expect(second).toEqual(["artist:a", "artist:m"]);
  });

  it("gives an empty map for a cap of zero, a negative cap or a cap that is not a number", () => {
    for (const cap of [0, -3, Number.NaN]) {
      const capped = capNodes({ nodes, edges }, cap);
      expect(capped.nodes).toEqual([]);
      expect(capped.edges).toEqual([]);
      expect(capped.dropped).toBe(nodes.length);
    }
  });

  it("handles an empty map", () => {
    expect(capNodes({ nodes: [], edges: [] }, PHONE_MAX_NODES)).toEqual({ nodes: [], edges: [], dropped: 0 });
  });

  it("does not change its input", () => {
    const before = JSON.stringify({ nodes, edges });
    capNodes({ nodes, edges }, 3);
    expect(JSON.stringify({ nodes, edges })).toBe(before);
  });

  it("cuts a large month to the phone limit and keeps every family and genre", () => {
    const big: MapNode[] = [];
    for (let f = 0; f < 8; f += 1) big.push(node(`family:${f}`, "family", 100000 + f));
    for (let g = 0; g < 48; g += 1) big.push(node(`genre:${g}`, "genre", 10000 + g));
    for (let a = 0; a < 1500; a += 1) big.push(node(`artist:${a}`, "artist", 1 + (a % 97)));
    const capped = capNodes({ nodes: big, edges: [] }, PHONE_MAX_NODES);
    expect(capped.nodes).toHaveLength(PHONE_MAX_NODES);
    expect(capped.nodes.filter((n) => n.kind === "family")).toHaveLength(8);
    expect(capped.nodes.filter((n) => n.kind === "genre")).toHaveLength(48);
    expect(capped.dropped).toBe(big.length - PHONE_MAX_NODES);
  });
});

describe("the limits", () => {
  it("are 2,000 dots on a desktop and 400 on a phone", () => {
    expect(DESKTOP_MAX_NODES).toBe(2000);
    expect(PHONE_MAX_NODES).toBe(400);
  });
});

describe("renderProfile", () => {
  it("gives a phone at most 400 dots, a low pixel ratio and no extras", () => {
    const profile = renderProfile({ phone: true, reducedMotion: false });
    expect(profile.maxNodes).toBe(400);
    expect(profile.maxPixelRatio).toBe(1);
    expect(profile.edges).toBe(false);
    expect(profile.labels).toBe(false);
    expect(profile.hover).toBe(false);
    expect(profile.autoRotate).toBe(false);
    expect(profile.antialias).toBe(false);
  });

  it("gives a desktop up to 2,000 dots, a higher pixel ratio and the extras", () => {
    const profile = renderProfile({ phone: false, reducedMotion: false });
    expect(profile.maxNodes).toBe(2000);
    expect(profile.maxPixelRatio).toBe(2);
    expect(profile.edges).toBe(true);
    expect(profile.labels).toBe(true);
    expect(profile.hover).toBe(true);
    expect(profile.autoRotate).toBe(true);
  });

  it("turns off auto rotate, drift and tweens when motion is reduced, on any screen", () => {
    for (const phone of [true, false]) {
      const profile = renderProfile({ phone, reducedMotion: true });
      expect(profile.autoRotate).toBe(false);
      expect(profile.damping).toBe(false);
      expect(profile.tweenMs).toBe(0);
    }
  });

  it("lets a phone drift and tween a little when motion is allowed, but never rotate by itself", () => {
    const profile = renderProfile({ phone: true, reducedMotion: false });
    expect(profile.damping).toBe(true);
    expect(profile.tweenMs).toBeGreaterThan(0);
    expect(profile.tweenMs).toBeLessThanOrEqual(300);
  });

  it("keeps the tween under 300 ms", () => {
    expect(renderProfile({ phone: false, reducedMotion: false }).tweenMs).toBeLessThanOrEqual(300);
  });

  it("draws fewer faces per dot on a phone", () => {
    expect(renderProfile({ phone: true, reducedMotion: false }).sphereDetail).toBeLessThan(
      renderProfile({ phone: false, reducedMotion: false }).sphereDetail,
    );
  });
});

describe("tweenProgress and easeOutCubic", () => {
  it("runs from 0 to 1 over the duration and stays at 1", () => {
    expect(tweenProgress(0, 180)).toBe(0);
    expect(tweenProgress(90, 180)).toBe(0.5);
    expect(tweenProgress(180, 180)).toBe(1);
    expect(tweenProgress(5000, 180)).toBe(1);
  });

  it("snaps at once when the duration is zero, and for a bad duration", () => {
    expect(tweenProgress(0, 0)).toBe(1);
    expect(tweenProgress(10, -5)).toBe(1);
    expect(tweenProgress(10, Number.NaN)).toBe(1);
  });

  it("never goes below 0 for a negative time", () => {
    expect(tweenProgress(-20, 180)).toBe(0);
  });

  it("eases out: fast at the start, slow at the end", () => {
    expect(easeOutCubic(0)).toBe(0);
    expect(easeOutCubic(1)).toBe(1);
    expect(easeOutCubic(0.5)).toBeGreaterThan(0.5);
    expect(easeOutCubic(2)).toBe(1);
    expect(easeOutCubic(-1)).toBe(0);
  });
});

describe("boundingRadius and cameraDistance", () => {
  it("is the distance to the farthest dot", () => {
    const nodes = [node("a", "artist", 1, [3, 4, 0]), node("b", "artist", 1, [0, 0, -2]), node("c", "artist", 1, [-1, 1, 1])];
    expect(boundingRadius(nodes)).toBe(5);
  });

  it("is 1 for an empty map, so the camera still has somewhere to look", () => {
    expect(boundingRadius([])).toBe(1);
  });

  it("is 1 when every dot is at the origin", () => {
    expect(boundingRadius([node("a", "artist", 1), node("b", "artist", 1)])).toBe(1);
  });

  it("ignores a dot with a coordinate that is not a number", () => {
    const nodes = [node("a", "artist", 1, [Number.NaN, 0, 0]), node("b", "artist", 1, [0, 6, 0])];
    expect(boundingRadius(nodes)).toBe(6);
  });

  it("places the camera far enough that the whole map is in view", () => {
    const fov = 50;
    const radius = 8;
    const distance = cameraDistance(radius, fov);
    // A sphere of this radius fits the view when the distance is at least radius / sin(fov / 2).
    expect(distance).toBeGreaterThanOrEqual(radius / Math.sin((fov / 2) * (Math.PI / 180)));
  });

  it("moves the camera back on a narrow view, so the map still fits across", () => {
    expect(cameraDistance(8, 50, 0.8)).toBeGreaterThan(cameraDistance(8, 50, 1));
    expect(cameraDistance(8, 50, 0.5)).toBeGreaterThan(cameraDistance(8, 50, 0.8));
  });

  it("does not move the camera for a wide view, which fits already", () => {
    expect(cameraDistance(8, 50, 1.5)).toBeCloseTo(cameraDistance(8, 50, 1), 10);
  });

  it("moves the camera back as the map grows", () => {
    expect(cameraDistance(10, 50)).toBeGreaterThan(cameraDistance(5, 50));
  });
});

describe("nodeRadius", () => {
  const sceneRadius = 8;

  it("makes a family bigger than a genre and a genre bigger than an artist at the same share", () => {
    const family = nodeRadius("family", 100, 100, sceneRadius);
    const genre = nodeRadius("genre", 100, 100, sceneRadius);
    const artist = nodeRadius("artist", 100, 100, sceneRadius);
    expect(family).toBeGreaterThan(genre);
    expect(genre).toBeGreaterThan(artist);
  });

  it("grows with the minutes played", () => {
    expect(nodeRadius("artist", 400, 400, sceneRadius)).toBeGreaterThan(nodeRadius("artist", 100, 400, sceneRadius));
    expect(nodeRadius("artist", 100, 400, sceneRadius)).toBeGreaterThan(nodeRadius("artist", 4, 400, sceneRadius));
  });

  it("never falls to nothing: a dot with a few minutes can still be seen and picked", () => {
    expect(nodeRadius("artist", 0, 400, sceneRadius)).toBeGreaterThan(0);
    expect(nodeRadius("artist", 1, 400000, sceneRadius)).toBeGreaterThan(0);
  });

  it("does not grow past the largest dot of its kind", () => {
    expect(nodeRadius("artist", 9999, 400, sceneRadius)).toBe(nodeRadius("artist", 400, 400, sceneRadius));
  });

  it("scales with the size of the scene", () => {
    expect(nodeRadius("genre", 50, 100, 16)).toBeCloseTo(nodeRadius("genre", 50, 100, 8) * 2, 10);
  });

  it("is finite when the largest value is zero", () => {
    expect(Number.isFinite(nodeRadius("genre", 0, 0, sceneRadius))).toBe(true);
  });
});

describe("visualState", () => {
  const members = new Set(["family:rock", "genre:garage", "artist:a"]);

  it("draws every dot as normal when nothing is chosen", () => {
    expect(visualState("artist:a", null, new Set(), false)).toBe("normal");
    expect(visualState("artist:zzz", null, new Set(), false)).toBe("normal");
  });

  it("marks the chosen dot, shows its members, and dims the rest", () => {
    expect(visualState("genre:garage", "genre:garage", members, true)).toBe("selected");
    expect(visualState("artist:a", "genre:garage", members, true)).toBe("member");
    expect(visualState("artist:other", "genre:garage", members, true)).toBe("dim");
  });

  it("does not dim anything when none of the chosen dots is on screen, as on a phone that cut it", () => {
    expect(visualState("artist:other", "artist:cut", new Set(["artist:cut"]), false)).toBe("normal");
  });

  it("makes the chosen dot larger", () => {
    expect(SELECTED_SCALE).toBeGreaterThan(1);
  });
});

describe("sameKeys", () => {
  it("is true for the same keys in the same order", () => {
    expect(sameKeys(["a", "b"], ["a", "b"])).toBe(true);
    expect(sameKeys([], [])).toBe(true);
  });

  it("is false when the keys, their order or their number differ", () => {
    expect(sameKeys(["a", "b"], ["b", "a"])).toBe(false);
    expect(sameKeys(["a"], ["a", "b"])).toBe(false);
    expect(sameKeys(["a", "b"], ["a", "c"])).toBe(false);
  });
});
