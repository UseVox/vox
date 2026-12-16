/* eslint-disable @typescript-eslint/no-explicit-any */
import { useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Vox_metricdailiesService } from "../generated/services/Vox_metricdailiesService";
import { Vox_metricdimensionsService } from "../generated/services/Vox_metricdimensionsService";
import { Vox_phrasedailiesService } from "../generated/services/Vox_phrasedailiesService";
import { Vox_RefreshRollupsService } from "../generated/services/Vox_RefreshRollupsService";
import { Vox_conversationinsightsService } from "../generated/services/Vox_conversationinsightsService";
import { Vox_metricintervalsService } from "../generated/services/Vox_metricintervalsService";
import { Vox_conversationinsightsvox_channel as CHANNEL } from "../generated/models/Vox_conversationinsightsModel";
import { loadTopics, CHANNEL_VALUES, toInsight, useInsights, useTopics } from "./loaders";
import { applyFilters, useFilters, type Filters } from "./filters";
import { factFromInsight, type Fact } from "./facts";
import { lastYear, previous, topLevelOf } from "./analytics";
import type { InsightRow, TopicRow } from "./types";

const HISTORY_DAYS = 800; // enough for 12-month periods with year-on-year comparison

async function pageAll(svc: any, opts: any): Promise<any[]> {
  const out: any[] = [];
  let skipToken: string | undefined;
  do {
    const res = await svc.getAll({ ...opts, maxPageSize: 5000, skipToken });
    if (!res.success) throw new Error(String(res.error?.message ?? res.error));
    out.push(...(res.data ?? []));
    skipToken = res.skipToken;
  } while (skipToken);
  return out;
}

const day = (s: string) => new Date(`${s.slice(0, 10)}T12:00:00Z`); // midday UTC avoids timezone edge effects

export async function loadDailyFacts(fromIso: string): Promise<Fact[]> {
  const rows = await pageAll(Vox_metricdailiesService, {
    select: ["vox_date", "_vox_topic_value", "vox_channel", "vox_customertype", "vox_volume", "vox_customers", "vox_repeatcount", "vox_sentimentsum", "vox_sentimentcount",
      "vox_negativecount", "vox_positivecount", "vox_effortsum", "vox_effortcount", "vox_churnriskcount", "vox_durationsecondssum", "vox_durationcount"],
    filter: `vox_date ge ${fromIso}`,
  });
  return rows.map((r) => ({
    date: day(r.vox_date), topicId: r._vox_topic_value ?? undefined, channel: CHANNEL[r.vox_channel as keyof typeof CHANNEL] ?? undefined, customerType: r.vox_customertype ?? undefined,
    n: r.vox_volume ?? 0, customers: r.vox_customers ?? 0, repeat: r.vox_repeatcount ?? 0, sentSum: r.vox_sentimentsum ?? 0, sentCount: r.vox_sentimentcount ?? 0,
    neg: r.vox_negativecount ?? 0, pos: r.vox_positivecount ?? 0, effortSum: r.vox_effortsum ?? 0, effortCount: r.vox_effortcount ?? 0, churn: r.vox_churnriskcount ?? 0,
    durSum: r.vox_durationsecondssum ?? 0, durCount: r.vox_durationcount ?? 0,
  }));
}

export async function loadCityFacts(fromIso: string): Promise<Fact[]> {
  const rows = await pageAll(Vox_metricdimensionsService, {
    select: ["vox_date", "vox_value", "_vox_topic_value", "vox_volume", "vox_customers", "vox_repeatcount", "vox_sentimentsum", "vox_sentimentcount", "vox_negativecount",
      "vox_effortsum", "vox_effortcount", "vox_churnriskcount"],
    filter: `vox_date ge ${fromIso}`,
  });
  return rows.map((r) => ({
    date: day(r.vox_date), topicId: r._vox_topic_value ?? undefined, city: r.vox_value ?? undefined, n: r.vox_volume ?? 0, customers: r.vox_customers ?? 0, repeat: r.vox_repeatcount ?? 0,
    sentSum: r.vox_sentimentsum ?? 0, sentCount: r.vox_sentimentcount ?? 0, neg: r.vox_negativecount ?? 0, pos: 0, effortSum: r.vox_effortsum ?? 0, effortCount: r.vox_effortcount ?? 0,
    churn: r.vox_churnriskcount ?? 0, durSum: 0, durCount: 0,
  }));
}

export interface PhraseFact { date: Date; topicId?: string; text: string; kind: string; count: number; customers: number }

