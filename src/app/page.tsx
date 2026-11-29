import type { Metadata } from "next";
import { MapView } from "../components/map-view";
import { UnknownMonthError, getMapMonth, loadFamilies } from "../lib/map-data";
import { monthLabel, readMonthParam } from "../lib/map-months";
import type { MapMonth } from "../lib/map-types";
import styles from "./page.module.css";

// The month is read from the address on every request, so the page cannot be built ahead of time.
export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Map | hanna.fm" };

type Props = { searchParams: Promise<{ month?: string | string[] }> };

/**
 * The home page. It draws one month of the map. The month comes from `?month=YYYY-MM`, and no month means the latest.
 * A month the map does not have gives the latest one, with a sentence that says so. The page itself still answers 200.
 */
export default async function HomePage({ searchParams }: Props) {
  const { month: raw } = await searchParams;
  const { month, invalid } = readMonthParam(raw);

  let data: MapMonth;
  let notice: string | null = invalid ? "That is not a month the map knows." : null;
  try {
    data = await getMapMonth(month ?? undefined);
  } catch (error) {
    if (!(error instanceof UnknownMonthError)) throw error;
    data = await getMapMonth();
    notice = "The map has no data for that month.";
  }
  if (notice) notice = `${notice} Showing ${monthLabel(data.month)}.`;
  const families = await loadFamilies();

  return (
    <main id="content" tabIndex={-1} className={styles.page}>
      <h1>Map</h1>
      <p className={styles.lede}>What one listener plays, grouped by genre family. A bigger dot is more minutes in the month.</p>
      <MapView data={data} families={families} notice={notice} />
    </main>
  );
}
