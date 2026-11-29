"use client";

import { Canvas, useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { Html, OrbitControls } from "@react-three/drei";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type * as THREE from "three";
import { formatMinutes } from "../lib/map-list";
import { boundingRadius, cameraDistance, type RenderProfile } from "../lib/map-scene";
import type { MapEdge, MapNode } from "../lib/map-types";
import { applyNodes, makePlan, placeCamera, readTheme, setCursor, stepTween, type Plan, type Theme } from "./map-draw";
import { DARK_QUERY, useMediaQuery } from "./map-media";
import styles from "./map-canvas.module.css";

const FOV = 50;

export type MapCanvasProps = {
  nodes: MapNode[];
  edges: MapEdge[];
  /** Family id to `#rrggbb`. */
  familyColors: ReadonlyMap<string, string>;
  selectedKey: string | null;
  /** The chosen dot and everything under it. */
  members: ReadonlySet<string>;
  profile: RenderProfile;
  /** Whether the map is turning by itself right now. */
  rotating: boolean;
  onSelect: (key: string) => void;
  /** The person took hold of the map. */
  onInteract: () => void;
  /** The scene cannot go on, for example when the graphics context is lost. */
  onFail: () => void;
};

function Scene({ nodes, edges, familyColors, selectedKey, members, profile, theme, radius, onSelect }: Omit<MapCanvasProps, "rotating" | "onInteract" | "onFail"> & { theme: Theme; radius: number }) {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const edgeMaterial = useRef<THREE.LineBasicMaterial>(null);
  const planRef = useRef<Plan | null>(null);
  const gl = useThree((state) => state.gl);
  const invalidate = useThree((state) => state.invalidate);
  const capacity = profile.maxNodes;
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  // A new month is a new set of dots. The pointer has not moved over any of them, so the tip goes.
  const [hoverNodes, setHoverNodes] = useState(nodes);
  if (hoverNodes !== nodes) {
    setHoverNodes(nodes);
    setHoveredKey(null);
  }

  const anyVisible = useMemo(() => selectedKey !== null && nodes.some((node) => members.has(node.key)), [nodes, members, selectedKey]);
  const edgeBase = anyVisible ? 0.2 : 0.5;

  const edgePositions = useMemo(() => {
    const at = new Map(nodes.map((node) => [node.key, node]));
    const out: number[] = [];
    for (const edge of edges) {
      const a = at.get(edge.a);
      const b = at.get(edge.b);
      if (a && b) out.push(a.x, a.y, a.z, b.x, b.y, b.z);
    }
    return new Float32Array(out);
  }, [nodes, edges]);

  // Set every dot's place, color and the size it should reach. The sizes are eased in the frame loop below.
  useLayoutEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    if (!planRef.current || planRef.current.capacity !== capacity) planRef.current = makePlan(capacity);
    applyNodes(mesh, planRef.current, edgeMaterial.current, { nodes, edges, familyColors, selectedKey, members, anyVisible, theme, radius, edgeBase });
    invalidate();
  }, [nodes, edges, familyColors, selectedKey, members, anyVisible, theme, radius, capacity, edgeBase, invalidate]);

  useFrame(() => {
    const mesh = meshRef.current;
    const plan = planRef.current;
    if (mesh && plan && stepTween(mesh, plan, edgeMaterial.current, profile.tweenMs, edgeBase)) invalidate();
  });

  // The hovered dot is kept by key, so a month that drops it also drops its label.
  const hoveredNode = useMemo(() => (hoveredKey === null ? null : (nodes.find((node) => node.key === hoveredKey) ?? null)), [nodes, hoveredKey]);
  const overDot = hoveredNode !== null;

  // The pointer is a pointer over a dot only on a screen that hovers.
  useEffect(() => {
    setCursor(gl.domElement, overDot ? "pointer" : "");
    return () => setCursor(gl.domElement, "");
  }, [gl, overDot]);

  const choose = (event: ThreeEvent<MouseEvent>) => {
    // A drag that ends on a dot is a turn of the map, not a choice.
    if (event.delta > 4 || event.instanceId === undefined) return;
    event.stopPropagation();
    const key = planRef.current?.keys[event.instanceId];
    if (key) onSelect(key);
  };

  const families = profile.labels ? nodes.filter((node) => node.kind === "family") : [];

  return (
    <>
      <instancedMesh
        ref={meshRef}
        args={[undefined, undefined, capacity]}
        frustumCulled={false}
        onClick={choose}
        onPointerMove={
          profile.hover
            ? (event: ThreeEvent<PointerEvent>) => {
                event.stopPropagation();
                setHoveredKey(event.instanceId === undefined ? null : (planRef.current?.keys[event.instanceId] ?? null));
              }
            : undefined
        }
        onPointerOut={profile.hover ? () => setHoveredKey(null) : undefined}
      >
        <icosahedronGeometry args={[1, profile.sphereDetail]} />
        <meshBasicMaterial toneMapped={false} />
      </instancedMesh>

      {profile.edges && edgePositions.length > 0 ? (
        <lineSegments frustumCulled={false}>
          <bufferGeometry>
            <bufferAttribute attach="attributes-position" args={[edgePositions, 3]} />
          </bufferGeometry>
          <lineBasicMaterial ref={edgeMaterial} color={theme.rule} transparent opacity={0} depthWrite={false} toneMapped={false} />
        </lineSegments>
      ) : null}

      {families.map((node) => (
        <Html key={node.key} position={[node.x, node.y, node.z]} center zIndexRange={[4, 0]} style={{ pointerEvents: "none" }}>
          <span className={styles.label} aria-hidden="true">
            {node.name}
          </span>
        </Html>
      ))}

      {hoveredNode ? (
        <Html position={[hoveredNode.x, hoveredNode.y, hoveredNode.z]} center zIndexRange={[8, 4]} style={{ pointerEvents: "none" }}>
          <span className={styles.tip} aria-hidden="true">
            {hoveredNode.name} <span className={styles.tipMinutes}>{formatMinutes(hoveredNode.minutes)}</span>
          </span>
        </Html>
      ) : null}
    </>
  );
}

