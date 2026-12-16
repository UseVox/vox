import type { InsightRow, Period, SignalRow, TopicRow } from "./types";

/**
 * Client-side analytics over Conversation Insights.
 * v0: computed from insight rows in the browser (fine for tens of thousands of rows).
 * The rollup tables (vox_metricdaily etc.) replace the heavy parts for large tenants.
 */

export const DAY = 86_400_000;

export function periodDays(p: Period) {
  return Math.max(1, Math.round((p.to.getTime() - p.from.getTime()) / DAY));
}

export function lastNDays(n: number, now = new Date()): Period {
  const to = new Date(now);
  return { from: new Date(to.getTime() - n * DAY), to };
}

export function previous(p: Period): Period {
  const len = p.to.getTime() - p.from.getTime();
  return { from: new Date(p.from.getTime() - len), to: new Date(p.from) };
}

export function lastYear(p: Period): Period {
  const shift = (d: Date) => {
    const x = new Date(d);
    x.setFullYear(x.getFullYear() - 1);
    return x;
  };
  return { from: shift(p.from), to: shift(p.to) };
}

export const within = (rows: InsightRow[], p: Period) => rows.filter((r) => r.startedOn >= p.from && r.startedOn < p.to);

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : undefined);

export interface Kpis {
  conversations: number;
  customers: number;
  avgSentiment?: number;
  negativeShare: number;
  repeatRate: number;
  avgEffort?: number;
  highChurnRisk: number;
}

export function kpis(rows: InsightRow[]): Kpis {
  const analysed = rows.filter((r) => r.sentiment !== undefined);
  const customers = new Set(rows.map((r) => r.contactId ?? r.accountId).filter(Boolean)).size;
  return {
    conversations: rows.length,
    customers,
    avgSentiment: avg(analysed.map((r) => r.sentiment!)),
    negativeShare: analysed.length ? analysed.filter((r) => r.sentiment! <= -0.15).length / analysed.length : 0,
    repeatRate: rows.length ? rows.filter((r) => r.isRepeat).length / rows.length : 0,
    avgEffort: avg(rows.filter((r) => r.effort).map((r) => r.effort!)),
    highChurnRisk: rows.filter((r) => (r.churnRisk ?? 0) >= 0.6).length,
  };
}

export function pctChange(current: number, base: number): number | undefined {
  if (!base) return current ? undefined : 0;
  return (current - base) / base;
}

/** Rolls subtopics up to their top-level parent. */
export function topLevelOf(topicId: string | undefined, topics: Map<string, TopicRow>): string | undefined {
  let t = topicId ? topics.get(topicId) : undefined;
  const seen = new Set<string>();
  while (t?.parentId && topics.has(t.parentId) && !seen.has(t.id)) {
    seen.add(t.id);
    t = topics.get(t.parentId);
  }
  return t?.id ?? topicId;
}

export interface TopicStat {
  topicId: string;
  name: string;
  count: number;
  previous: number;
  change?: number;
  share: number;
  avgSentiment?: number;
  repeatRate: number;
  avgDuration?: number;
}

export function topicStats(current: InsightRow[], prev: InsightRow[], topics: Map<string, TopicRow>, rollUp = true): TopicStat[] {
  const key = (r: InsightRow) => (rollUp ? topLevelOf(r.topicId, topics) : r.topicId) ?? "unclassified";
  const group = (rows: InsightRow[]) => {
    const m = new Map<string, InsightRow[]>();
    for (const r of rows) {
      const k = key(r);
      m.set(k, [...(m.get(k) ?? []), r]);
    }
    return m;
  };
  const cur = group(current);
  const pre = group(prev);
  return [...cur.entries()]
    .map(([id, rows]) => {
      const p = pre.get(id)?.length ?? 0;
      return {
        topicId: id,
        name: topics.get(id)?.name ?? "Unclassified",
        count: rows.length,
        previous: p,
        change: pctChange(rows.length, p),
        share: current.length ? rows.length / current.length : 0,
        avgSentiment: avg(rows.filter((r) => r.sentiment !== undefined).map((r) => r.sentiment!)),
        repeatRate: rows.filter((r) => r.isRepeat).length / rows.length,
        avgDuration: avg(rows.filter((r) => r.durationSeconds).map((r) => r.durationSeconds!)),
      };
    })
    .sort((a, b) => b.count - a.count);
}

