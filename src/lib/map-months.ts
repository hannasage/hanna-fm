const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

const MONTH_KEY = /^\d{4}-(0[1-9]|1[0-2])$/;

/** True for text of the form `YYYY-MM` with a month from 01 to 12. */
export function isMonthKey(value: unknown): value is string {
  return typeof value === "string" && MONTH_KEY.test(value);
}

/** `2026-03` reads "March 2026". Text that is not a month key comes back unchanged. */
export function monthLabel(month: string): string {
  if (!isMonthKey(month)) return month;
  const name = MONTH_NAMES[Number(month.slice(5, 7)) - 1];
  return `${name} ${month.slice(0, 4)}`;
}

export function monthIndex(months: readonly string[], month: string): number {
  return months.indexOf(month);
}

/**
 * The month `delta` places from `current`, held inside the list, so the first and the last month are the stops.
 * A step that is not a whole number counts as no step. A current month that is not in the list counts as the latest.
 * Returns null when the list is empty.
 */
export function stepMonth(months: readonly string[], current: string, delta: number): string | null {
  if (months.length === 0) return null;
  const known = monthIndex(months, current);
  const from = known === -1 ? months.length - 1 : known;
  const step = Number.isInteger(delta) ? delta : 0;
  const to = Math.min(months.length - 1, Math.max(0, from + step));
  return months[to] ?? null;
}

/** What the address asked for. A month key is returned. Anything else, or a repeated parameter, is flagged. */
export function readMonthParam(raw: string | string[] | undefined): { month: string | null; invalid: boolean } {
  if (raw === undefined) return { month: null, invalid: false };
  if (typeof raw === "string" && isMonthKey(raw)) return { month: raw, invalid: false };
  return { month: null, invalid: true };
}

/** The address of a month's map. The latest month is the plain home page, and so is a list with no months. */
export function monthHref(months: readonly string[], month: string): string {
  const latest = months[months.length - 1];
  return latest === undefined || month === latest ? "/" : `/?month=${month}`;
}

/**
 * Where a Previous or Next control points, and whether it is switched off. At the first or the last month the control
 * stays in the page, so keyboard focus is not lost when a person steps onto an end. It points at the month it is on.
 */
export function stepTarget(months: readonly string[], month: string, delta: number): { href: string; disabled: boolean } {
  const target = stepMonth(months, month, delta);
  if (target === null) return { href: "/", disabled: true };
  return { href: monthHref(months, target), disabled: target === month };
}
