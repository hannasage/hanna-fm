/**
 * The slider's own position while a drag is under way. The page asks for a month a moment after the hand rests, and an
 * earlier request can land while the thumb is already aimed at a later month. The draft therefore ends only when the month
 * on screen is the one it aims at, or when the month changed to one the slider never asked for (Back, or a Next link).
 */
export type Draft = {
  /** The index in the month list the thumb is on. */
  index: number;
  /** The month that was on screen when the drag began. */
  base: string;
  /** The months the slider has already asked the server for. */
  sent: string[];
};

/** A drag to `index`. A drag that is already under way keeps its first base and its record of requests. */
export function moveDraft(previous: Draft | null, month: string, index: number): Draft {
  return { index, base: previous?.base ?? month, sent: previous?.sent ?? [] };
}

/** Records that the slider asked for `month`. */
export function markSent(draft: Draft, month: string): Draft {
  return draft.sent.includes(month) ? draft : { ...draft, sent: [...draft.sent, month] };
}

/** True while the thumb should show the draft rather than the month on screen. */
export function draftIsLive(months: readonly string[], draft: Draft, month: string): boolean {
  const aim = months[draft.index];
  if (aim === undefined || aim === month) return false;
  return month === draft.base || draft.sent.includes(month);
}