export interface SeriesPoint {
  date: string; // yyyy-mm-dd
  [series: string]: number | string;
}

/** Daily counts split by a key (e.g. channel). Fills missing days with zeros. */
export function dailySeries(rows: InsightRow[], p: Period, by: (r: InsightRow) => string): { points: SeriesPoint[]; series: string[] } {
  const series = new Set<string>();
  const byDay = new Map<string, Map<string, number>>();
  for (const r of rows) {
    const d = r.startedOn.toISOString().slice(0, 10);
    const k = by(r);
    series.add(k);
    const m = byDay.get(d) ?? new Map();
    m.set(k, (m.get(k) ?? 0) + 1);
    byDay.set(d, m);
  }
  const points: SeriesPoint[] = [];
  for (let t = startOfDay(p.from).getTime(); t < p.to.getTime(); t += DAY) {
    const d = new Date(t).toISOString().slice(0, 10);
    const point: SeriesPoint = { date: d };
    for (const s of series) point[s] = byDay.get(d)?.get(s) ?? 0;
    points.push(point);
  }
  return { points, series: [...series].sort() };
}

function startOfDay(d: Date) {
  const x = new Date(d);
  x.setUTCHours(0, 0, 0, 0);
  return x;
}

/** Phrases that carry no meaning on their own (amounts, numbers, dates). */
export const isNoisePhrase = (p: string) => /^[£$€]?\s?\d+([.,:/-]\d+)*\s?(%|mbps|gb|days?|weeks?|pm|am)?$/i.test(p.trim());

export function phraseCounts(rows: InsightRow[], limit = 60): { text: string; value: number }[] {
  const m = new Map<string, number>();
  for (const r of rows) for (const p of r.keyPhrases) if (!isNoisePhrase(p)) m.set(p, (m.get(p) ?? 0) + 1);
  return [...m.entries()]
    .map(([text, value]) => ({ text, value }))
    .sort((a, b) => b.value - a.value)
    .slice(0, limit);
}

export interface SegmentStat {
  value: string;
  conversations: number;
  customers: number;
  base?: number; // customers in segment (denominator)
  rate?: number; // conversations per 100 customers
  index?: number; // rate vs overall rate (1 = average)
  avgSentiment?: number;
  topTopic?: string;
}

export function segmentStats(
  rows: InsightRow[],
  by: (r: InsightRow) => string | undefined,
  base: Map<string, number> | undefined,
  topics: Map<string, TopicRow>,
): SegmentStat[] {
  const m = new Map<string, InsightRow[]>();
  for (const r of rows) {
    const v = by(r);
    if (!v) continue;
    m.set(v, [...(m.get(v) ?? []), r]);
  }
  const totalBase = base ? [...base.values()].reduce((a, b) => a + b, 0) : 0;
  const overallRate = totalBase ? (rows.length / totalBase) * 100 : undefined;
  return [...m.entries()]
    .map(([value, rs]) => {
      const b = base?.get(value);
      const rate = b ? (rs.length / b) * 100 : undefined;
      const tc = new Map<string, number>();
      for (const r of rs) {
        const t = topLevelOf(r.topicId, topics);
        if (t) tc.set(t, (tc.get(t) ?? 0) + 1);
      }
      const top = [...tc.entries()].sort((a, b2) => b2[1] - a[1])[0];
      return {
        value,
        conversations: rs.length,
        customers: new Set(rs.map((r) => r.contactId ?? r.accountId).filter(Boolean)).size,
        base: b,
        rate,
        index: rate !== undefined && overallRate ? rate / overallRate : undefined,
        avgSentiment: avg(rs.filter((r) => r.sentiment !== undefined).map((r) => r.sentiment!)),
        topTopic: top ? topics.get(top[0])?.name : undefined,
      };
    })
    .sort((a, b) => b.conversations - a.conversations);
}

export interface FrictionStat {
  name: string;
  occurrences: number;
  customers: number;
  topics: string[];
  quotes: string[];
  insightIds: string[];
}

