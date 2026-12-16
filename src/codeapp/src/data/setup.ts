/* eslint-disable @typescript-eslint/no-explicit-any */
import { Vox_DiscoverService } from "../generated/services/Vox_DiscoverService";
import { Vox_TestModelService } from "../generated/services/Vox_TestModelService";
import { Vox_SuggestTopicsService } from "../generated/services/Vox_SuggestTopicsService";
import { Vox_SyncCaptureStepsService } from "../generated/services/Vox_SyncCaptureStepsService";
import { Vox_BackfillPageService } from "../generated/services/Vox_BackfillPageService";
import { Vox_configurationsService } from "../generated/services/Vox_configurationsService";
import { Vox_aimodelsService } from "../generated/services/Vox_aimodelsService";
import { Vox_channelsourcesService } from "../generated/services/Vox_channelsourcesService";
import { Vox_prompttemplatesService } from "../generated/services/Vox_prompttemplatesService";
import { Vox_dimensionsService } from "../generated/services/Vox_dimensionsService";
import { Vox_topicsService } from "../generated/services/Vox_topicsService";
import { foundryOrigin } from "./foundry";
import { loadStatusCounts } from "./loaders";

/** Bundled defaults (from /data in the repo). */
const INDUSTRIES = import.meta.glob("../../../data/industries/*.json", { eager: true, import: "default" }) as Record<string, IndustryTemplate>;
const PROMPTS = import.meta.glob("../../../data/prompts/*.json", { eager: true, import: "default" }) as Record<string, any>;
const DIMENSIONS = (Object.values(import.meta.glob("../../../data/dimensions.json", { eager: true, import: "default" }))[0] ?? []) as any[];

export interface IndustryTemplate {
  name: string;
  description: string;
  topics: TopicDraft[];
}
export interface TopicDraft {
  id?: string;
  name: string;
  description: string;
  lenses?: string;
  sampleShare?: number;
  children?: TopicDraft[];
}
export interface SourceInfo {
  table: string;
  label: string;
  typeCode: number;
  custom: boolean;
  records: number;
  recommended: boolean;
  enabled: boolean;
  handler: string;
  channel: number;
}
export interface DiscoverResult {
  sources: SourceInfo[];
  transcriptTables: string[];
  apps: string[];
  aiBuilderPrompt?: { id: string; name: string } | null;
}

export const industries = () =>
  Object.entries(INDUSTRIES)
    .map(([path, t]) => ({ key: path.split("/").pop()!.replace(".json", ""), ...t }))
    .sort((a, b) => a.name.localeCompare(b.name));

const OPT = (i: number) => 586200000 + i;

function result<T>(res: { success: boolean; data: any; error?: any }): T {
  if (!res.success) throw new Error(String(res.error?.message ?? res.error ?? "Request failed").replace(/^.*?InvalidPluginExecutionException:\s*/, ""));
  const raw = res.data?.ResultJson ?? res.data;
  return (typeof raw === "string" ? JSON.parse(raw) : raw) as T;
}
const rows = (res: { success: boolean; data: any; error?: any }): any[] => {
  if (!res.success) throw new Error(String(res.error?.message ?? res.error));
  return res.data ?? [];
};
const ok = (res: { success: boolean; error?: any }) => {
  if (!res.success) throw new Error(String(res.error?.message ?? res.error));
  return res;
};

export interface SetupState {
  configId?: string;
  industry: string;
  companyDescription: string;
  onboardingState?: string;
  model?: { id: string; provider: "foundry" | "aibuilder"; endpoint: string; deployment: string; authMode: string; reasoningEffort?: string; hasKey: boolean };
  topicCount: number;
  backfillMonths: number;
}

export async function loadSetupState(): Promise<SetupState> {
  const cfg = rows(await Vox_configurationsService.getAll({ top: 1, filter: "statecode eq 0" }))[0];
  const model = rows(await Vox_aimodelsService.getAll({ select: ["vox_aimodelid","vox_provider","vox_endpoint","vox_deployment","vox_authmode","vox_reasoningeffort"], top: 1, filter: "vox_purpose eq 586200000" }))[0];
  const topics = await Vox_topicsService.getAll({ select: ["vox_topicid"], filter: "vox_status eq 586200000", count: true, top: 1 });
  return {
    configId: cfg?.vox_configurationid,
    industry: cfg?.vox_industry ?? "",
    companyDescription: cfg?.vox_companydescription ?? "",
    onboardingState: cfg?.vox_onboardingstate,
    backfillMonths: cfg?.vox_backfillmonths ?? 0,
    model: model
      ? {
          id: model.vox_aimodelid, provider: model.vox_provider === OPT(1) ? "aibuilder" : "foundry", endpoint: model.vox_endpoint ?? "", deployment: model.vox_deployment ?? "",
          authMode: model.vox_authmode ?? "apikey", reasoningEffort: model.vox_reasoningeffort, hasKey: model.vox_authmode === "apikey",
        }
      : undefined,
    topicCount: topics.count ?? rows(topics).length,
  };
}

