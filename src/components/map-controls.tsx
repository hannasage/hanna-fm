"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { monthHref, monthIndex, monthLabel, stepMonth } from "../lib/map-months";
import styles from "./map-controls.module.css";

type Props = {
  months: readonly string[];
  month: string;
  /** Present when the map can turn by itself: the button that stops and starts it. */
  rotation: { on: boolean; toggle: () => void } | null;
};

/** How long the slider waits after the last move before it asks for the month. A drag passes many months on the way. */
const COMMIT_DELAY_MS = 150;

/**
 * The month slider, with a Previous and a Next link on either side. The links work with no script.
 * The slider is the only way to jump. It shows the month at once and asks for the data once the hand rests.
 */
export function MapControls({ months, month, rotation }: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // The slider's own position while a drag is under way. It counts only for the month it was made on.
  const [draft, setDraft] = useState<{ from: string; index: number } | null>(null);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const current = Math.max(0, monthIndex(months, month));
  const shown = draft && draft.from === month ? draft.index : current;
  const shownMonth = months[shown] ?? month;

  const previous = stepMonth(months, month, -1);
  const next = stepMonth(months, month, 1);
  const atFirst = previous === month;
  const atLast = next === month;

  const move = (index: number) => {
    setDraft({ from: month, index });
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const target = months[index];
      if (target && target !== month) startTransition(() => router.replace(monthHref(months, target), { scroll: false }));
    }, COMMIT_DELAY_MS);
  };

  return (
    <div className={styles.controls}>
      <div className={styles.head}>
        <label htmlFor="map-month" className={styles.label}>
          Month
        </label>
        <output htmlFor="map-month" className={styles.value}>
          {monthLabel(shownMonth)}
        </output>
      </div>

      <div className={styles.row}>
        {atFirst ? (
          <span className={`${styles.step} ${styles.stepOff}`}>
            <span aria-hidden="true">&larr;</span>
            <span className={styles.sr}>Previous month (first month)</span>
          </span>
        ) : (
          <Link
            rel="prev"
            prefetch={false}
            replace
            scroll={false}
            className={`${styles.step} ${styles.stepLink}`}
            href={monthHref(months, previous ?? month)}
            aria-label="Previous month"
          >
            <span aria-hidden="true">&larr;</span>
          </Link>
        )}

        <input
          id="map-month"
          type="range"
          className={styles.slider}
          min={0}
          max={Math.max(0, months.length - 1)}
          step={1}
          value={shown}
          aria-valuetext={monthLabel(shownMonth)}
          onChange={(event) => move(Number(event.currentTarget.value))}
        />

        {atLast ? (
          <span className={`${styles.step} ${styles.stepOff}`}>
            <span aria-hidden="true">&rarr;</span>
            <span className={styles.sr}>Next month (latest month)</span>
          </span>
        ) : (
          <Link
            rel="next"
            prefetch={false}
            replace
            scroll={false}
            className={`${styles.step} ${styles.stepLink}`}
            href={monthHref(months, next ?? month)}
            aria-label="Next month"
          >
            <span aria-hidden="true">&rarr;</span>
          </Link>
        )}
      </div>
      {rotation ? (
        <button type="button" className={styles.rotate} aria-pressed={rotation.on} onClick={rotation.toggle}>
          Turn slowly
        </button>
      ) : null}
      <p role="status" className={styles.sr}>
        {pending ? `Loading ${monthLabel(shownMonth)}` : ""}
      </p>
    </div>
  );
}