/** Groups friction signals by similar meaning (stemmed word overlap) and ranks by breadth (distinct customers affected). */
export function frictionStats(signals: SignalRow[], insights: Map<string, InsightRow>, topics: Map<string, TopicRow>): FrictionStat[] {
  const groups: { stems: Set<string>; signals: SignalRow[] }[] = [];
  for (const s of signals) {
    if (s.type !== "Friction") continue;
    const stems = stemSet(s.name);
    if (!stems.size) continue;
    const g = groups.find((x) => similar(x.stems, stems));
    if (g) g.signals.push(s);
    else groups.push({ stems, signals: [s] });
  }
  return groups
    .map(({ signals: ss }) => {
      const rows = ss.map((s) => insights.get(s.insightId)).filter(Boolean) as InsightRow[];
      // Label: the most common original wording in the group.
      const counts = new Map<string, number>();
      for (const s of ss) counts.set(s.name, (counts.get(s.name) ?? 0) + 1);
      const name = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].length - b[0].length)[0][0];
      return {
        name,
        occurrences: ss.length,
        customers: new Set(rows.map((r) => r.contactId ?? r.accountId ?? r.id)).size,
        topics: [...new Set(rows.map((r) => topics.get(topLevelOf(r.topicId, topics) ?? "")?.name).filter(Boolean) as string[])],
        quotes: ss.map((s) => s.quote).filter(Boolean).slice(0, 3) as string[],
        insightIds: ss.map((s) => s.insightId),
      };
    })
    .sort((a, b) => b.customers - a.customers || b.occurrences - a.occurrences);
}

const stem = (w: string) => w.replace(/(ing|ed|es|s|ly)$/, "").replace(/(ir|e)$/, "");
export function stemSet(label: string) {
  return new Set(normaliseLabel(label).split(" ").filter((w) => w.length > 2).map(stem));
}
/** Two labels are the same friction when their stemmed words overlap strongly (or one contains the other). */
export function similar(a: Set<string>, b: Set<string>) {
  let inter = 0;
  for (const x of a) if (b.has(x)) inter++;
  const union = a.size + b.size - inter;
  return inter / union >= 0.6 || (inter >= 3 && inter >= Math.min(a.size, b.size));
}