export const discover = async () => result<DiscoverResult>(await Vox_DiscoverService.vox_Discover());

export const testModel = async (endpoint: string, deployment: string, apiKey: string, authMode: string) =>
  result<{ ok: boolean; message: string; latencyMs: number; model?: string }>(await Vox_TestModelService.vox_TestModel(endpoint, deployment, apiKey || undefined, authMode));

export const suggestTopics = async (industry: string, description: string, template?: IndustryTemplate) =>
  result<{ topics: TopicDraft[]; sampleSize: number }>(await Vox_SuggestTopicsService.vox_SuggestTopics(industry, description, template ? JSON.stringify(template.topics) : ""));

export async function loadExistingTopics(): Promise<TopicDraft[]> {
  const all = rows(await Vox_topicsService.getAll({ select: ["vox_topicid", "vox_name", "vox_description", "vox_lenses", "_vox_parenttopic_value", "vox_sortorder"], filter: "vox_status eq 586200000", orderBy: ["vox_sortorder asc"] }));
  const tops = all.filter((t) => !t._vox_parenttopic_value);
  return tops.map((t) => ({
    id: t.vox_topicid, name: t.vox_name, description: t.vox_description ?? "", lenses: t.vox_lenses ?? "Service",
    children: all.filter((c) => c._vox_parenttopic_value === t.vox_topicid).map((c) => ({ id: c.vox_topicid, name: c.vox_name, description: c.vox_description ?? "" })),
  }));
}

export interface SaveInput {
  industry: string;
  companyDescription: string;
  model: { provider: "foundry" | "aibuilder"; endpoint: string; deployment: string; apiKey?: string; authMode: string };
  sources: SourceInfo[];
  topics: TopicDraft[];
  backfillMonths: number; // 0 = none
}

/** Writes everything onboarding configures. Each step is idempotent so setup can be re-run. */
export async function saveSetup(input: SaveInput, log: (msg: string) => void) {
  const state = await loadSetupState();

  if (input.model.provider === "foundry") {
    const origin = foundryOrigin(input.model.endpoint);
    if (!origin || !input.model.deployment.trim()) throw new Error("Check the Azure resource and deployment.");
    if (input.model.authMode === "apikey" && !input.model.apiKey?.trim() &&
        (!state.model?.hasKey || foundryOrigin(state.model.endpoint) !== origin || state.model.deployment !== input.model.deployment.trim()))
      throw new Error("Enter an API key for this resource and deployment.");
  }
  log("Saving configuration…");
  const cfg: any = {
    vox_name: "Vox", vox_aiprovider: input.model.provider === "aibuilder" ? OPT(1) : OPT(0), vox_industry: input.industry, vox_companydescription: input.companyDescription,
    vox_issuewindowdays: 7, vox_repeatwindowdays: 14, vox_debounceminutes: 10,
    vox_backfillscope: input.backfillMonths > 0 ? OPT(1) : OPT(0), vox_backfillmonths: input.backfillMonths, vox_onboardingstate: "configured",
  };
  if (state.configId) ok(await Vox_configurationsService.update(state.configId, cfg));
  else ok(await Vox_configurationsService.create(cfg));

  log("Saving AI model…");
  const model: any = {
    vox_name: input.model.provider === "aibuilder" ? "Analysis (AI Builder)" : "Analysis (fast)",
    vox_provider: input.model.provider === "aibuilder" ? OPT(1) : OPT(0), vox_purpose: OPT(0),
    vox_endpoint: input.model.provider === "aibuilder" ? "aibuilder" : input.model.endpoint.trim(), vox_deployment: input.model.deployment.trim(),
    vox_authmode: input.model.provider === "aibuilder" ? "aibuilder" : input.model.authMode, vox_maxtokens: 2500, vox_reasoningeffort: "low", vox_isenabled: true,
  };
  if (input.model.authMode === "apikey" && input.model.apiKey?.trim()) model.vox_apikey = input.model.apiKey.trim();
  if (input.model.authMode !== "apikey" && state.model?.hasKey) model.vox_apikey = null;
  if (state.model) ok(await Vox_aimodelsService.update(state.model.id, model));
  else ok(await Vox_aimodelsService.create(model));

  log("Installing default prompts…");
  for (const p of Object.values(PROMPTS)) {
    const existing = rows(await Vox_prompttemplatesService.getAll({ select: ["vox_prompttemplateid"], filter: `vox_key eq '${p.key}' and vox_version eq ${p.version}`, top: 1 }));
    if (existing.length) continue;
    ok(await Vox_prompttemplatesService.create({
      vox_name: `${p.key} v${p.version}`, vox_key: p.key, vox_version: p.version, vox_isactive: true, vox_purpose: OPT(0),
      vox_systemprompt: p.system, vox_userprompt: p.user, vox_outputschema: JSON.stringify(p.schema),
    } as any));
  }

  log("Saving enrichment dimensions…");
  const dims = rows(await Vox_dimensionsService.getAll({ select: ["vox_path"] })).map((d) => d.vox_path);
  for (const d of DIMENSIONS) {
    if (dims.includes(d.path)) continue;
    ok(await Vox_dimensionsService.create({ vox_name: d.name, vox_path: d.path, vox_slot: d.slot, vox_isenabled: true, vox_insightsenabled: d.insights, vox_sortorder: d.slot } as any));
  }

  log("Saving data sources…");
  const existingSources = new Map(rows(await Vox_channelsourcesService.getAll({ select: ["vox_channelsourceid", "vox_tablelogicalname"] })).map((r) => [r.vox_tablelogicalname, r.vox_channelsourceid]));
  for (const s of input.sources) {
    const body: any = {
      vox_name: s.label, vox_tablelogicalname: s.table, vox_activitytypecode: s.typeCode, vox_isactivity: true, vox_iscustom: s.custom, vox_isenabled: s.enabled,
      vox_handler: s.handler, vox_channel: s.channel, vox_textcolumns: "subject,description", vox_recordcount: s.records < 0 ? null : s.records,
    };
    const id = existingSources.get(s.table);
    if (id) ok(await Vox_channelsourcesService.update(id, body));
    else if (s.enabled || s.recommended) ok(await Vox_channelsourcesService.create(body));
  }

  log("Saving topics…");
  await saveTopics(input.topics);

  log("Registering capture for the selected sources…");
  result(await Vox_SyncCaptureStepsService.vox_SyncCaptureSteps());

  const cfgRow = rows(await Vox_configurationsService.getAll({ top: 1, filter: "statecode eq 0" }))[0];
  if (cfgRow) ok(await Vox_configurationsService.update(cfgRow.vox_configurationid, { vox_onboardingstate: "complete" } as any));
  log("Setup saved.");
}

