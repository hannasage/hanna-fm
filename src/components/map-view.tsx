"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import type { Family } from "../lib/map-families";
import { buildListModel, describeEntry, memberKeys } from "../lib/map-list";
import { focusPlan } from "../lib/map-focus";
import { monthLabel } from "../lib/map-months";
import { capNodes, renderProfile } from "../lib/map-scene";
import type { MapMonth } from "../lib/map-types";
import { MapBoundary } from "./map-boundary";
import { MapControls } from "./map-controls";
import { MapList } from "./map-list";
import { PHONE_QUERY, REDUCED_MOTION_QUERY, retryWebgl, useMediaQuery, useWebgl } from "./map-media";
import { MapPanel } from "./map-panel";
import styles from "./map-view.module.css";

// The scene and three.js load in the browser only, after the page has painted.
const MapCanvas = dynamic(() => import("./map-canvas").then((module) => module.MapCanvas), {
  ssr: false,
  loading: () => <StagePlaceholder />,
});

function StagePlaceholder() {
  return <p className={styles.placeholder}>Loading the map.</p>;
}

type Props = {
  data: MapMonth;
  families: Family[];
  /** A plain sentence for the person when the address asked for a month the map does not have. */
  notice: string | null;
};

/**
 * Everything under the lede of the home page: the month slider, the family legend, the 3D map, the detail panel and the list.
 * One choice (`selected`) is shared by all of them. The list and the panel are real HTML from the first byte,
 * so the page is useful before the scene loads, and stays useful with no WebGL.
 */
export function MapView({ data, families, notice }: Props) {
  const phone = useMediaQuery(PHONE_QUERY);
  const reducedMotion = useMediaQuery(REDUCED_MOTION_QUERY);
  const webgl = useWebgl();
  const [canvasFailed, setCanvasFailed] = useState(false);
  const [rotationOn, setRotationOn] = useState(true);
  const [selected, setSelected] = useState<string | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const focusPanel = useRef(false);

  const profile = useMemo(() => renderProfile({ phone, reducedMotion }), [phone, reducedMotion]);
  const model = useMemo(() => buildListModel(data, families), [data, families]);
  const capped = useMemo(() => capNodes(data, profile.maxNodes), [data, profile.maxNodes]);
  const familyColors = useMemo(() => new Map(families.map((family) => [family.id, family.color])), [families]);

  // A choice stays across months while the dot is still in the month, and is dropped when it is not.
  const entry = describeEntry(model, selected);
  const activeKey = entry?.key ?? null;
  const members = useMemo(() => memberKeys(model, activeKey), [model, activeKey]);

  const drawn = webgl === "ok" && !canvasFailed;
  const noScene = webgl === "missing" || canvasFailed;
  const rotating = drawn && profile.autoRotate && rotationOn;
  const label = monthLabel(data.month);

  // The latest choice, for the stable handlers below. A choice of the dot that is already chosen redraws nothing.
  const activeRef = useRef<string | null>(null);
  useEffect(() => {
    activeRef.current = activeKey;
    if (focusPanel.current) {
      focusPanel.current = false;
      headingRef.current?.focus();
    }
  }, [activeKey]);

  // `fromPanel` is true when focus must follow the choice to the panel: the control used is about to be replaced (the panel's own),
  // or it is a row of the list, which stands in for the map and gives a keyboard user no other sign that anything changed.
  const choose = useCallback((key: string, fromPanel = false) => {
    const plan = focusPlan(fromPanel, key, activeRef.current);
    // "after" waits for the redraw. "now" is the same dot again: nothing redraws, so a waiting flag would go stale and steal focus later.
    focusPanel.current = plan === "after";
    if (plan === "now") headingRef.current?.focus();
    setSelected(key);
  }, []);
  const choosePanel = useCallback((key: string) => choose(key, true), [choose]);
  const chooseMap = useCallback((key: string) => choose(key), [choose]);
  const chooseList = useCallback((key: string) => choose(key, noScene), [choose, noScene]);
  const clear = useCallback(() => {
    focusPanel.current = true;
    setSelected(null);
  }, []);
  const failScene = useCallback(() => setCanvasFailed(true), []);
  const interact = useCallback(() => setRotationOn(false), []);
  const toggleRotation = useCallback(() => setRotationOn((on) => !on), []);
  const tryAgain = useCallback(() => {
    setCanvasFailed(false);
    retryWebgl();
  }, []);

  const legend = (
    <ul className={styles.legend} aria-label="Genre families">
      {model.families.map((family) => (
        <li key={family.key}>
          <button
            type="button"
            className={styles.legendButton}
            style={family.color ? ({ "--swatch": family.color } as CSSProperties) : undefined}
            aria-pressed={activeKey === family.key}
            onClick={() => (activeKey === family.key ? setSelected(null) : choose(family.key))}
          >
            {family.name}
          </button>
        </li>
      ))}
    </ul>
  );
  const panel = <MapPanel entry={entry} monthLabel={label} headingRef={headingRef} onSelect={choosePanel} onClear={clear} />;
  const list = <MapList model={model} monthLabel={label} selectedKey={activeKey} onSelect={chooseList} open={noScene} />;

  return (
    <>
      {notice ? (
        <p role="status" className={styles.notice}>
          {notice}
        </p>
      ) : null}

      <MapControls
        months={data.months}
        month={data.month}
        rotation={drawn && profile.autoRotate ? { on: rotationOn, toggle: toggleRotation } : null}
      />

      {noScene ? (
        <div className={styles.solo}>
          <p className={styles.fallbackNote}>
            This browser cannot draw the 3D map. The list below holds the same families, genres and artists, with minutes.{" "}
            <button type="button" className={styles.retry} onClick={tryAgain}>
              Try the 3D map again
            </button>
          </p>
          {legend}
        </div>
      ) : (
        <div className={styles.layout}>
          <div className={styles.stageColumn}>
            <p className={styles.sr}>The 3D map is drawn for the eyes. The legend, the details panel and the list below hold the same data.</p>
            <div className={styles.stage} aria-hidden="true" data-map-stage={drawn ? "scene" : "waiting"}>
              {drawn ? (
                <MapBoundary fallback={() => null} onError={failScene}>
                  <MapCanvas
                    nodes={capped.nodes}
                    edges={capped.edges}
                    familyColors={familyColors}
                    selectedKey={activeKey}
                    members={members}
                    profile={profile}
                    rotating={rotating}
                    onSelect={chooseMap}
                    onInteract={interact}
                    onFail={failScene}
                  />
                </MapBoundary>
              ) : (
                <>
                  <StagePlaceholder />
                  <noscript>
                    <style>{`.${styles.placeholder}{display:none}`}</style>
                  </noscript>
                </>
              )}
            </div>
            {drawn && capped.dropped > 0 ? (
              <p className={styles.cap}>
                Showing the {capped.nodes.length} dots with the most minutes, out of {data.nodes.length}. The list holds them all.
              </p>
            ) : null}
            {legend}
          </div>
          {panel}
        </div>
      )}

      <p role="status" className={styles.sr}>
        {entry ? `${entry.name} chosen. Details are in the panel.` : ""}
      </p>

      {noScene ? (
        // With no scene the list is the map, so the panel sits beside it and follows the page.
        <div className={styles.listLayout}>
          {list}
          {panel}
        </div>
      ) : (
        list
      )}
    </>
  );
}
