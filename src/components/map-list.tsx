"use client";

import { memo, useState, useSyncExternalStore } from "react";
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

type RowProps = { rowKey: string; name: string; minutes: number; selected: boolean; nameClass?: string; onSelect: (key: string) => void };

/** One row. It is memoised, so choosing a dot redraws the two rows that changed and not the other two thousand. */
const ListRow = memo(function ListRow({ rowKey, name, minutes, selected, nameClass, onSelect }: RowProps) {
  return (
    <button type="button" className={rows.row} aria-current={selected ? "true" : undefined} onClick={() => onSelect(rowKey)}>
      <span className={nameClass ? `${rows.name} ${nameClass}` : rows.name}>{name}</span>
      <span className={rows.minutes}>{formatMinutes(minutes)}</span>
    </button>
  );
});

const never = () => () => {};

/**
 * The map as plain nested lists: family, genre, artist, each with minutes. It is in the page for everyone, drawn from the
 * same data as the scene, and every row is a button, so a keyboard or a screen reader reaches all of it.
 */
export const MapList = memo(function MapList({ model, monthLabel, selectedKey, onSelect, open }: Props) {
  // The rows are in the server's page for everyone. Once the page is live they are drawn only while the list is open.
  const hydrated = useSyncExternalStore(never, () => true, () => false);
  const [opened, setOpened] = useState(false);
  const showRows = !hydrated || open || opened;

  const row = (key: string, name: string, minutes: number, nameClass?: string) => (
    <ListRow rowKey={key} name={name} minutes={minutes} selected={selectedKey === key} nameClass={nameClass} onSelect={onSelect} />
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
    <details key={open ? "open" : "closed"} open={open} className={styles.list} onToggle={(event) => setOpened(event.currentTarget.open)}>
      <summary className={styles.summary}>
        The map as a list <span className={styles.count}>{model.total} items, {monthLabel}</span>
      </summary>
      {open && showRows ? (
        <a className={styles.skip} href="#map-panel-title">
          Skip the list
        </a>
      ) : null}
      {!showRows ? null : model.families.length === 0 ? (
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
});
