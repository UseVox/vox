import { evidence } from "./decisions";
import { useQuery } from "@tanstack/react-query";
import { Vox_conversationinsightsService } from "../generated/services/Vox_conversationinsightsService";
import { Vox_topicsService } from "../generated/services/Vox_topicsService";
import { Vox_signalsService } from "../generated/services/Vox_signalsService";
import { Vox_issuesService } from "../generated/services/Vox_issuesService";
import { ContactsService } from "../generated/services/ContactsService";
import { AccountsService } from "../generated/services/AccountsService";
import type { InsightRow, SignalRow, TopicRow } from "./types";
import {
  Vox_conversationinsightsvox_channel as CHANNEL,
  Vox_conversationinsightsvox_direction as DIRECTION,
  Vox_conversationinsightsvox_outcome as OUTCOME,
  Vox_conversationinsightsvox_sentimentlabel as SENTIMENT,
} from "../generated/models/Vox_conversationinsightsModel";
import { Vox_signalsvox_type as SIGNAL_TYPE } from "../generated/models/Vox_signalsModel";

/** Channel label → choice value (for server-side filters). */
export const CHANNEL_VALUES: Record<string, number> = Object.fromEntries(Object.entries(CHANNEL).map(([v, l]) => [l, Number(v)]));

/** Choice value → label (the SDK returns raw option values). */
const label = (map: Record<number, string>, v: unknown, fallback?: string) => (v === null || v === undefined ? fallback : (map[Number(v)] ?? fallback));

/* eslint-disable @typescript-eslint/no-explicit-any */

const INSIGHT_FIELDS = [
  "vox_conversationinsightid", "vox_name", "vox_startedon", "vox_channel", "vox_direction", "_vox_primarytopic_value", "vox_sentiment",
  "vox_sentimentlabel", "vox_effort", "vox_churnrisk", "vox_isrepeat", "vox_outcome", "vox_reason", "vox_keyphrases", "vox_dim01", "vox_dim03",
  "_vox_contact_value", "_vox_account_value", "_vox_case_value", "_vox_issue_value", "vox_activitytypecode", "vox_activityid", "vox_durationseconds",
  "vox_status", "vox_lastactivityid", "_vox_opportunity_value",
];

function unwrap<T>(res: { success: boolean; data: T; error?: unknown }): T {
  if (!res.success) throw res.error instanceof Error ? res.error : new Error(String((res.error as any)?.message ?? res.error ?? "Request failed"));
  return res.data;
}

export function toInsight(r: any): InsightRow {
  return {
    id: r.vox_conversationinsightid,
    name: r.vox_name ?? "",
    startedOn: new Date(r.vox_startedon ?? r.createdon),
    analysedOn:r.vox_analysedon?new Date(r.vox_analysedon):undefined,
    channel: label(CHANNEL, r.vox_channel, "Other")!,
    direction: label(DIRECTION, r.vox_direction, "")!,
    topicId: r._vox_primarytopic_value ?? undefined,
    sentiment: r.vox_sentiment ?? undefined,
    sentimentLabel: label(SENTIMENT, r.vox_sentimentlabel),
    effort: r.vox_effort ?? undefined,
    churnRisk: r.vox_churnrisk ?? undefined,
    isRepeat: r.vox_isrepeat === true || r.vox_isrepeat === 1,
    outcome: label(OUTCOME, r.vox_outcome),
    reason: r.vox_reason ?? undefined,
    summary: r.vox_summary ?? undefined,
    keyPhrases: (r.vox_keyphrases ?? "").split(";").map((s: string) => s.trim()).filter(Boolean),
    city: r.vox_dim01 ?? undefined,
    customerType: r.vox_dim03 ?? undefined,
    contactId: r._vox_contact_value ?? undefined,
    accountId: r._vox_account_value ?? undefined,
    caseId: r._vox_case_value ?? undefined,
    opportunityId: r._vox_opportunity_value ?? undefined,
    evidence: evidence(r.vox_analysisjson),
    issueId: r._vox_issue_value ?? undefined,
    activityType: r.vox_activitytypecode ?? undefined,
    activityKey: r.vox_activityid ?? undefined,
    lastActivityId: r.vox_lastactivityid ?? undefined,
    durationSeconds: r.vox_durationseconds ?? undefined,
  };
}

