import { DAY, topLevelOf } from "./analytics";
import { groupFacts, type Fact } from "./facts";
import type { Period, TopicRow } from "./types";

export const measures = {
  n: "Conversations", repeat: "Repeat contacts", neg: "Negative sentiment", churn: "Churn risk"
};
export type Measure = keyof typeof measures;

export function breakdown(rows: Fact[], baseline: Fact[], topics: Map<string, TopicRow>, key: Measure) {
  const sum = (fs: Fact[]) => fs.reduce((n, f) => n + f[key], 0);
  const topic = (f: Fact) => topLevelOf(f.topicId, topics) ?? "unclassified";
  const before = groupFacts(baseline, topic);
  return [...groupFacts(rows, topic)].map(([id, fs]) => {
    const n = sum(fs);
    const prior = sum(before.get(id) ?? []);
    return { id, name: topics.get(id)?.name ?? "Unclassified", n, prior, delta: n - prior };
  }).filter(t => t.n > 0).sort((a,b) => b.n - a.n);
}

export function timeline(rows: Fact[], period: Period, key: Measure) {
  const start = Date.parse(period.from.toISOString().slice(0,10));
  const counts = Array<number>(Math.ceil((+period.to - start) / DAY)).fill(0);
  for (const row of rows) {
    const i = Math.floor((+row.date - start) / DAY);
    if (i >= 0 && i < counts.length) counts[i] += row[key];
  }
  return counts.map((value, i) => ({ value, date: new Date(start + i * DAY).toISOString().slice(0,10) }));
}
