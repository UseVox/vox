import { TaskButton } from "../components/TaskButton";
import { useReportNavigate } from "../navigation/useReportNavigate";
import { useRef } from "react";
import { useParams, useSearchParams } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { Badge, Button, Input, Text } from "@fluentui/react-components";
import { Search20Regular } from "@fluentui/react-icons";
import { loadInsight, loadInsightSignals, loadIssue, loadIssueInsights, loadName, toInsight, useTopics } from "../data/loaders";
import { loadExamples, searchFilter } from "../data/cube";
import { useFilters } from "../data/filters";
import { Empty, ErrorNote, Loading, PageHeader, Panel, PeriodPicker } from "../components/ui";
import { fmtDateTime, fmtNum, fmtSentiment, useUi } from "../components/format";
import { RecordLink } from "../navigation/RecordLink";
import { ConversationList } from "./Topics";
import { ExportButton } from "../components/ExportButton";

export function Conversations() {
  const s = useUi();
  const [params, setParams] = useSearchParams();
  const risk = params.get("risk") === "1";
  const q = params.get("q") ?? "";
  const { filters } = useFilters();
  const input = useRef<HTMLInputElement>(null);
  const rows = useQuery({
    queryKey: ["search", q, filters, risk],
    queryFn: () => loadExamples(filters, { order: "vox_startedon desc", top: 200, extra: [searchFilter(q), risk && "vox_churnrisk ge 0.6"].filter(Boolean).join(" and ") }),
  });
  const submit = () => setParams((p) => { const text = input.current?.value ?? ""; if (text.trim()) p.set("q", text.trim()); else p.delete("q"); return p; });
  return (
    <div className={s.page}>
      <PageHeader title="Conversations" subtitle={rows.data ? `${fmtNum(rows.data.length)}${rows.data.length === 200 ? "+" : ""} conversations match` : "Searching…"} />
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <Input contentBefore={<Search20Regular />} placeholder="Search reasons, phrases, titles…" key={q} ref={input} defaultValue={q} onKeyDown={(e) => e.key === "Enter" && submit()} style={{ minWidth: "min(100%,360px)" }} />
        {risk && <Button onClick={() => setParams(p => {p.delete("risk"); return p;})}>Churn risk ≥ 0.60 ×</Button>}
        <Button onClick={submit}>Search</Button>
      </div>
      {rows.error && <ErrorNote error={rows.error} />}
      <Panel action={<ExportButton filename="vox-conversations" rows={(rows.data ?? []).map((r) => ({ date: r.startedOn, reason: r.reason ?? r.name, channel: r.channel, location: r.city ?? "", sentiment: r.sentiment ?? "", effort: r.effort ?? "", repeat: r.isRepeat, outcome: r.outcome ?? "", id: r.id }))} />}>
        <ConversationList rows={rows.data ?? []} loading={rows.isLoading} />
        {rows.data?.length === 200 && <Text size={200} className={s.muted}>Showing the 200 most recent. Refine your search or filters to see more.</Text>}
      </Panel>
    </div>
  );
}

const SIGNAL_COLOR: Record<string, "danger" | "warning" | "success" | "informative" | "important"> = {
  Friction: "warning", "Churn risk": "danger", Chasing: "danger", "Repeat contact": "danger", Praise: "success", Compliment: "success",
  "Competitor mention": "important", "Pricing concern": "important", Objection: "important",
};

