import { useFilters, RANGES } from "../data/filters";

export { RANGES };

/** Period from the global filter bar (?range=30d). */
export function usePeriod() {
  const { filters, set, rangeLabel } = useFilters();
  return {
    range: { key: filters.rangeKey, label: rangeLabel, days: RANGES.find((r) => r.key === filters.rangeKey)?.days ?? Math.round((filters.period.to.getTime() - filters.period.from.getTime()) / 86_400_000) },
    period: filters.period,
    setRange: (k: string) => set("range", k),
  };
}
