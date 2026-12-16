/**
 * Facts: weighted rows that power every aggregate view. They come from the pre-computed rollup tables
 * (vox_metricdaily / vox_metricdimension), so dashboards scale with the number of topic × channel combinations
 * per day, not with the number of conversations. Raw insights convert to facts (n = 1) when a filter the
 * rollups can't answer is active (sentiment, repeat-only, location + channel).
 */
import type { InsightRow, Period, TopicRow } from "./types";
import { DAY, lastYear, previous, topLevelOf } from "./analytics";

export interface Fact {
  date: Date;
  topicId?: string;
  channel?: string;
  customerType?: string;
  city?: string;
  n: number;
  customers: number; // distinct within the source row (not additive across rows; used as an approximation)
  repeat: number;
  sentSum: number;
  sentCount: number;
  neg: number;
  pos: number;
  effortSum: number;
  effortCount: number;
  churn: number;
  durSum: number;
  durCount: number;
}

export function factFromInsight(r: InsightRow): Fact {
  const s = r.sentiment;
  return {
    date: r.startedOn, topicId: r.topicId, channel: r.channel, customerType: r.customerType, city: r.city, n: 1, customers: 1,
    repeat: r.isRepeat ? 1 : 0, sentSum: s ?? 0, sentCount: s === undefined ? 0 : 1, neg: s !== undefined && s <= -0.15 ? 1 : 0, pos: s !== undefined && s >= 0.15 ? 1 : 0,
    effortSum: r.effort ?? 0, effortCount: r.effort ? 1 : 0, churn: (r.churnRisk ?? 0) >= 0.6 ? 1 : 0, durSum: r.durationSeconds ?? 0, durCount: r.durationSeconds ? 1 : 0,
  };
}

export const inPeriod = (fs: Fact[], p: Period) => fs.filter((f) => f.date >= p.from && f.date < p.to);

export interface Totals {
  n: number;
  customers: number;
  repeatRate: number;
  negativeShare: number;
  positiveShare: number;
  avgSentiment?: number;
  avgEffort?: number;
  churn: number;
  avgDuration?: number;
}

export function totals(fs: Fact[]): Totals {
  let n = 0, customers = 0, repeat = 0, sentSum = 0, sentCount = 0, neg = 0, pos = 0, effortSum = 0, effortCount = 0, churn = 0, durSum = 0, durCount = 0;
  for (const f of fs) {
    n += f.n; customers += f.customers; repeat += f.repeat; sentSum += f.sentSum; sentCount += f.sentCount; neg += f.neg; pos += f.pos;
    effortSum += f.effortSum; effortCount += f.effortCount; churn += f.churn; durSum += f.durSum; durCount += f.durCount;
  }
  return {
    n, customers, repeatRate: n ? repeat / n : 0, negativeShare: sentCount ? neg / sentCount : 0, positiveShare: sentCount ? pos / sentCount : 0,
    avgSentiment: sentCount ? sentSum / sentCount : undefined, avgEffort: effortCount ? effortSum / effortCount : undefined, churn,
    avgDuration: durCount ? durSum / durCount : undefined,
  };
}

export function groupFacts(fs: Fact[], key: (f: Fact) => string | undefined): Map<string, Fact[]> {
  const m = new Map<string, Fact[]>();
  for (const f of fs) {
    const k = key(f);
    if (k === undefined) continue;
    const arr = m.get(k);
    if (arr) arr.push(f);
    else m.set(k, [f]);
  }
  return m;
}

export interface TopicFactStat extends Totals {
  topicId: string;
  name: string;
  previous: number;
  change?: number;
  share: number;
}

export function topicFactStats(cur: Fact[], prev: Fact[], topics: Map<string, TopicRow>, rollUp = true): TopicFactStat[] {
  const key = (f: Fact) => (rollUp ? topLevelOf(f.topicId, topics) : f.topicId) ?? "unclassified";
  const total = totals(cur).n;
  const pg = groupFacts(prev, key);
  return [...groupFacts(cur, key)]
    .map(([id, fs]) => {
      const t = totals(fs);
      const p = totals(pg.get(id) ?? []).n;
      return { ...t, topicId: id, name: topics.get(id)?.name ?? "Unclassified", previous: p, change: p ? (t.n - p) / p : undefined, share: total ? t.n / total : 0 };
    })
    .sort((a, b) => b.n - a.n);
}

