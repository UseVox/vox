import { DAY, topLevelOf } from "./analytics";
import { groupFacts, type Fact } from "./facts";
import type { TopicRow } from "./types";

export const outcomes = {
  repeat: "Repeat contacts",
  neg: "Negative sentiment",
  churn: "Churn risk",
};
export type Outcome = keyof typeof outcomes;
export const isOutcome = (v: unknown): v is Outcome => v === "repeat" || v === "neg" || v === "churn";
export const scopeFor = { repeat: "repeat=1", neg: "sentiment=negative", churn: "risk=1" };
export const instructions = {
  repeat: "Check whether customers received a clear next step and a date for resolution. Test a proactive update before they need to chase.",
  neg: "Compare negative examples with successful conversations on the same topic. Identify the step that caused frustration and test one change.",
  churn: "Review the reasons customers gave for leaving. Separate unresolved service issues from price concerns before choosing a retention response.",
};
export function sample(rows: Fact[], key: Outcome) {
  let count = 0, base = 0;
  for (const f of rows) {
    count += f[key];
    base += key === "neg" ? f.sentCount : f.n;
  }
  return {count, base, rate: base ? count / base : 0};
}
type Sample = ReturnType<typeof sample>;

// Wilson score limits keep small samples and observed zeroes away from false certainty.
export function limits({base:n, rate:p}: Sample) {
  if (!n) return {low:0,high:1};
  const z = 1.96;
  const centre = (p + z*z/(2*n)) / (1 + z*z/n);
  const margin = z * Math.sqrt(p*(1-p)/n + z*z/(4*n*n)) / (1 + z*z/n);
  return {low: Math.max(0, centre-margin), high: Math.min(1, centre+margin)};
}

export function compare(now: Sample, before: Sample) {
  if (!before.base || !now.base) return;
  const delta = now.rate - before.rate;
  const byRate = delta * now.base;
  const byVolume = before.rate * (now.base - before.base);
  const a = limits(now), b = limits(before);
  const movement = Math.min(now.base,before.base) < 30 ? "Small sample"
    : a.low > b.high ? "Rising" : a.high < b.low ? "Falling" : "Unclear";
  return {delta, byRate, byVolume, movement};
}

export function priorities(rows: Fact[], prior: Fact[], topics: Map<string,TopicRow>, key: Outcome) {
  const topic = (f: Fact) => topLevelOf(f.topicId, topics) ?? "unclassified";
  const previous = groupFacts(prior, topic);
  return [...groupFacts(rows, topic)].map(([id, facts]) => {
    const baseline = previous.get(id) ?? [];
    const now = sample(facts,key);
    const before = sample(baseline,key);
    return { id, name: topics.get(id)?.name ?? "Unclassified", now, before, change: compare(now,before), facts, baseline };
  }).filter(x => x.now.base > 0).sort((a,b) => b.now.count-a.now.count);
}

export type Priority = ReturnType<typeof priorities>[number];

export function segments(row: Priority, key: Outcome, dimension: "channel" | "customerType" | "city" | "topicId") {
  const by = (f: Fact) => f[dimension] || "Unknown";
  const prior = groupFacts(row.baseline,by);
  return [...groupFacts(row.facts,by)].map(([name,fs]) => {
    const now = sample(fs,key);
    const before = sample(prior.get(name) ?? [],key);
    return {name,now,before,change:compare(now,before)};
  }).filter(x=>x.now.base > 0).sort((a,b)=>b.now.count-a.now.count);
}

export interface Goal { topic: string; key: Outcome; reduction: number }
export const guid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export function encodeGoal(goal: Goal) {
  return ["v1", goal.key, goal.topic, goal.reduction].join("|");
}

export function decodeGoal(value?: string): Goal | undefined {
  const [version,key,topic,raw,...extra] = (value ?? "").split("|");
  const reduction = Number(raw);
  if (version === "v1" && isOutcome(key) && guid.test(topic ?? "") && Number.isInteger(reduction) &&
      reduction >= 1 && reduction <= 100 && !extra.length) return {topic,key,reduction};
}

export const utcDay = (d: Date) => Math.floor(+d / DAY) * DAY;
// Exclude the day of change and today. Compare equal numbers of completed UTC days.
export function impact(facts: Fact[], goal: Goal, completed: Date, today: Date, historyStart: number) {
  const cut = utcDay(completed);
  const days = Math.min(28, (utcDay(today)-cut)/DAY-1);
  if (!(days > 0)) return;
  const start = cut-days*DAY, end = cut+(days+1)*DAY;
  if (start < historyStart) return;
  const before = sample(facts.filter(f=>+f.date >= start && +f.date < cut),goal.key);
  const now = sample(facts.filter(f=>+f.date >= cut+DAY && +f.date < end),goal.key);
  const change = compare(now,before);
  if (!change) return;
  const target = before.rate*(1-goal.reduction/100);
  return {days,before,now,change,target,met: before.count > 0 && now.rate <= target};
}
