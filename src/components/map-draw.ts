import * as THREE from "three";
import { SELECTED_SCALE, easeOutCubic, nodeRadius, sameKeys, tweenProgress, visualState } from "../lib/map-scene";
import type { MapEdge, MapNode } from "../lib/map-types";

/**
 * The drawing work that talks to three.js directly: it fills the instanced mesh and eases the sizes.
 * It lives outside the components because it changes objects in place, which a render must never do.
 * Components call it from effects and from the frame loop.
 */

/** The page colors the scene borrows, read from the style sheet's tokens so the scene follows light and dark. */
export type Theme = { bg: string; rule: string; signal: string; faint: string };

/** The fallbacks only apply if a token is missing, which the style sheet never allows. They match the sheet's own values. */
export function readTheme(dark: boolean): Theme {
  const style = getComputedStyle(document.documentElement);
  const token = (name: string, light: string, night: string) => style.getPropertyValue(name).trim() || (dark ? night : light);
  return {
    bg: token("--bg", "#e9ecec", "#0f1213"),
    rule: token("--rule", "#9aa3a6", "#3a4245"),
    signal: token("--signal", "#b4380a", "#ff8a4c"),
    faint: token("--faint", "#5a6468", "#8e999c"),
  };
}

/** The scene state that lives outside React's render: the sizes to ease between, and the clock of the ease. */
export type Plan = {
  capacity: number;
  keys: string[];
  shown: Float32Array;
  from: Float32Array;
  to: Float32Array;
  positions: Float32Array;
  start: number;
  edgeStart: number;
  animating: boolean;
  lastEdges: MapEdge[] | null;
};

export function makePlan(capacity: number): Plan {
  return {
    capacity,
    keys: [],
    shown: new Float32Array(capacity),
    from: new Float32Array(capacity),
    to: new Float32Array(capacity),
    positions: new Float32Array(capacity * 3),
    start: 0,
    edgeStart: 0,
    animating: false,
    lastEdges: null,
  };
}

const matrix = new THREE.Matrix4();
const position = new THREE.Vector3();
const scale = new THREE.Vector3();
const rotation = new THREE.Quaternion();
const color = new THREE.Color();
const background = new THREE.Color();

export type DrawInput = {
  nodes: readonly MapNode[];
  edges: MapEdge[];
  familyColors: ReadonlyMap<string, string>;
  selectedKey: string | null;
  members: ReadonlySet<string>;
  anyVisible: boolean;
  theme: Theme;
  radius: number;
  /** The opacity the lines should settle at. */
  edgeBase: number;
};

/**
 * Sets each dot's place, color and the size it should reach, then starts the ease.
 * A dot that was there before eases from the size it was drawn at, so a month change grows and shrinks dots, and a dot that is new grows from nothing.
 */
export function applyNodes(mesh: THREE.InstancedMesh, plan: Plan, edgeMaterial: THREE.LineBasicMaterial | null, input: DrawInput): void {
  const { nodes, edges, familyColors, selectedKey, members, anyVisible, theme, radius, edgeBase } = input;
  const count = Math.min(nodes.length, plan.capacity);

  const before = new Map<string, number>();
  for (let i = 0; i < plan.keys.length; i += 1) before.set(plan.keys[i]!, plan.shown[i]!);

  const peak = { family: 0, genre: 0, artist: 0 };
  for (const node of nodes) peak[node.kind] = Math.max(peak[node.kind], node.minutes);

  background.set(theme.bg);
  const keys = nodes.slice(0, count).map((node) => node.key);
  // Dots ease only when the month changed. A new choice snaps: it is a person's own act, often from the keyboard, and must not lag.
  const monthChanged = !sameKeys(plan.keys, keys);
  plan.keys = keys;
  for (let i = 0; i < count; i += 1) {
    const node = nodes[i]!;
    const state = visualState(node.key, selectedKey, members, anyVisible);
    let size = nodeRadius(node.kind, node.minutes, peak[node.kind], radius);
    if (state === "selected") {
      color.set(theme.signal);
      size *= SELECTED_SCALE;
    } else {
      color.set(familyColors.get(node.family) ?? theme.faint);
      if (state === "dim") color.lerp(background, 0.7);
    }
    mesh.setColorAt(i, color);
    plan.from[i] = monthChanged ? (before.get(node.key) ?? 0) : size;
    plan.to[i] = size;
    plan.positions[i * 3] = node.x;
    plan.positions[i * 3 + 1] = node.y;
    plan.positions[i * 3 + 2] = node.z;
  }
  mesh.count = count;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  // The raycaster tests a cached bounding sphere first. The dots moved, so drop it and let it be measured again.
  mesh.boundingSphere = null;

  // The lines fade in only when the month changed. A choice alone leaves them where they are.
  const edgesChanged = plan.lastEdges !== edges;
  plan.lastEdges = edges;
  plan.start = performance.now();
  plan.edgeStart = edgesChanged ? plan.start : Number.NEGATIVE_INFINITY;
  plan.animating = true;
  if (edgeMaterial) edgeMaterial.opacity = edgesChanged ? 0 : edgeBase;
}

/** One frame of the ease. Returns true while the ease is still running, so the caller asks for another frame. */
export function stepTween(mesh: THREE.InstancedMesh, plan: Plan, edgeMaterial: THREE.LineBasicMaterial | null, tweenMs: number, edgeBase: number): boolean {
  if (!plan.animating) return false;
  const now = performance.now();
  const eased = easeOutCubic(tweenProgress(now - plan.start, tweenMs));
  const edgeEased = easeOutCubic(tweenProgress(now - plan.edgeStart, tweenMs));
  for (let i = 0; i < mesh.count; i += 1) {
    const size = plan.from[i]! + (plan.to[i]! - plan.from[i]!) * eased;
    plan.shown[i] = size;
    position.set(plan.positions[i * 3]!, plan.positions[i * 3 + 1]!, plan.positions[i * 3 + 2]!);
    scale.setScalar(size);
    matrix.compose(position, rotation, scale);
    mesh.setMatrixAt(i, matrix);
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (edgeMaterial) edgeMaterial.opacity = edgeBase * edgeEased;
  plan.animating = eased < 1 || edgeEased < 1;
  // Measure the sphere the raycaster tests first once the dots have settled. During the ease the sizes were still moving.
  if (!plan.animating) mesh.computeBoundingSphere();
  return plan.animating;
}

export function setCursor(element: HTMLElement, value: string): void {
  element.style.cursor = value;
}

/** Moves the camera along the line it already looks down, so the direction a person turned to is kept. */
export function placeCamera(camera: THREE.Camera, distance: number): void {
  camera.position.setLength(distance);
  camera.lookAt(0, 0, 0);
}