/** Daily series of a value per series key, zero-filled. */
export function factSeries(fs: Fact[], p: Period, by: (f: Fact) => string, value: (fs: Fact[]) => number = (x) => totals(x).n) {
  const series = [...new Set(fs.map(by))].sort();
  const byDay = groupFacts(fs, (f) => f.date.toISOString().slice(0, 10));
  const points: Record<string, number | string>[] = [];
  for (let t = Date.UTC(p.from.getUTCFullYear(), p.from.getUTCMonth(), p.from.getUTCDate()); t < p.to.getTime(); t += DAY) {
    const d = new Date(t).toISOString().slice(0, 10);
    const day = byDay.get(d) ?? [];
    const point: Record<string, number | string> = { date: d };
    const g = groupFacts(day, by);
    for (const s of series) point[s] = value(g.get(s) ?? []);
    points.push(point);
  }
  return { points, series };
}

export function factSpark(fs: Fact[], p: Period, value: (fs: Fact[]) => number | undefined, buckets = 14): (number | null)[] {
  const len = (p.to.getTime() - p.from.getTime()) / buckets;
  return [...Array(buckets).keys()].map((i) => {
    const from = new Date(p.from.getTime() + i * len);
    const v = value(fs.filter((f) => f.date >= from && f.date < new Date(from.getTime() + len)));
    return v === undefined || Number.isNaN(v) ? null : v;
  });
}

export interface ChangeFact extends TopicFactStat {
  expected: number;
}

/** Topic volume vs expected (mean of up to 4 previous equal periods fully covered by history). */
export function factChanges(all: Fact[], p: Period, topics: Map<string, TopicRow>, historyStart: Date): ChangeFact[] {
  const len = p.to.getTime() - p.from.getTime();
  const bases: Fact[][] = [];
  for (let k = 1; k <= 4; k++) {
    const bp = { from: new Date(p.from.getTime() - k * len), to: new Date(p.from.getTime() - (k - 1) * len) };
    if (historyStart > bp.from) break;
    bases.push(inPeriod(all, bp));
  }
  const stats = topicFactStats(inPeriod(all, p), bases[0] ?? [], topics);
  return stats
    .map((s) => {
      const counts = bases.map((b) => totals(b.filter((f) => (topLevelOf(f.topicId, topics) ?? "unclassified") === s.topicId)).n);
      const expected = counts.length ? counts.reduce((a, b) => a + b, 0) / counts.length : s.n;
      return { ...s, expected, change: expected ? (s.n - expected) / expected : undefined };
    })
    .sort((a, b) => Math.abs(b.n - b.expected) - Math.abs(a.n - a.expected));
}

/** Preserve the seven largest movements each way in factChanges' absolute-volume order. */
export function topChanges(ranked: ChangeFact[]) {
  let increases = 0, decreases = 0;
  return ranked.filter(({n, expected}) => {
    if (n === expected || n + expected < 4) return false;
    return n > expected ? ++increases <= 7 : ++decreases <= 7;
  });
}

export function changeLabel(actual: number, expected: number) {
  const delta = actual - expected;
  const sign = delta > 0 ? "+" : "−";
  const percentage = expected ? Math.abs(delta / expected) * 100 : undefined;
  const count = Math.abs(delta).toLocaleString("en-GB", { maximumFractionDigits: 2 });
  const rate = percentage === undefined ? "New" : sign + (percentage < 0.1 ? "<0.1" : +percentage.toFixed(1)) + "%";
  return { count: sign + count, rate };
}

export interface SegmentFact extends Totals {
  value: string;
  base?: number;
  rate?: number;
  index?: number;
  topTopic?: string;
}

export function segmentFacts(fs: Fact[], key: (f: Fact) => string | undefined, base: Map<string, number> | undefined, topics: Map<string, TopicRow>): SegmentFact[] {
  const totalBase = base ? [...base.values()].reduce((a, b) => a + b, 0) : 0;
  const overall = totalBase ? (totals(fs).n / totalBase) * 100 : undefined;
  return [...groupFacts(fs, key)]
    .map(([value, g]) => {
      const t = totals(g);
      const b = base?.get(value);
      const rate = b ? (t.n / b) * 100 : undefined;
      const top = topicFactStats(g, [], topics)[0];
      return { ...t, value, base: b, rate, index: rate !== undefined && overall ? rate / overall : undefined, topTopic: top?.name };
    })
    .sort((a, b) => b.n - a.n);
}

// ───────────── Insights engine on facts ─────────────

export interface InsightCardF {
  id: string;
  headline: string;
  detail: string;
  kind: "spike" | "drop" | "yoy" | "segment" | "sentiment";
  magnitude: number;
  score: number;
  link: string;
}

const z = (c: number, b: number) => (c - b) / Math.sqrt(Math.max(b, 1));
const pct = (x: number) => `${x >= 0 ? "+" : ""}${Math.round(x * 100)}%`;