/** Creates/updates topics from the draft tree; topics no longer present are retired (history keeps their link). */
async function saveTopics(drafts: TopicDraft[]) {
  const existing = rows(await Vox_topicsService.getAll({ select: ["vox_topicid", "vox_name", "_vox_parenttopic_value"], filter: "vox_status eq 586200000" }));
  const keep = new Set<string>();
  let order = 0;
  const upsert = async (t: TopicDraft, parentId?: string) => {
    const body: any = { vox_name: t.name.trim(), vox_description: t.description, vox_status: OPT(0), vox_lenses: t.lenses ?? "Service", vox_sortorder: (order += 1) };
    if (parentId) body["vox_parenttopic@odata.bind"] = `/vox_topics(${parentId})`;
    const match = t.id ? existing.find((e) => e.vox_topicid === t.id) : existing.find((e) => e.vox_name === t.name.trim() && (e._vox_parenttopic_value ?? undefined) === parentId);
    let id = match?.vox_topicid as string | undefined;
    if (id) ok(await Vox_topicsService.update(id, body));
    else {
      const created = ok(await Vox_topicsService.create(body)) as any;
      id = created.data?.vox_topicid;
    }
    if (!id) throw new Error("Dataverse did not return an ID for the saved topic.");
    keep.add(id);
    return id;
  };
  for (const t of drafts) {
    const id = await upsert(t);
    for (const c of t.children ?? []) await upsert(c, id);
  }
  for (const e of existing) if (!keep.has(e.vox_topicid)) ok(await Vox_topicsService.update(e.vox_topicid, { vox_status: OPT(2) } as any));
}

/**
 * Client-driven backfill: captures history page by page for each enabled source, pacing on the analysis queue.
 * Safe to stop and restart (capture is idempotent).
 */
export async function runBackfill(
  tables: string[],
  months: number,
  onProgress: (p: { table: string; processed: number; captured: number; queue: number; done: boolean }) => void,
  shouldStop: () => boolean,
) {
  const since = new Date(Date.now() - months * 30.4 * 86_400_000).toISOString();
  for (const table of tables) {
    let cookie: string | undefined;
    let page = "1";
    let processed = 0;
    let captured = 0;
    for (;;) {
      if (shouldStop()) return;
      let queue = 0;
      for (;;) {
        const c = await loadStatusCounts();
        queue = (c.Pending ?? 0) + (c.Processing ?? 0);
        if (queue < 60 || shouldStop()) break;
        onProgress({ table, processed, captured, queue, done: false });
        await new Promise((r) => setTimeout(r, 10_000));
      }
      if (shouldStop()) return;
      const r = result<{ captured: number; processed: number; more: boolean; cookie?: string; page: number }>(await Vox_BackfillPageService.vox_BackfillPage(table, since, cookie, page));
      processed += r.processed;
      captured += r.captured;
      cookie = r.cookie ?? undefined;
      page = String(r.page);
      onProgress({ table, processed, captured, queue, done: !r.more });
      if (!r.more) break;
    }
  }
}
