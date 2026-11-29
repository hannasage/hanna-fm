/**
 * Where focus goes after a choice. A choice made in the panel, or from the list when the list stands in for the map, must
 * bring focus to the panel heading, because the control used is replaced or gives no other sign of change.
 *  - "after": the choice is new, so move focus once the panel has redrawn.
 *  - "now": the same dot was chosen again, nothing will redraw, so move focus at once.
 *  - "none": leave focus where it is.
 */
export type FocusPlan = "none" | "after" | "now";

export function focusPlan(toPanel: boolean, key: string, current: string | null): FocusPlan {
  if (!toPanel) return "none";
  return key === current ? "now" : "after";
}