export function factInsightCards(
  all: Fact[], cityFacts: Fact[], p: Period, topics: Map<string, TopicRow>, historyStart: Date, cityBase?: Map<string, number>,
): InsightCardF[] {
  const cards: InsightCardF[] = [];
  const days = Math.max(1, Math.round((p.to.getTime() - p.from.getTime()) / DAY));
  const cur = inPeriod(all, p);
  const covered = (x: Period) => historyStart <= x.from;
  const comps: [string, Period, "spike" | "yoy"][] = [];
  if (covered(previous(p))) comps.push([`the previous ${days} days`, previous(p), "spike"]);
  if (days <= 120 && covered(lastYear(p))) comps.push(["the same period last year", lastYear(p), "yoy"]);

  for (const [label, bp, kind] of comps) {
    for (const s of topicFactStats(cur, inPeriod(all, bp), topics)) {
      const zs = z(s.n, s.previous);
      if (s.n < 8 || Math.abs(zs) < 2.5 || s.change === undefined) continue;
      const up = s.n > s.previous;
      cards.push({
        id: `${kind}-${s.topicId}`, kind: up ? kind : "drop",
        headline: `${s.name}: ${pct(s.change)} conversations vs ${label}`,
        detail: `${s.n} conversations in the last ${days} days, compared with ${s.previous}.${s.avgSentiment !== undefined ? ` Average sentiment ${s.avgSentiment.toFixed(2)}.` : ""}`,
        magnitude: s.change, score: Math.abs(zs) * (up ? 1.2 : 0.8) * (kind === "yoy" ? 0.9 : 1), link: `/topics/${s.topicId}`,
      });
    }
  }

  // Locations over-indexing overall and within a topic
  if (cityBase?.size) {
    const curCity = inPeriod(cityFacts, p);
    const totalBase = [...cityBase.values()].reduce((a, b) => a + b, 0);
    for (const seg of segmentFacts(curCity, (f) => f.city, cityBase, topics)) {
      if (!seg.index || seg.n < 10 || seg.index < 1.5) continue;
      cards.push({
        id: `seg-${seg.value}`, kind: "segment", headline: `Customers in ${seg.value} are contacting you ${seg.index.toFixed(1)}× more than average`,
        detail: `${seg.n} conversations${seg.topTopic ? `, most often about ${seg.topTopic}` : ""}.`, magnitude: seg.index - 1,
        score: (seg.index - 1) * Math.sqrt(seg.n) * 0.8, link: `/customers?city=${encodeURIComponent(seg.value)}`,
      });
    }
    for (const [topicId, fs] of groupFacts(curCity, (f) => topLevelOf(f.topicId, topics))) {
      const tn = totals(fs).n;
      if (tn < 15) continue;
      const overall = tn / totalBase;
      for (const [city, cfs] of groupFacts(fs, (f) => f.city)) {
        const n = totals(cfs).n;
        const b = cityBase.get(city);
        if (!b || n < 6) continue;
        const expected = overall * b;
        const index = n / expected;
        if (index < 1.8 || z(n, expected) < 2.5) continue;
        const name = topics.get(topicId)?.name ?? "this topic";
        cards.push({
          id: `seg-${city}-${topicId}`, kind: "segment", headline: `Customers in ${city} contact you about ${name} ${index.toFixed(1)}× more than average`,
          detail: `${n} conversations about ${name} from ${city}; about ${expected.toFixed(0)} would be expected for a location of its size.`,
          magnitude: index - 1, score: z(n, expected) * 1.1, link: `/customers?city=${encodeURIComponent(city)}&topic=${topicId}`,
        });
      }
    }
  }

  // Sentiment shifts
  if (covered(previous(p))) {
    const prevStats = new Map(topicFactStats(inPeriod(all, previous(p)), [], topics).map((s) => [s.topicId, s]));
    for (const s of topicFactStats(cur, [], topics)) {
      const ps = prevStats.get(s.topicId);
      if (!ps || s.avgSentiment === undefined || ps.avgSentiment === undefined || s.n < 10) continue;
      const delta = s.avgSentiment - ps.avgSentiment;
      if (delta > -0.2) continue;
      cards.push({
        id: `sent-${s.topicId}`, kind: "sentiment", headline: `Sentiment about ${s.name} has fallen (${ps.avgSentiment.toFixed(2)} → ${s.avgSentiment.toFixed(2)})`,
        detail: `Based on ${s.n} conversations in the last ${days} days.`, magnitude: delta, score: Math.abs(delta) * 6, link: `/topics/${s.topicId}`,
      });
    }
  }

  const best = new Map<string, InsightCardF>();
  for (const c of cards.sort((a, b) => b.score - a.score)) if (!best.has(c.link)) best.set(c.link, c);
  return [...best.values()].slice(0, 8);
}