export function ConversationDetail() {
  const s = useUi();
  const navigate = useReportNavigate();
  const { id } = useParams();
  const topics = useTopics();
  const insight = useQuery({ queryKey: ["insight", id], queryFn: () => loadInsight(id!), enabled: !!id });
  const signals = useQuery({ queryKey: ["insightSignals", id], queryFn: () => loadInsightSignals(id!), enabled: !!id });
  const r = insight.data ? { ...toInsight(insight.data), summary: insight.data.vox_summary } : undefined;
  const issue = useQuery({ queryKey: ["issueInsights", r?.issueId], queryFn: () => loadIssueInsights(r!.issueId!), enabled: !!r?.issueId });
  const customerName = useQuery({
    queryKey: ["name", r?.contactId ?? r?.accountId],
    queryFn: () => (r!.contactId ? loadName("contact", r!.contactId) : loadName("account", r!.accountId!)),
    enabled: !!(r?.contactId || r?.accountId),
  });

  if (insight.error) return <ErrorNote error={insight.error} />;
  if (!r) return <Loading label="Loading conversation…" />;
  const topicName = r.topicId ? topics.data?.get(r.topicId)?.name : undefined;
  // Thread keys (email:ci:…, email:case:…) don't carry an activity id; those link to the case instead.
  const activityId = r.lastActivityId ?? r.activityKey?.match(/^[a-z_]+:([0-9a-f-]{36})$/i)?.[1];

  return (
    <div className={s.page}>
      <PageHeader title={r.reason ?? r.name} subtitle={`${r.channel}${r.direction ? " · "+r.direction : ""} · ${fmtDateTime(r.startedOn)}${customerName.data ? ` · ${customerName.data}` : ""}${r.city ? ` · ${r.city}` : ""}`}>
        <TaskButton subject="Follow up on customer conversation" route={"/conversations/"+id} />
        <RecordLink entity={r.activityType ?? "email"} id={activityId} label="Open activity" />
        <RecordLink entity="contact" id={r.contactId} label="Contact" />
        <RecordLink entity="account" id={r.accountId} label="Account" />
        <RecordLink entity="opportunity" id={r.opportunityId} label="Opportunity" />
        <RecordLink entity="incident" id={r.caseId} label="Case" />
      </PageHeader>
      <div className={s.two}>
        <Panel title="Summary">
          <Text>{r.summary}</Text>
          {r.evidence?.cause&&<p><b>Reported cause</b> · {r.evidence.cause}<br/>“{r.evidence.quote}”</p>}
          {r.evidence?.commitments.map((c,i)=><p key={i}><b>{c.action} · {c.state}</b> {c.due} {c.who}<br/>“{c.quote}”</p>)}
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
            {topicName && <Badge appearance="tint" style={{ cursor: "pointer" }} onClick={() => navigate(`/topics/${r.topicId}`)}>{topicName}</Badge>}
            <Badge appearance="tint" color={(r.sentiment ?? 0) <= -0.15 ? "danger" : (r.sentiment ?? 0) >= 0.15 ? "success" : "informative"}>Sentiment {fmtSentiment(r.sentiment)}</Badge>
            {r.effort && <Badge appearance="tint">Effort {r.effort}/5</Badge>}
            {r.outcome && <Badge appearance="tint">{r.outcome}</Badge>}
            {r.isRepeat && <Badge appearance="tint" color="warning">Repeat contact</Badge>}
            {(r.churnRisk ?? 0) >= 0.6 && <Badge appearance="tint" color="danger">Churn risk {Math.round(r.churnRisk! * 100)}%</Badge>}
          </div>
          {r.keyPhrases.length > 0 && <Text size={200} className={s.muted}>Phrases: {r.keyPhrases.join(" · ")}</Text>}
        </Panel>
        <Panel title="Customer journey">
          <div style={{display:"flex", gap:6, flexWrap:"wrap"}}>
            {r.contactId && <Button size="small" onClick={()=>navigate("/contacts/"+r.contactId)}>Contact history</Button>}
            {r.accountId && <Button size="small" onClick={()=>navigate("/accounts/"+r.accountId)}>Account history</Button>}
            {r.caseId && <Button size="small" onClick={()=>navigate("/cases/"+r.caseId)}>Case history</Button>}
          </div>
          {!r.issueId && <Empty>No linked issue.</Empty>}
          {issue.data?.map((x) => (
            <div key={x.id} style={{ padding: "4px 0", cursor: x.id === r.id ? "default" : "pointer", fontWeight: x.id === r.id ? 600 : 400 }} onClick={() => x.id !== r.id && navigate(`/conversations/${x.id}`)}>
              <Text size={200} className={s.muted}>{fmtDateTime(x.startedOn)} · {x.channel}</Text>
              <br />
              <Text>{x.reason ?? x.name}</Text>
            </div>
          ))}
        </Panel>
      </div>
      <Panel title="Evidence">
        {signals.data?.length === 0 && <Empty>No signals.</Empty>}
        {signals.data?.map((sig) => (
          <div key={sig.id} style={{ padding: "6px 0" }}>
            <Badge appearance="tint" color={SIGNAL_COLOR[sig.type] ?? "informative"}>{sig.type}</Badge> <Text weight="semibold">{sig.name}</Text>
            {sig.quote && <div className={s.quote} style={{ marginTop: 4 }}>“{sig.quote}”</div>}
          </div>
        ))}
      </Panel>
    </div>
  );
}

export function IssueDetail() {
  const s = useUi();
  const { id } = useParams();
  const issue = useQuery({ queryKey: ["issue", id], queryFn: () => loadIssue(id!), enabled: !!id });
  const rows = useQuery({ queryKey: ["issueInsights", id], queryFn: () => loadIssueInsights(id!), enabled: !!id });
  if (issue.error) return <ErrorNote error={issue.error} />;
  if (!issue.data || !rows.data) return <Loading label="Loading issue…" />;
  const i = issue.data;
  return (
    <div className={s.page}>
      <PageHeader title={i.vox_name} subtitle={`${i.vox_contactcount ?? rows.data.length} contacts · ${i.vox_channelpath ?? ""}`}>
        <RecordLink entity="incident" id={i._vox_case_value} label="Open case" />
      </PageHeader>
      <Panel title="Every contact about this issue">
        <ConversationList rows={[...rows.data].reverse()} />
      </Panel>
    </div>
  );
}

export { PeriodPicker };
