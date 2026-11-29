"use client";

import { formatMinutes, type ListArtist, type ListModel } from "../lib/map-list";
import rows from "./map-rows.module.css";
import styles from "./map-list.module.css";

type Props = {
  model: ListModel;
  monthLabel: string;
  selectedKey: string | null;
  onSelect: (key: string) => void;
  /** True when the 3D map is not shown, so the list is the map and starts open. */
  open: boolean;
};

/**
 * The map as plain nested lists: family, genre, artist, each with minutes. It is in the page for everyone, drawn from the
 * same data as the scene, and every row is a button, so a keyboard or a screen reader reaches all of it.
 */
export function MapList({ model, monthLabel, selectedKey, onSelect, open }: Props) {
  const row = (key: string, name: string, minutes: number, nameClass?: string) => (
    <button type="button" className={rows.row} aria-current={selectedKey === key ? "true" : undefined} onClick={() => onSelect(key)}>
      <span className={nameClass ? `${rows.name} ${nameClass}` : rows.name}>{name}</span>
      <span className={rows.minutes}>{formatMinutes(minutes)}</span>
    </button>
  );
  const artists = (list: ListArtist[]) => (
    <ul className={styles.nest}>
      {list.map((artist) => (
        <li key={artist.key}>{row(artist.key, artist.name, artist.minutes)}</li>
      ))}
    </ul>
  );

  return (
    // The key makes the element new when the list becomes the map, so it opens, and a person's own toggle is not fought.
    <details key={open ? "open" : "closed"} open={open} className={styles.list}>
      <summary className={styles.summary}>
        The map as a list <span className={styles.count}>{model.total} items, {monthLabel}</span>
      </summary>
      {model.families.length === 0 ? (
        <p className={styles.empty}>Nothing was played in this month.</p>
      ) : (
        <ul className={styles.top}>
          {model.families.map((family) => (
            <li key={family.key} className={styles.family}>
              {row(family.key, family.name, family.minutes, styles.familyRow)}
              <ul className={styles.nest}>
                {family.genres.map((genre) => (
                  <li key={genre.key}>
                    {row(genre.key, genre.name, genre.minutes, styles.genreRow)}
                    {artists(genre.artists)}
                  </li>
                ))}
                {family.looseArtists.length > 0 ? (
                  <li>
                    <p className={styles.group}>Not in a genre</p>
                    {artists(family.looseArtists)}
                  </li>
                ) : null}
              </ul>
            </li>
          ))}
        </ul>
      )}
    </details>
  );
}