/** How long a lost graphics context may take to come back before the page gives up on the scene and shows the list. */
const RESTORE_WAIT_MS = 3000;

/** Lets the browser restore a lost graphics context, and falls back to the list only if it does not come back in time. */
function ContextGuard({ onFail }: { onFail: () => void }) {
  const gl = useThree((state) => state.gl);
  const invalidate = useThree((state) => state.invalidate);

  useEffect(() => {
    const element = gl.domElement;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const lost = (event: Event) => {
      // Cancelling the event is what allows the browser to restore the context.
      event.preventDefault();
      timer = setTimeout(onFail, RESTORE_WAIT_MS);
    };
    const restored = () => {
      if (timer) clearTimeout(timer);
      timer = null;
      invalidate();
    };
    element.addEventListener("webglcontextlost", lost);
    element.addEventListener("webglcontextrestored", restored);
    return () => {
      element.removeEventListener("webglcontextlost", lost);
      element.removeEventListener("webglcontextrestored", restored);
      if (timer) clearTimeout(timer);
    };
  }, [gl, invalidate, onFail]);

  return null;
}

/**
 * The camera and its controls. The camera backs away to fit the map when the scene starts, and again when the screen class
 * changes (a phone cap against a desktop cap). A resize or a turn of the phone keeps the zoom a person chose.
 */
function Rig({ radius, profile, rotating, onInteract }: { radius: number; profile: RenderProfile; rotating: boolean; onInteract: () => void }) {
  const camera = useThree((state) => state.camera);
  const size = useThree((state) => state.size);
  const get = useThree((state) => state.get);
  const invalidate = useThree((state) => state.invalidate);
  const distance = cameraDistance(radius, FOV, size.width / Math.max(1, size.height));
  const radiusNow = useRef(radius);

  useLayoutEffect(() => {
    radiusNow.current = radius;
  });

  useLayoutEffect(() => {
    const { size: view } = get();
    placeCamera(camera, cameraDistance(radiusNow.current, FOV, view.width / Math.max(1, view.height)));
    invalidate();
  }, [camera, get, invalidate, profile.maxNodes]);

  return (
    <OrbitControls
      makeDefault
      enableDamping={profile.damping}
      dampingFactor={0.1}
      autoRotate={rotating}
      autoRotateSpeed={0.35}
      rotateSpeed={0.6}
      zoomSpeed={0.7}
      minDistance={distance * 0.3}
      maxDistance={distance * 1.8}
      onStart={onInteract}
    />
  );
}

/** The 3D map. Loaded in the browser only, after the page has painted. */
export function MapCanvas({ nodes, edges, familyColors, selectedKey, members, profile, rotating, onSelect, onInteract, onFail }: MapCanvasProps) {
  const dark = useMediaQuery(DARK_QUERY);
  // The tokens change with the scheme, so the scene reads them again when the scheme flips.
  const theme = useMemo(() => readTheme(dark), [dark]);
  const radius = useMemo(() => boundingRadius(nodes), [nodes]);
  const distance = cameraDistance(radius, FOV);

  return (
    <Canvas
      className={styles.canvas}
      frameloop={rotating ? "always" : "demand"}
      dpr={[1, profile.maxPixelRatio]}
      camera={{ fov: FOV, position: [0, distance * 0.28, distance], near: distance / 50, far: distance * 6 }}
      gl={{ antialias: profile.antialias, alpha: true, powerPreference: "default", failIfMajorPerformanceCaveat: true }}
    >
      <ContextGuard onFail={onFail} />
      <fog attach="fog" args={[theme.bg, distance * 0.75, distance * 2.1]} />
      <Scene
        nodes={nodes}
        edges={edges}
        familyColors={familyColors}
        selectedKey={selectedKey}
        members={members}
        profile={profile}
        theme={theme}
        radius={radius}
        onSelect={onSelect}
      />
      <Rig radius={radius} profile={profile} rotating={rotating} onInteract={onInteract} />
    </Canvas>
  );
}
