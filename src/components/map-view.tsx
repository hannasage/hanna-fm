"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import type { Family } from "../lib/map-families";
import { buildListModel, describeEntry, memberKeys } from "../lib/map-list";
import { monthLabel } from "../lib/map-months";
import { capNodes, renderProfile } from "../lib/map-scene";
import type { MapMonth } from "../lib/map-types";
import { MapBoundary } from "./map-boundary";
import { MapControls } from "./map-controls";
import { MapList } from "./map-list";
import { PHONE_QUERY, REDUCED_MOTION_QUERY, useMediaQuery, useWebgl } from "./map-media";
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

  useEffect(() => {
    if (focusPanel.current) {
      focusPanel.current = false;
      headingRef.current?.focus();
    }
  }, [activeKey]);

  // `fromPanel` is true when the control that was used lives in the panel and is about to be replaced, so focus must not be lost.
  const choose = (key: string, fromPanel = false) => {
    focusPanel.current = fromPanel;
    setSelected(key);
  };
  const clear = () => {
    focusPanel.current = true;
    setSelected(null);
  };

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
        rotation={drawn && profile.autoRotate ? { on: rotationOn, toggle: () => setRotationOn((on) => !on) } : null}
      />

      <div className={styles.layout}>
        <div className={styles.stageColumn}>
          {noScene ? (
            <p className={styles.fallbackNote}>
              This browser cannot draw the 3D map. The list below holds the same families, genres and artists, with minutes.
            </p>
          ) : (
            <>
              <p className={styles.sr}>The 3D map is drawn for the eyes. The legend, the details panel and the list below hold the same data.</p>
              <div className={styles.stage} aria-hidden="true" data-map-stage={drawn ? "scene" : "waiting"}>
                {drawn ? (
                  <MapBoundary fallback={() => null} onError={() => setCanvasFailed(true)}>
                    <MapCanvas
                      nodes={capped.nodes}
                      edges={capped.edges}
                      familyColors={familyColors}
                      selectedKey={activeKey}
                      members={members}
                      profile={profile}
                      rotating={rotating}
                      onSelect={(key) => choose(key)}
                      onInteract={() => setRotationOn(false)}
                      onFail={() => setCanvasFailed(true)}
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
            </>
          )}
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
        </div>

        <MapPanel entry={entry} monthLabel={label} headingRef={headingRef} onSelect={(key) => choose(key, true)} onClear={clear} />
      </div>

      <p role="status" className={styles.sr}>
        {entry ? `${entry.name} chosen. Details are in the panel after the map.` : ""}
      </p>

      <MapList model={model} monthLabel={label} selectedKey={activeKey} onSelect={(key) => choose(key)} open={noScene} />
    </>
  );
}