export async function loadPhraseFacts(fromIso: string, kind: "phrase" | "friction"): Promise<PhraseFact[]> {
  const rows = await pageAll(Vox_phrasedailiesService, {
    select: ["vox_date", "_vox_topic_value", "vox_phrase", "vox_kind", "vox_count", "vox_customers"],
    filter: `vox_date ge ${fromIso} and vox_kind eq '${kind}'`,
  });
  return rows.map((r) => ({ date: day(r.vox_date), topicId: r._vox_topic_value ?? undefined, text: r.vox_phrase, kind: r.vox_kind, count: r.vox_count ?? 0, customers: r.vox_customers ?? 0 }));
}

/** Catches rollups up (changed days since the last refresh). Cheap when nothing changed. */
export async function refreshRollups() {
  const res: any = await Vox_RefreshRollupsService.vox_RefreshRollups();
  if (!res.success) throw new Error(String(res.error?.message ?? res.error));
  return JSON.parse(res.data?.ResultJson ?? "{}") as { daysProcessed: number; remaining: number };
}

const isoDaysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);

export const useDailyFacts = () => useQuery({ queryKey: ["facts", "daily"], queryFn: () => loadDailyFacts(isoDaysAgo(HISTORY_DAYS)), staleTime: 5 * 60_000 });
export const useCityFacts = () => useQuery({ queryKey: ["facts", "city"], queryFn: () => loadCityFacts(isoDaysAgo(HISTORY_DAYS)), staleTime: 5 * 60_000 });
export const usePhraseFacts = (kind: "phrase" | "friction") =>
  useQuery({ queryKey: ["facts", "phrase", kind], queryFn: () => loadPhraseFacts(isoDaysAgo(420), kind), staleTime: 5 * 60_000 });
/** Runs once per session (and every 15 min) so totals include the latest analyses. */
export function useRollupRefresh() {
  const client = useQueryClient();
  return useQuery({ queryKey: ["rollupRefresh"], queryFn: async () => {
    const result = await refreshRollups();
    await client.invalidateQueries({ queryKey: ["facts"] });
    await client.invalidateQueries({ queryKey: ["insights"] });
    return result;
  }, staleTime: 15 * 60_000, refetchInterval: 15 * 60_000, retry: false });
}

export type CubeMode = "rollup" | "location" | "detail";

/** Which source can answer the current filters. */
export function modeFor(f: Filters): CubeMode {
  if (f.sentiment || f.repeatOnly) return "detail";
  if (f.cities.length && (f.channels.length || f.customerTypes.length)) return "detail";
  if (f.cities.length) return "location";
  return "rollup";
}

function applyFactFilters(fs: Fact[], f: Filters, topics: Map<string, TopicRow>): Fact[] {
  const ts = new Set(f.topics);
  return fs.filter(
    (x) =>
      (!ts.size || (!x.topicId && ts.has("unclassified")) || (x.topicId && (ts.has(x.topicId) || ts.has(topLevelOf(x.topicId, topics) ?? "")))) &&
      (!f.channels.length || (x.channel && f.channels.includes(x.channel))) &&
      (!f.customerTypes.length || (x.customerType && f.customerTypes.includes(x.customerType))) &&
      (!f.cities.length || (x.city && f.cities.includes(x.city))),
  );
}

/**
 * The aggregate data for the current filters: `all` facts (history), `city` facts (for location views),
 * plus period helpers. Uses rollups when possible; otherwise raw insights (capped) converted to facts.
 */
export function useCube() {
  const f = useFilters();
  const topics = useTopics();
  const daily = useDailyFacts();
  const city = useCityFacts();
  useRollupRefresh();
  const mode = modeFor(f.filters);
  const needRaw = mode === "detail";
  const raw = useInsights(needRaw);

  const data = useMemo(() => {
    if (!topics.data) return null;
    let all: Fact[];
    let cityFacts: Fact[];
    if (needRaw) {
      if (!raw.data) return null;
      const rows = applyFilters(raw.data, f.filters, topics.data);
      all = rows.map(factFromInsight);
      cityFacts = all.filter((x) => x.city);
    } else {
      if (!daily.data || !city.data) return null;
      // City rollups have neither channel nor customer type. Never mix an
      // organisation-wide location breakdown into a filtered result.
      cityFacts = applyFactFilters(city.data, f.filters, topics.data);
      all = mode === "location" ? cityFacts : applyFactFilters(daily.data, f.filters, topics.data);
    }
    const earliest = (needRaw ? raw.data! : daily.data!).reduce((m, x) => Math.min(m, +("date" in x ? x.date : x.startedOn)), 8.64e15);
    const historyStart = new Date(Math.floor(earliest / 86400000) * 86400000);
    const p = f.filters.period;
    return { all, cityFacts, topics: topics.data, period: p, prevPeriod: previous(p), lyPeriod: lastYear(p), historyStart, mode, empty: (daily.data?.length ?? 0) === 0 && !needRaw };
  }, [topics.data, daily.data, city.data, raw.data, f.filters, mode, needRaw]);

  return { ...f, data, mode, error: topics.error ?? daily.error ?? city.error ?? (needRaw ? raw.error : null), loading: !data };
}

