import type { MapEdge, MapNode, MapNodeKind } from "./map-types";

/** The most dots a desktop draws, and the most a phone draws. */
export const DESKTOP_MAX_NODES = 2000;
export const PHONE_MAX_NODES = 400;

/** Families first, then genres, then artists: when the map is cut, the structure stays. */
const KIND_RANK: Record<MapNodeKind, number> = { family: 0, genre: 1, artist: 2 };

export type Capped = { nodes: MapNode[]; edges: MapEdge[]; dropped: number };

/**
 * Cuts a month to `max` dots. Families stay first, then genres, then the artists that were played most.
 * Inside a kind the most played stays, and a tie goes to the lower key, so the same month always gives the same cut.
 * The dots keep their order, and an edge stays only when both of its ends do. The input is not changed.
 */
export function capNodes(map: { nodes: readonly MapNode[]; edges: readonly MapEdge[] }, max: number): Capped {
  const limit = Number.isNaN(max) ? 0 : Math.max(0, Math.floor(max));
  if (map.nodes.length <= limit) return { nodes: [...map.nodes], edges: [...map.edges], dropped: 0 };

  const ranked = [...map.nodes].sort(
    (p, q) => KIND_RANK[p.kind] - KIND_RANK[q.kind] || q.minutes - p.minutes || (p.key < q.key ? -1 : p.key > q.key ? 1 : 0),
  );
  const keep = new Set(ranked.slice(0, limit).map((node) => node.key));
  const nodes = map.nodes.filter((node) => keep.has(node.key));
  const edges = map.edges.filter((edge) => keep.has(edge.a) && keep.has(edge.b));
  return { nodes, edges, dropped: map.nodes.length - nodes.length };
}

export type RenderProfile = {
  maxNodes: number;
  maxPixelRatio: number;
  antialias: boolean;
  /** Faces per dot, as the detail level of an icosahedron. */
  sphereDetail: number;
  /** Lines between linked dots. */
  edges: boolean;
  /** The family names written in the scene. */
  labels: boolean;
  /** The name of the dot under the pointer. */
  hover: boolean;
  /** Slow turning on its own. A phone never does it. */
  autoRotate: boolean;
  /** The camera drifts to a stop after a drag. */
  damping: boolean;
  /** How long dots take to change size when the month changes. 0 is a snap. */
  tweenMs: number;
};

/** What to draw, for the screen and for the person's motion setting. A phone gets no extras. */
export function renderProfile({ phone, reducedMotion }: { phone: boolean; reducedMotion: boolean }): RenderProfile {
  return {
    maxNodes: phone ? PHONE_MAX_NODES : DESKTOP_MAX_NODES,
    maxPixelRatio: phone ? 1 : 2,
    antialias: !phone,
    sphereDetail: phone ? 1 : 2,
    edges: !phone,
    labels: !phone,
    hover: !phone,
    autoRotate: !phone && !reducedMotion,
    damping: !reducedMotion,
    tweenMs: reducedMotion ? 0 : 180,
  };
}

/** How far through a tween, from 0 to 1. A duration that is zero or not a number snaps at once. */
export function tweenProgress(elapsedMs: number, durationMs: number): number {
  if (!(durationMs > 0)) return 1;
  return Math.min(1, Math.max(0, elapsedMs / durationMs));
}

export function easeOutCubic(t: number): number {
  const clamped = Math.min(1, Math.max(0, t));
  return 1 - (1 - clamped) ** 3;
}

/** The distance from the origin to the farthest dot. 1 when there is nothing to measure. A dot with a bad coordinate is skipped. */
export function boundingRadius(nodes: readonly Pick<MapNode, "x" | "y" | "z">[]): number {
  let farthest = 0;
  for (const { x, y, z } of nodes) {
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
    farthest = Math.max(farthest, Math.hypot(x, y, z));
  }
  return farthest > 0 ? farthest : 1;
}

/**
 * How far back the camera sits so that a sphere of this radius fits the view. `aspect` is width over height.
 * The view is narrower than it is tall on a phone, so the sphere must fit across, not only up and down.
 */
export function cameraDistance(radius: number, fovDegrees: number, aspect = 1): number {
  const vertical = (fovDegrees / 2) * (Math.PI / 180);
  const horizontal = Math.atan(Math.tan(vertical) * (aspect > 0 ? aspect : 1));
  return (radius / Math.sin(Math.min(vertical, horizontal))) * 1.04;
}

/** The smallest and largest radius of a dot of each kind, as a share of the scene radius. */
const SIZE: Record<MapNodeKind, readonly [number, number]> = {
  family: [0.032, 0.054],
  genre: [0.018, 0.032],
  artist: [0.01, 0.022],
};

/** Dot radius. It grows with the square root of the minutes, so the area follows the minutes, and it never reaches zero. */
export function nodeRadius(kind: MapNodeKind, minutes: number, maxMinutes: number, sceneRadius: number): number {
  const [small, large] = SIZE[kind];
  const share = maxMinutes > 0 && minutes > 0 ? Math.min(1, Math.sqrt(minutes / maxMinutes)) : 0;
  return sceneRadius * (small + (large - small) * share);
}

export type VisualState = "normal" | "selected" | "member" | "dim";

/** How much larger the chosen dot is drawn. */
export const SELECTED_SCALE = 1.8;

/**
 * How one dot is drawn, given the choice. With nothing chosen every dot is normal. With a choice, the chosen dot stands out,
 * its members stay in their own color and the rest fade. When no member is on screen (a phone cut them) nothing fades,
 * so the map never goes grey for a choice the person cannot see.
 */
export function visualState(key: string, selectedKey: string | null, members: ReadonlySet<string>, anyVisible: boolean): VisualState {
  if (selectedKey === null || !anyVisible) return "normal";
  if (key === selectedKey) return "selected";
  return members.has(key) ? "member" : "dim";
}

/** True when two lists hold the same keys in the same order. A change of choice keeps the keys, and a change of month does not. */
export function sameKeys(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((key, i) => key === b[i]);
}
