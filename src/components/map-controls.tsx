"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition, type MouseEvent } from "react";
import { draftIsLive, markSent, moveDraft, needsRequest, type Draft } from "../lib/map-draft";
import { monthHref, monthIndex, monthLabel, stepTarget } from "../lib/map-months";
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
 * At the first or the last month a link stays in the page with `aria-disabled`, so keyboard focus is not lost when a person
 * steps onto an end. The slider shows the month at once and asks for the data once the hand rests.
 */
export function MapControls({ months, month, rotation }: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  // The draft as the timer needs it: the state of the moment the hand rested, not of the render that set the timer.
  const draftNow = useRef<Draft | null>(null);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  // The draft ends when the month on screen is the one it aimed at and nothing is on its way, or came from somewhere else.
  // An earlier request that lands first leaves it alone.
  const live = draft && draftIsLive(months, draft, month, pending) ? draft : null;
  if (draft && !live) setDraft(null);

  const current = Math.max(0, monthIndex(months, month));
  const shown = live ? live.index : current;
  const shownMonth = months[shown] ?? month;

  const previous = stepTarget(months, month, -1);
  const next = stepTarget(months, month, 1);

  const move = (index: number) => {
    const next = moveDraft(live, month, index);
    draftNow.current = next;
    setDraft(next);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const target = months[index];
      if (!target || !needsRequest(draftNow.current, month, target)) return;
      if (draftNow.current) {
        draftNow.current = markSent(draftNow.current, target);
        setDraft(draftNow.current);
      }
      startTransition(() => router.replace(monthHref(months, target), { scroll: false }));
    }, COMMIT_DELAY_MS);
  };

  // A link that is switched off does nothing. A live one drops a drag that is waiting, so the link wins.
  const step = (disabled: boolean) => (event: MouseEvent) => {
    if (disabled) {
      event.preventDefault();
      return;
    }
    if (timer.current) clearTimeout(timer.current);
    draftNow.current = null;
    setDraft(null);
  };

  const stepLink = (rel: "prev" | "next", target: { href: string; disabled: boolean }, label: string, arrow: string, endNote: string) => (
    <Link
      rel={rel}
      prefetch={false}
      replace
      scroll={false}
      href={target.href}
      className={`${styles.step} ${target.disabled ? styles.stepOff : styles.stepLink}`}
      aria-label={target.disabled ? `${label} (${endNote})` : label}
      aria-disabled={target.disabled ? "true" : undefined}
      onClick={step(target.disabled)}
    >
      <span aria-hidden="true">{arrow}</span>
    </Link>
  );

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
        {stepLink("prev", previous, "Previous month", "←", "first month")}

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

        {stepLink("next", next, "Next month", "→", "latest month")}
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