/** Loads analysed insights started on/after `from`, following paging. */
export async function loadInsights(from: Date, decisions=false): Promise<InsightRow[]> {
  const out: InsightRow[] = [];
  let skipToken: string | undefined;
  do {
    const res = await Vox_conversationinsightsService.getAll({
      select: decisions?[...INSIGHT_FIELDS,"vox_analysisjson","vox_analysedon"]:INSIGHT_FIELDS,
      filter: `vox_startedon ge ${from.toISOString()} and vox_status eq 586200003`,
      orderBy: ["vox_startedon desc"],
      maxPageSize: 5000,
      skipToken,
    });
    out.push(...unwrap(res).map(toInsight));
    skipToken = res.skipToken;
  } while (skipToken);
  return out;
}

export async function loadTopics(): Promise<Map<string, TopicRow>> {
  const rows = unwrap(await Vox_topicsService.getAll({ select: ["vox_topicid", "vox_name", "_vox_parenttopic_value", "vox_description", "vox_lenses"], filter: "vox_status eq 586200000" }));
  return new Map(
    rows.map((t: any) => [t.vox_topicid, { id: t.vox_topicid, name: t.vox_name, parentId: t._vox_parenttopic_value ?? undefined, description: t.vox_description, lenses: t.vox_lenses }]),
  );
}

export async function loadSignals(from: Date, filter?: string): Promise<SignalRow[]> {
  const out: SignalRow[] = [];
  let skipToken: string | undefined;
  do {
    const res = await Vox_signalsService.getAll({
      select: ["vox_signalid", "_vox_conversationinsight_value", "vox_type", "vox_name", "vox_subject", "vox_quote", "_vox_topic_value", "vox_occurredon"],
      filter: `vox_occurredon ge ${from.toISOString()}${filter ? ` and ${filter}` : ""}`,
      maxPageSize: 5000,
      skipToken,
    });
    out.push(
      ...unwrap(res).map((s: any) => ({
        id: s.vox_signalid,
        insightId: s._vox_conversationinsight_value,
        type: label(SIGNAL_TYPE, s.vox_type, "")!,
        name: s.vox_name ?? "",
        subject: s.vox_subject ?? undefined,
        quote: s.vox_quote ?? undefined,
        topicId: s._vox_topic_value ?? undefined,
        occurredOn: s.vox_occurredon ? new Date(s.vox_occurredon) : undefined,
      })),
    );
    skipToken = res.skipToken;
  } while (skipToken);
  return out;
}

/**
 * Customer counts per city (denominator for contact rates).
 * Tries a server-side group-by first; falls back to paging contact cities.
 * TODO: read from vox_segmentsnapshot once the rollup job populates it.
 */
export async function loadCityBase(): Promise<Map<string, number>> {
  const m = new Map<string, number>();
  try {
    const res = await ContactsService.getAll({ apply: "groupby((address1_city),aggregate($count as n))" });
    for (const r of unwrap<any[]>(res)) if (r.address1_city && typeof r.n === "number") m.set(r.address1_city, r.n);
    if (m.size) return m;
  } catch {
    /* fall back below */
  }
  let skipToken: string | undefined;
  let pages = 0;
  do {
    const res = await ContactsService.getAll({ select: ["address1_city"], filter: "address1_city ne null and statecode eq 0", maxPageSize: 5000, skipToken });
    for (const r of unwrap<any[]>(res)) m.set(r.address1_city, (m.get(r.address1_city) ?? 0) + 1);
    skipToken = res.skipToken;
  } while (skipToken && ++pages < 20);
  return m;
}

export async function loadInsight(id: string) {
  return unwrap(await Vox_conversationinsightsService.get(id)) as any;
}

export async function loadIssueInsights(issueId: string): Promise<InsightRow[]> {
  const res = await Vox_conversationinsightsService.getAll({
    select: [...INSIGHT_FIELDS, "vox_summary"],
    filter: `_vox_issue_value eq ${issueId}`,
    orderBy: ["vox_startedon asc"],
  });
  return unwrap(res).map(toInsight);
}

export async function loadIssue(id: string) {
  return unwrap(await Vox_issuesService.get(id)) as any;
}

export async function loadName(entity: "contact" | "account", id: string): Promise<string | undefined> {
  if (entity === "contact") return ((unwrap(await ContactsService.get(id, { select: ["fullname"] })) as any)?.fullname) ?? undefined;
  return ((unwrap(await AccountsService.get(id, { select: ["name"] })) as any)?.name) ?? undefined;
}

// ───────────── hooks ─────────────

/** History window loaded once and shared: 400 days covers year-over-year comparisons. */
export const HISTORY_DAYS = 400;
const historyFrom = () => new Date(Date.now() - HISTORY_DAYS * 86_400_000);