async function conversationConditions(f: Filters, known?: Map<string,TopicRow>, prefix = "") {
  const parts: string[] = [];
  if (f.channels.length) parts.push(`(${f.channels.map((c) => `${prefix}vox_channel eq ${CHANNEL_VALUES[c]}`).join(" or ")})`);
  if (f.topics.length) {
    const topics = known ?? await loadTopics();
    const ids = new Set(f.topics);
    for (const id of topics.keys()) if (ids.has(topLevelOf(id, topics) ?? "")) ids.add(id);
    const terms = [...ids].map(id => {
      if (id === "unclassified") return `${prefix}_vox_primarytopic_value eq null`;
      if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) throw new Error("Invalid topic ID");
      return `${prefix}_vox_primarytopic_value eq ` + id;
    });
    parts.push("(" + terms.join(" or ") + ")");
  }
  if (f.cities.length) parts.push(`(${f.cities.map((c) => `${prefix}vox_dim01 eq '${c.replace(/'/g, "''")}'`).join(" or ")})`);
  if (f.customerTypes.length) parts.push(`(${f.customerTypes.map((c) => `${prefix}vox_dim03 eq '${c.replace(/'/g, "''")}'`).join(" or ")})`);
  if (f.sentiment === "negative") parts.push(`${prefix}vox_sentiment le -0.15`);
  if (f.sentiment === "positive") parts.push(`${prefix}vox_sentiment ge 0.15`);
  if (f.sentiment === "neutral") parts.push(`${prefix}vox_sentiment gt -0.15 and ${prefix}vox_sentiment lt 0.15`);
  if (f.repeatOnly) parts.push(`${prefix}vox_isrepeat eq true`);
  return parts;
}

/** Server-side query for example conversations matching filters (no history load). */
export async function loadExamples(f: Filters, opts: { order: string; top: number; extra?: string; from?: Date; to?: Date }): Promise<InsightRow[]> {
  const from = (opts.from ?? f.period.from).toISOString();
  const to = (opts.to ?? f.period.to).toISOString();
  const parts = [`vox_status eq 586200003`, `vox_startedon ge ${from}`, `vox_startedon lt ${to}`];
  parts.push(...await conversationConditions(f));
  if (opts.extra) parts.push(opts.extra);
  const res: any = await Vox_conversationinsightsService.getAll({
    select: ["vox_conversationinsightid", "vox_name", "vox_startedon", "vox_channel", "vox_direction", "_vox_primarytopic_value", "vox_sentiment", "vox_effort", "vox_churnrisk",
      "vox_isrepeat", "vox_outcome", "vox_reason", "vox_keyphrases", "vox_dim01", "vox_dim03", "_vox_contact_value", "_vox_account_value", "_vox_case_value", "_vox_issue_value",
      "vox_durationseconds", "vox_lastactivityid", "vox_activityid", "vox_activitytypecode"],
    filter: parts.join(" and "),
    orderBy: [opts.order],
    top: opts.top,
  });
  if (!res.success) throw new Error(String(res.error?.message ?? res.error));
  return (res.data ?? []).map(toInsight);
}

export interface IntervalFact { bucket: Date; topicId?: string; channel?: string; n: number }

export async function loadIntervals(fromIso: string): Promise<IntervalFact[]> {
  const rows = await pageAll(Vox_metricintervalsService, { select: ["vox_bucketstart", "_vox_topic_value", "vox_channel", "vox_volume"], filter: `vox_bucketstart ge ${fromIso}` });
  return rows.map((r) => ({ bucket: new Date(r.vox_bucketstart), topicId: r._vox_topic_value ?? undefined, channel: CHANNEL[r.vox_channel as keyof typeof CHANNEL] ?? undefined, n: r.vox_volume ?? 0 }));
}

/** 15-minute buckets for the last 35 days, filtered by topic/channel. */
export function useIntervals() {
  const f = useFilters();
  const topics = useTopics();
  const q = useQuery({ queryKey: ["facts", "interval"], queryFn: () => loadIntervals(new Date(Date.now() - 35 * 86_400_000).toISOString()), staleTime: 5 * 60_000 });
  const data = useMemo(() => {
    if (!q.data || !topics.data) return undefined;
    const ts = new Set(f.filters.topics);
    return q.data.filter(
      (x) => (!ts.size || (!x.topicId && ts.has("unclassified")) || (x.topicId && (ts.has(x.topicId) || ts.has(topLevelOf(x.topicId, topics.data!) ?? "")))) && (!f.filters.channels.length || (x.channel && f.filters.channels.includes(x.channel))),
    );
  }, [q.data, topics.data, f.filters]);
  return { data, error: q.error };
}

