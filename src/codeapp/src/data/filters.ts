import { useMemo } from "react";
import { useSearchParams } from "react-router";
import { DAY, previous, topLevelOf } from "./analytics";
import type { InsightRow, Period, TopicRow } from "./types";
import { CHANNEL_VALUES } from "./loaders";

/**
 * Global filters. They live in the URL (so every view is shareable) and apply across all pages:
 *   ?range=30d&channel=Email,Chat&topic=<id>,<id>&city=Leeds&ctype=Consumer&sentiment=negative&repeat=1
 */
export const RANGES = [
  { key: "7d", label: "Last 7 days", days: 7 },
  { key: "30d", label: "Last 30 days", days: 30 },
  { key: "90d", label: "Last 90 days", days: 90 },
  { key: "180d", label: "Last 6 months", days: 180 },
  { key: "365d", label: "Last 12 months", days: 365 },
] as const;

export interface Filters {
  rangeKey: string;
  period: Period;
  channels: string[];
  topics: string[];
  cities: string[];
  customerTypes: string[];
  sentiment?: "negative" | "neutral" | "positive";
  repeatOnly: boolean;
  compare: "previous" | "lastYear";
}

const list = (v: string | null) => (v ? v.split(",").map((s) => { try { return decodeURIComponent(s); } catch { return s; } }).filter(Boolean) : []);

export function useFilters() {
  const [params, setParams] = useSearchParams();
  const filters = useMemo<Filters>(() => {
    const s = params.get("sentiment");
    const customFrom = params.get("from");
    const customTo = params.get("to");
    const from = Date.parse(customFrom ?? "");
    const to = Date.parse(customTo ?? "") + DAY;
    const isCustom = params.get("range") === "custom" && to > from && to - from <= 800 * DAY;
    const end = Math.floor(new Date().getTime() / DAY) * DAY + DAY;
    const range = RANGES.find((r) => r.key === params.get("range")) ?? RANGES[1];
    return {
      rangeKey: isCustom ? "custom" : range.key,
      period: isCustom
        ? { from: new Date(from), to: new Date(to) }
        : { from: new Date(end - range.days * DAY), to: new Date(end) },
      channels: list(params.get("channel")),
      topics: list(params.get("topic")),
      cities: list(params.get("city")),
      customerTypes: list(params.get("ctype")),
      sentiment: s === "negative" || s === "neutral" || s === "positive" ? s : undefined,
      repeatOnly: params.get("repeat") === "1",
      compare: params.get("cmp") === "ly" ? "lastYear" : "previous",
    };
  }, [params]);

  const set = (key: string, value: string | string[] | undefined) =>
    setParams((p) => {
      const v = Array.isArray(value) ? value.map(encodeURIComponent).join(",") : value;
      if (v) p.set(key, v);
      else p.delete(key);
      return p;
    });

  const clear = () =>
    setParams((p) => {
      for (const k of ["channel", "topic", "city", "ctype", "sentiment", "repeat"]) p.delete(k);
      return p;
    });

  const activeCount = filters.channels.length + filters.topics.length + filters.cities.length + filters.customerTypes.length + (filters.sentiment ? 1 : 0) + (filters.repeatOnly ? 1 : 0);
  const setCustom = (from: string, to: string) =>
    setParams((p) => {
      p.set("range", "custom");
      p.set("from", from);
      p.set("to", to);
      return p;
    });
  const rangeLabel =
    filters.rangeKey === "custom"
      ? `${filters.period.from.toLocaleDateString(undefined, {timeZone:"UTC"})} – ${new Date(filters.period.to.getTime() - 86_400_000).toLocaleDateString(undefined, {timeZone:"UTC"})}`
      : RANGES.find((r) => r.key === filters.rangeKey)!.label;
  return { filters, set, setCustom, clear, activeCount, rangeLabel };
}

/** Applies every filter except the period (so comparisons can reuse it). Topic filters include subtopics. */
export function applyFilters(rows: InsightRow[], f: Filters, topics?: Map<string, TopicRow>): InsightRow[] {
  const topicSet = new Set(f.topics);
  return rows.filter(
    (r) =>
      (!f.channels.length || f.channels.includes(r.channel)) &&
      (!topicSet.size || (!r.topicId && topicSet.has("unclassified")) || (r.topicId && (topicSet.has(r.topicId) || (topics && topicSet.has(topLevelOf(r.topicId, topics) ?? ""))))) &&
      (!f.cities.length || (r.city && f.cities.includes(r.city))) &&
      (!f.customerTypes.length || (r.customerType && f.customerTypes.includes(r.customerType))) &&
      (!f.sentiment ||
        (r.sentiment !== undefined &&
          (f.sentiment === "negative" ? r.sentiment <= -0.15 : f.sentiment === "positive" ? r.sentiment >= 0.15 : Math.abs(r.sentiment) < 0.15))) &&
      (!f.repeatOnly || r.isRepeat),
  );
}

/** Filters serialised for the server APIs (Ask Vox, explanations). */
export function filtersJson(f: Filters, period: Period = f.period) {
  return JSON.stringify({
    from: period.from.toISOString(),
    to: period.to.toISOString(),
    channels: f.channels.map((c) => CHANNEL_VALUES[c]).filter((v) => v !== undefined),
    topicIds: f.topics,
    cities: f.cities,
    customerTypes: f.customerTypes,
    sentiment: f.sentiment,
    repeatOnly: f.repeatOnly,
  });
}

export { previous };