/** Raw insight history (detail mode and per-conversation views). Disabled unless needed so dashboards scale via rollups. */
export const useInsights = (enabled = true) =>
  useQuery({ queryKey: ["insights", HISTORY_DAYS], queryFn: () => loadInsights(historyFrom()), staleTime: 5 * 60_000, enabled });
export const useTopics = () => useQuery({ queryKey: ["topics"], queryFn: loadTopics, staleTime: 30 * 60_000 });
export const useSignals = (days: number) =>
  useQuery({ queryKey: ["signals", days], queryFn: () => loadSignals(new Date(Date.now() - days * 86_400_000)), staleTime: 5 * 60_000 });
export const useCityBase = () => useQuery({ queryKey: ["cityBase"], queryFn: loadCityBase, staleTime: 30 * 60_000 });

export async function loadInsightSignals(insightId: string): Promise<SignalRow[]> {
  const res = await Vox_signalsService.getAll({
    select: ["vox_signalid", "_vox_conversationinsight_value", "vox_type", "vox_name", "vox_subject", "vox_quote", "_vox_topic_value"],
    filter: `_vox_conversationinsight_value eq ${insightId}`,
  });
  return unwrap(res).map((s: any) => ({
    id: s.vox_signalid, insightId, type: label(SIGNAL_TYPE, s.vox_type, "")!, name: s.vox_name ?? "", subject: s.vox_subject ?? undefined, quote: s.vox_quote ?? undefined, topicId: s._vox_topic_value ?? undefined,
  }));
}

/** Processing status counts (Pending/Processing/Analysed/Skipped/Error) for the admin page. */
export async function loadStatusCounts(): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  for (const [value, name] of Object.entries({ 586200000: "Pending", 586200002: "Processing", 586200003: "Analysed", 586200004: "Skipped", 586200005: "Error" })) {
    const res = await Vox_conversationinsightsService.getAll({ select: ["vox_conversationinsightid"], filter: `vox_status eq ${value}`, count: true, top: 1 });
    out[name] = res.count ?? unwrap(res).length;
  }
  return out;
}

export async function loadRecentErrors() {
  const res = await Vox_conversationinsightsService.getAll({ select: ["vox_conversationinsightid", "vox_name", "vox_statusreason", "modifiedon"], filter: "vox_status eq 586200005", orderBy: ["modifiedon desc"], top: 10 });
  return unwrap(res) as any[];
}

/** Re-queues up to `limit` failed insights for analysis. Returns how many were re-queued. */
export async function retryFailed(limit = 250): Promise<number> {
  const res = await Vox_conversationinsightsService.getAll({ select: ["vox_conversationinsightid"], filter: "vox_status eq 586200005", top: limit });
  let n = 0;
  for (const r of unwrap(res) as any[]) {
    const u = await Vox_conversationinsightsService.update(r.vox_conversationinsightid, { vox_status: 586200000 as any, vox_statusreason: "" });
    if (u.success) n++;
  }
  return n;
}

/** Topic suggestions the AI made when no existing topic fitted (last 90 days), grouped by similar wording. */
export async function loadEmergingTopics() {
  const { similar, stemSet } = await import("./analytics");
  const from = new Date(Date.now() - 90 * 86_400_000).toISOString();
  const res = await Vox_conversationinsightsService.getAll({
    select: ["vox_conversationinsightid", "vox_statusreason", "vox_reason"],
    filter: `startswith(vox_statusreason,'Suggested new topic:') and vox_startedon ge ${from}`,
    top: 2000,
  });
  const groups: { name: string; stems: Set<string>; count: number; examples: string[]; ids: string[] }[] = [];
  for (const r of unwrap(res) as any[]) {
    const name = String(r.vox_statusreason).replace("Suggested new topic:", "").trim();
    if (!name) continue;
    const st = stemSet(name);
    const g = groups.find((x) => similar(x.stems, st));
    if (g) { g.count++; if (g.examples.length < 3 && r.vox_reason) g.examples.push(r.vox_reason); g.ids.push(r.vox_conversationinsightid); }
    else groups.push({ name, stems: st, count: 1, examples: r.vox_reason ? [r.vox_reason] : [], ids: [r.vox_conversationinsightid] });
  }
  return groups.sort((a, b) => b.count - a.count).slice(0, 15);
}

export async function addTopic(name: string, description: string) {
  const res = await Vox_topicsService.create({ vox_name: name, vox_description: description, vox_status: 586200000 as any, vox_lenses: "Service", vox_sortorder: 999 } as any);
  if (!res.success) throw new Error(String((res.error as any)?.message ?? res.error));
}
