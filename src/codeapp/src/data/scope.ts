import { useMemo } from "react";
import { useInsights, useTopics } from "./loaders";
import { applyFilters, useFilters } from "./filters";
import { lastYear, previous, within } from "./analytics";

/**
 * Everything a page needs for the current global filters:
 * `all` = insights matching non-period filters (full history), `cur` = current period, `prev` / `ly` = comparison periods.
 */
export function useScope() {
  const insights = useInsights();
  const topics = useTopics();
  const f = useFilters();
  const data = useMemo(() => {
    if (!insights.data || !topics.data) return null;
    const all = applyFilters(insights.data, f.filters, topics.data);
    const period = f.filters.period;
    return {
      all,
      cur: within(all, period),
      prev: within(all, previous(period)),
      ly: within(all, lastYear(period)),
      period,
      topics: topics.data,
      unfilteredCount: insights.data.length,
    };
  }, [insights.data, topics.data, f.filters]);
  return { ...f, data, error: insights.error ?? topics.error, loading: insights.isLoading || topics.isLoading };
}

/** Drop-in for useInsights() that applies the global (non-period) filters. */
export function useFilteredInsights() {
  const insights = useInsights();
  const topics = useTopics();
  const { filters } = useFilters();
  const data = useMemo(() => (insights.data && topics.data ? applyFilters(insights.data, filters, topics.data) : undefined), [insights.data, topics.data, filters]);
  return { ...insights, data };
}