/** Issues (cases) with the most contacts whose last contact falls in the period. */
export async function loadTopIssues(from: Date, to: Date, top = 15) {
  const { Vox_issuesService } = await import("../generated/services/Vox_issuesService");
  const res: any = await Vox_issuesService.getAll({
    select: ["vox_issueid", "vox_name", "vox_contactcount", "vox_inboundcount", "vox_channelpath", "vox_lastcontact", "vox_firstcontact", "_vox_primarytopic_value", "vox_summary"],
    filter: `vox_lastcontact ge ${from.toISOString()} and vox_lastcontact lt ${to.toISOString()} and vox_contactcount gt 1`,
    orderBy: ["vox_contactcount desc"],
    top,
  });
  if (!res.success) throw new Error(String(res.error?.message ?? res.error));
  return (res.data ?? []) as any[];
}

export async function loadChannelPaths(from: Date, to: Date) {
  const { Vox_issuesService } = await import("../generated/services/Vox_issuesService");
  const rows = await pageAll(Vox_issuesService, { select: ["vox_channelpath", "vox_contactcount"], filter: `vox_lastcontact ge ${from.toISOString()} and vox_lastcontact lt ${to.toISOString()} and vox_contactcount gt 1` });
  const m = new Map<string, number>();
  for (const r of rows) if (r.vox_channelpath) m.set(r.vox_channelpath, (m.get(r.vox_channelpath) ?? 0) + 1);
  return [...m].sort((a, b) => b[1] - a[1]);
}

/** Free-text search over analysed conversations (reason, title, phrases) with the global filters. */
export function searchFilter(q: string) {
  const t = q.trim().replace(/'/g, "''");
  return t ? `(contains(vox_reason,'${t}') or contains(vox_name,'${t}') or contains(vox_keyphrases,'${t}'))` : undefined;
}

export async function loadSignalQuotes(name: string, top = 3) {
  const { Vox_signalsService } = await import("../generated/services/Vox_signalsService");
  const res: any = await Vox_signalsService.getAll({ select: ["vox_quote", "_vox_conversationinsight_value"], filter: `vox_name eq '${name.replace(/'/g, "''")}' and vox_quote ne null`, top });
  return ((res.data ?? []) as any[]).map((r) => ({ quote: r.vox_quote as string, insightId: r._vox_conversationinsight_value as string }));
}

export interface SignalLite { type: string; name: string; subject?: string; quote?: string; insightId: string; topicId?: string; date: Date; polarity?: number }

/** Signals of the given types in the period (server-filtered). */
export async function loadSignalsByType(types: number[], filters: Filters, topics: Map<string,TopicRow>): Promise<SignalLite[]> {
  const { Vox_signalsService } = await import("../generated/services/Vox_signalsService");
  const { Vox_signalsvox_type: TYPE } = await import("../generated/models/Vox_signalsModel");
  const scope = await conversationConditions(filters, topics, "vox_conversationinsight/");
  const { from, to } = filters.period;
  const rows = await pageAll(Vox_signalsService, {
    select: ["vox_type", "vox_name", "vox_subject", "vox_quote", "_vox_conversationinsight_value", "_vox_topic_value", "vox_occurredon", "vox_polarity"],
    filter: `(${types.map((t) => `vox_type eq ${t}`).join(" or ")}) and vox_occurredon ge ${from.toISOString()} and vox_occurredon lt ${to.toISOString()}${scope.map(x => " and " + x).join("")}`,
  });
  return rows.map((r) => ({
    type: (TYPE as Record<number, string>)[r.vox_type] ?? "", name: r.vox_name ?? "", subject: r.vox_subject ?? undefined, quote: r.vox_quote ?? undefined,
    insightId: r._vox_conversationinsight_value, topicId: r._vox_topic_value ?? undefined, date: new Date(r.vox_occurredon), polarity: r.vox_polarity ?? undefined,
  }));
}

/** Keep free text and quotes out of the leadership report query. */
export async function loadSignalCounts(f: Filters, topics: Map<string,TopicRow>) {
  const { Vox_signalsService } = await import("../generated/services/Vox_signalsService");
  const { signals, signalCounts } = await import("./signalCounts");
  const where = await conversationConditions(f,topics,"vox_conversationinsight/");
  where.push(`(${signals.map(s=>"vox_type eq "+s.type).join(" or ")})`,
    "vox_occurredon ge "+f.period.from.toISOString(), "vox_occurredon lt "+f.period.to.toISOString());
  const rows = await pageAll(Vox_signalsService,{
    select:["vox_type","_vox_conversationinsight_value"],
    filter:where.join(" and "),
  });
  return signalCounts(rows.map(r=>({type:r.vox_type,id:r._vox_conversationinsight_value})));
}
