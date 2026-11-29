"use client";

import { Suspense, memo, use, type Ref } from "react";
import { formatMinutes, type ListEntry } from "../lib/map-list";
import { MapBoundary } from "./map-boundary";
import { topTracksFor } from "./map-tracks";
import rows from "./map-rows.module.css";
import styles from "./map-panel.module.css";

type Props = {
  entry: ListEntry | null;
  monthLabel: string;
  headingRef: Ref<HTMLHeadingElement>;
  /** Choose another dot. The panel is the origin, so focus follows the new choice. */
  onSelect: (key: string) => void;
  onClear: () => void;
};

const KIND_NAME = { family: "Family", genre: "Genre", artist: "Artist" } as const;

/** What the chosen dot holds: its artists for a family or a genre, its top tracks for an artist. */
export const MapPanel = memo(function MapPanel({ entry, monthLabel, headingRef, onSelect, onClear }: Props) {
  return (
    <section aria-labelledby="map-panel-title" className={styles.panel}>
      <h2 id="map-panel-title" ref={headingRef} tabIndex={-1} className={styles.title}>
        {entry ? entry.name : "Details"}
      </h2>

      {entry === null ? (
        <p className={styles.empty}>Choose a family, genre or artist on the map or in the list. Its artists or its top tracks appear here.</p>
      ) : (
        <>
          <p className={styles.meta}>
            {KIND_NAME[entry.kind]}
            {entry.trail.length > 0 ? " in " : ""}
            {entry.trail.map((item, index) => (
              <span key={item.key}>
                {index > 0 ? ", " : ""}
                <button type="button" className={styles.trail} onClick={() => onSelect(item.key)}>
                  {item.name}
                </button>
              </span>
            ))}
            . {formatMinutes(entry.minutes)} in {monthLabel}.
          </p>

          {entry.kind === "artist" ? (
            <TopTracks artistKey={entry.key} />
          ) : (
            <>
              <h3 className={styles.sub}>Artists ({entry.artists.length})</h3>
              {entry.artists.length === 0 ? (
                <p className={styles.empty}>No artists in this month.</p>
              ) : (
                // A list that scrolls must be reachable by keyboard, so the region takes focus and has a name.
                <div className={styles.scroller} role="region" aria-label={`Artists in ${entry.name}`} tabIndex={0}>
                  <ul className={styles.rows}>
                    {entry.artists.map((artist) => (
                      <li key={artist.key}>
                        <button type="button" className={rows.row} onClick={() => onSelect(artist.key)}>
                          <span className={rows.name}>{artist.name}</span>
                          <span className={rows.minutes}>{formatMinutes(artist.minutes)}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          )}

          <p className={styles.actions}>
            <button type="button" className={styles.clear} onClick={onClear}>
              Clear choice
            </button>
          </p>
        </>
      )}
    </section>
  );
});

function TopTracks({ artistKey }: { artistKey: string }) {
  return (
    <>
      <h3 className={styles.sub}>Top tracks in the library</h3>
      <MapBoundary
        key={artistKey}
        fallback={(reset) => (
          <p role="alert" className={styles.empty}>
            The tracks could not be loaded.{" "}
            <button type="button" className={styles.trail} onClick={reset}>
              Try again
            </button>
          </p>
        )}
      >
        <Suspense fallback={<p role="status" className={styles.empty}>Loading the tracks.</p>}>
          <TrackRows artistKey={artistKey} />
        </Suspense>
      </MapBoundary>
    </>
  );
}

function TrackRows({ artistKey }: { artistKey: string }) {
  const tracks = use(topTracksFor(artistKey));
  if (tracks.length === 0) return <p className={styles.empty}>No tracks found for this artist.</p>;
  return (
    <ol className={styles.tracks}>
      {tracks.map((track) => (
        <li key={track.name} className={styles.track}>
          <span className={rows.name}>{track.name}</span>
          <span className={rows.minutes}>{formatMinutes(track.minutes)}</span>
        </li>
      ))}
    </ol>
  );
}
