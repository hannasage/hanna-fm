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

/**
 * True while the thumb should show the draft rather than the month on screen.
 * `navigating` is true while a month request is still on its way. If the thumb has come back to the month on screen after
 * a request was sent, that request would land later and move the page, so the draft holds until the last request lands.
 */
export function draftIsLive(months: readonly string[], draft: Draft, month: string, navigating: boolean): boolean {
  const aim = months[draft.index];
  if (aim === undefined) return false;
  if (aim === month) return navigating && draft.sent.length > 0;
  return month === draft.base || draft.sent.includes(month);
}

/**
 * Whether the slider must ask the server for `target`. It must when `target` is not the month on screen, and also when it is
 * but an earlier request was sent: that request is on its way and would otherwise land last.
 */
export function needsRequest(draft: Draft | null, month: string, target: string): boolean {
  return target !== month || (draft?.sent.length ?? 0) > 0;
}
