import { Vox_AskService } from "../generated/services/Vox_AskService";
import { Vox_ExplainService } from "../generated/services/Vox_ExplainService";

/* eslint-disable @typescript-eslint/no-explicit-any */

export interface Citation { n: number; id: string; title?: string; date?: string; channel?: string; topic?: string }
export interface AskResult {
  answer: string;
  citations: Citation[];
  followUps: string[];
  scope: { from: string; to: string; description: string; conversations: number; restated?: string };
  elapsedMs: number;
}
export interface ExplainResult {
  summary: string;
  items: { title: string; detail: string; citations: Citation[] }[];
  current: number;
  previous: number;
  generatedOn: string;
  basedOn: number;
}

function parse<T>(res: { success: boolean; data: any; error?: any }): T {
  if (!res.success) {
    const msg = res.error?.message ?? res.error?.toString?.() ?? "Request failed";
    throw new Error(String(msg).replace(/^.*?InvalidPluginExecutionException:\s*/, ""));
  }
  const raw = res.data?.ResultJson ?? res.data?.resultjson ?? res.data;
  return (typeof raw === "string" ? JSON.parse(raw) : raw) as T;
}

export async function ask(question: string, filtersJson: string, history: { q: string; a: string }[]): Promise<AskResult> {
  const h = JSON.stringify(history.slice(-3).map((x) => ({ q: x.q, a: x.a.slice(0, 600) })));
  return parse<AskResult>(await Vox_AskService.vox_Ask(question, filtersJson, h));
}

export async function explain(kind: "topic-change" | "reduce-repeat", topicId: string, filtersJson: string, force = false): Promise<ExplainResult> {
  return parse<ExplainResult>(await (Vox_ExplainService as any).vox_Explain(kind, topicId, filtersJson, force));
}