export function normaliseLabel(s: string) {
  return s
    .toLowerCase()
    .replace(/['"’]/g, "")
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\b(the|a|an|is|are|too|very|not|no)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// ───────────── Insights engine (v0) ─────────────

export interface InsightCard {
  id: string;
  headline: string;
  detail: string;
  kind: "spike" | "drop" | "yoy" | "segment" | "sentiment";
  magnitude: number;
  score: number;
  link: string;
}

/**
 * Scans topic × comparison (previous period, same period last year) and segment over-indexing,
 * keeps statistically meaningful changes (minimum volume + Poisson-style z-score), and ranks them.
 */
export function insightCards(rows: InsightRow[], period: Period, topics: Map<string, TopicRow>, cityBase?: Map<string, number>): InsightCard[] {
  const cards: InsightCard[] = [];
  const cur = within(rows, period);
  const prev = within(rows, previous(period));
  const ly = within(rows, lastYear(period));
  const days = periodDays(period);

  const z = (c: number, b: number) => (c - b) / Math.sqrt(Math.max(b, 1));
  const fmtPct = (x: number) => `${x >= 0 ? "+" : ""}${Math.round(x * 100)}%`;

  // Only compare against windows the data fully covers (e.g. history starts mid-way through last year after a partial backfill).
  const historyStart = rows.reduce((min, r) => (r.startedOn < min ? r.startedOn : min), new Date(8.64e15));
  const covered = (p: Period) => historyStart <= p.from;
  const comparisons: [string, InsightRow[], "spike" | "yoy"][] = [];
  if (covered(previous(period))) comparisons.push(["the previous " + days + " days", prev, "spike"]);
  // Year-on-year only makes sense when the period is clearly shorter than a year (otherwise it equals "previous period").
  if (days <= 120 && covered(lastYear(period))) comparisons.push(["the same period last year", ly, "yoy"]);
  for (const [label, baseRows, kind] of comparisons) {
    if (!baseRows.length) continue;
    for (const s of topicStats(cur, baseRows, topics)) {
      const zs = z(s.count, s.previous);
      if (s.count < 8 || Math.abs(zs) < 2.5 || s.change === undefined) continue;
      const up = s.count > s.previous;
      cards.push({
        id: `${kind}-${s.topicId}`,
        kind: up ? kind : "drop",
        headline: `${s.name}: ${fmtPct(s.change)} conversations vs ${label}`,
        detail: `${s.count} conversations in the last ${days} days, compared with ${s.previous}.${s.avgSentiment !== undefined ? ` Average sentiment ${s.avgSentiment.toFixed(2)}.` : ""}`,
        magnitude: s.change,
        score: Math.abs(zs) * (up ? 1.2 : 0.8) * (kind === "yoy" ? 0.9 : 1),
        link: `/topics/${s.topicId}`,
      });
    }
  }

  if (cityBase && cityBase.size) {
    for (const seg of segmentStats(cur, (r) => r.city, cityBase, topics)) {
      if (!seg.index || seg.conversations < 10 || seg.index < 1.5) continue;
      cards.push({
        id: `segment-city-${seg.value}`,
        kind: "segment",
        headline: `Customers in ${seg.value} are contacting you ${seg.index.toFixed(1)}× more than average`,
        detail: `${seg.conversations} conversations from ${seg.customers} customers${seg.topTopic ? `, most often about ${seg.topTopic}` : ""}.`,
        magnitude: seg.index - 1,
        score: (seg.index - 1) * Math.sqrt(seg.conversations) * 0.8,
        link: `/customers?city=${encodeURIComponent(seg.value)}`,
      });
    }
  }

  // Topic × city over-indexing: a city's contact rate about one topic vs the overall rate for that topic.
  if (cityBase && cityBase.size) {
    const totalBase = [...cityBase.values()].reduce((a, b) => a + b, 0);
    const byTopic = new Map<string, InsightRow[]>();
    for (const r of cur) {
      const t = topLevelOf(r.topicId, topics);
      if (t) byTopic.set(t, [...(byTopic.get(t) ?? []), r]);
    }
    for (const [topicId, rs] of byTopic) {
      if (rs.length < 15) continue;
      const overall = rs.length / totalBase;
      const byCity = new Map<string, number>();
      for (const r of rs) if (r.city) byCity.set(r.city, (byCity.get(r.city) ?? 0) + 1);
      for (const [city, n] of byCity) {
        const b = cityBase.get(city);
        if (!b || n < 6) continue;
        const index = n / b / overall;
        const expected = overall * b;
        if (index < 1.8 || z(n, expected) < 2.5) continue;
        const name = topics.get(topicId)?.name ?? "this topic";
        cards.push({
          id: `segment-city-topic-${city}-${topicId}`,
          kind: "segment",
          headline: `Customers in ${city} contact you about ${name} ${index.toFixed(1)}× more than average`,
          detail: `${n} conversations about ${name} from ${city} in the last ${days} days; about ${expected.toFixed(0)} would be expected for a city of its size.`,
          magnitude: index - 1,
          score: z(n, expected) * 1.1,
          link: `/customers?city=${encodeURIComponent(city)}&topic=${topicId}`,
        });
      }
    }
  }

  // Sentiment shifts per topic
  for (const s of topicStats(cur, prev, topics)) {
    const p = topicStats(prev, [], topics).find((x) => x.topicId === s.topicId);
    if (!p || s.avgSentiment === undefined || p.avgSentiment === undefined || s.count < 10) continue;
    const delta = s.avgSentiment - p.avgSentiment;
    if (delta > -0.2) continue;
    cards.push({
      id: `sentiment-${s.topicId}`,
      kind: "sentiment",
      headline: `Sentiment about ${s.name} has fallen (${p.avgSentiment.toFixed(2)} → ${s.avgSentiment.toFixed(2)})`,
      detail: `Based on ${s.count} conversations in the last ${days} days.`,
      magnitude: delta,
      score: Math.abs(delta) * 6,
      link: `/topics/${s.topicId}`,
    });
  }

  // One card per subject (topic or segment): keep the strongest.
  const best = new Map<string, InsightCard>();
  for (const c of cards.sort((a, b) => b.score - a.score)) {
    const subject = c.link;
    if (!best.has(subject)) best.set(subject, c);
  }
  return [...best.values()].slice(0, 8);
}

/** Phrases over-represented in `cur` relative to `prev` (lift, smoothed). Surfaces what is *driving* change, not just what is common. */
export function driverPhrases(cur: InsightRow[], prev: InsightRow[], limit = 40): { text: string; value: number }[] {
  const count = (rows: InsightRow[]) => {
    const m = new Map<string, number>();
    for (const r of rows) for (const p of new Set(r.keyPhrases)) if (!isNoisePhrase(p)) m.set(p, (m.get(p) ?? 0) + 1);
    return m;
  };
  const c = count(cur);
  const p = count(prev);
  const ratio = cur.length / Math.max(prev.length, 1);
  return [...c.entries()]
    .filter(([, n]) => n >= 2)
    .map(([text, n]) => ({ text, value: Math.round(((n + 1) / ((p.get(text) ?? 0) * ratio + 1)) * 10) / 10 }))
    .filter((x) => x.value > 1.3)
    .sort((a, b) => b.value - a.value)
    .slice(0, limit);
}

// ───────────── Dashboard helpers ─────────────

export interface ChangeStat extends TopicStat {
  expected: number;
}

/**
 * Topic volume vs "expected": the average of the previous up-to-4 equal-length periods that the data fully covers.
 * More robust than a single previous period.
 */
export function topicChanges(all: InsightRow[], period: Period, topics: Map<string, TopicRow>): ChangeStat[] {
  const len = period.to.getTime() - period.from.getTime();
  const historyStart = all.reduce((min, r) => (r.startedOn < min ? r.startedOn : min), new Date(8.64e15));
  const baselines: InsightRow[][] = [];
  for (let k = 1; k <= 4; k++) {
    const p = { from: new Date(period.from.getTime() - k * len), to: new Date(period.from.getTime() - (k - 1) * len) };
    if (historyStart > p.from) break;
    baselines.push(within(all, p));
  }
  const cur = within(all, period);
  const stats = topicStats(cur, baselines[0] ?? [], topics);
  return stats
    .map((s) => {
      const counts = baselines.map((b) => b.filter((r) => (topLevelOf(r.topicId, topics) ?? "unclassified") === s.topicId).length);
      const expected = counts.length ? counts.reduce((a, b) => a + b, 0) / counts.length : s.count;
      return { ...s, expected, change: expected ? (s.count - expected) / expected : undefined };
    })
    .sort((a, b) => Math.abs(b.count - b.expected) - Math.abs(a.count - a.expected));
}

/** Conversations by weekday (Mon=0) × hour, for a heatmap. */
export function weekdayHour(rows: InsightRow[]): [number, number, number][] {
  const m = new Map<string, number>();
  for (const r of rows) {
    const d = (r.startedOn.getDay() + 6) % 7;
    const h = r.startedOn.getHours();
    m.set(`${d}|${h}`, (m.get(`${d}|${h}`) ?? 0) + 1);
  }
  const out: [number, number, number][] = [];
  for (let d = 0; d < 7; d++) for (let h = 0; h < 24; h++) out.push([h, d, m.get(`${d}|${h}`) ?? 0]);
  return out;
}

/** Long conversations: at least 2× the average duration. */
export function longConversations(rows: InsightRow[]) {
  const withDur = rows.filter((r) => r.durationSeconds);
  const avgDur = withDur.length ? withDur.reduce((a, r) => a + r.durationSeconds!, 0) / withDur.length : 0;
  const long = withDur.filter((r) => r.durationSeconds! >= 2 * avgDur);
  return { avgDur, long, totalLongSeconds: long.reduce((a, r) => a + r.durationSeconds!, 0) };
}

/** Daily sparkline values for a metric. */
export function spark(rows: InsightRow[], period: Period, value: (rs: InsightRow[]) => number | undefined, buckets = 14): (number | null)[] {
  const len = (period.to.getTime() - period.from.getTime()) / buckets;
  const out: (number | null)[] = [];
  for (let i = 0; i < buckets; i++) {
    const from = new Date(period.from.getTime() + i * len);
    const to = new Date(from.getTime() + len);
    const v = value(rows.filter((r) => r.startedOn >= from && r.startedOn < to));
    out.push(v === undefined || Number.isNaN(v) ? null : v);
  }
  return out;
}
