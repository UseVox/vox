import { useReportNavigate } from "../navigation/useReportNavigate";
import { useMemo } from "react";
import { useParams } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { Text } from "@fluentui/react-components";
import { useFilters } from "../data/filters";
import { loadExamples } from "../data/cube";
import { loadName, useTopics } from "../data/loaders";
import { kpis, topLevelOf } from "../data/analytics";
import { ErrorNote, Empty, Kpi, Loading, PageHeader, Panel } from "../components/ui";
import { fmtNum, fmtPct, fmtSentiment, useUi } from "../components/format";
import { HBar, SentimentLine } from "../components/charts";
import { RecordLink } from "../navigation/RecordLink";
import { AccountName } from "./Customers";
import { ConversationList } from "./Topics";

export function Account({ entity = "account" }: {entity?: "account" | "contact" | "case"}) {
  const s = useUi();
  const navigate = useReportNavigate();
  const { id } = useParams();
  const topics = useTopics();
  const { filters } = useFilters();
  const valid = !!id && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id);
  const contact = useQuery({queryKey:["contact-name",id],queryFn:()=>loadName("contact",id!),enabled:valid && entity==="contact"});
  const rows = useQuery({
    queryKey: ["record-insights", entity, id, filters],
    queryFn: () => loadExamples(filters, { order: "vox_startedon desc", top: 500, extra: `_vox_${entity}_value eq ${id}` }),
    enabled: valid,
  });
  const view = useMemo(() => {
    if (!rows.data || !topics.data) return null;
    const r = rows.data;
    const byTopic = new Map<string, number>();
    for (const x of r) { const t = topLevelOf(x.topicId, topics.data) ?? "unclassified"; byTopic.set(t, (byTopic.get(t) ?? 0) + 1); }
    const byMonth = new Map<string, number[]>();
    for (const x of r) if (x.sentiment !== undefined) { const m = x.startedOn.toISOString().slice(0, 7); byMonth.set(m, [...(byMonth.get(m) ?? []), x.sentiment]); }
    return {
      k: kpis(r), contacts: new Set(r.map((x) => x.contactId).filter(Boolean)).size,
      topics: [...byTopic].map(([tid, n]) => ({ id: tid, name: topics.data!.get(tid)?.name ?? "Unclassified", value: n })).sort((a, b) => b.value - a.value),
      sentiment: [...byMonth].sort().map(([m, xs]) => ({ date: m, value: xs.reduce((a, b) => a + b, 0) / xs.length })),
    };
  }, [rows.data, topics.data]);
  if (!valid) return <Empty>Invalid record link.</Empty>;
  if (rows.error || topics.error) return <ErrorNote error={rows.error ?? topics.error}/>;
  if (!view) return <Loading />;
  const title = entity === "account" ? <AccountName id={id} /> : entity === "contact" ? contact.data || "Contact" : "Case conversations";
  return (
    <div className={s.page}>
      <PageHeader title={title} subtitle={`${view.k.conversations===500 ? "Latest " : ""}${fmtNum(view.k.conversations)} conversations · ${view.contacts} linked contacts`}>
        <RecordLink entity={entity==="case"?"incident":entity} id={id} label="Open in Dynamics 365" />
      </PageHeader>
      <div className={s.grid}>
        <Kpi label="Conversations" value={fmtNum(view.k.conversations)} />
        <Kpi label="Negative" value={fmtPct(view.k.negativeShare)} />
        <Kpi label="Repeat contact rate" value={fmtPct(view.k.repeatRate)} />
        <Kpi label="Average sentiment" value={fmtSentiment(view.k.avgSentiment)} higherIsBad={false} />
        <Kpi label="High churn-risk conversations" value={fmtNum(view.k.highChurnRisk)} />
      </div>
      <div className={s.halves}>
        <Panel title="What they contact you about">{view.topics.length ? <HBar data={view.topics} onClick={(t) => navigate(`/topics/${t}`)} /> : <Empty>None.</Empty>}</Panel>
        <Panel title="Sentiment by month"><SentimentLine points={view.sentiment} /></Panel>
      </div>
      <Panel title="Conversations"><ConversationList rows={rows.data ?? []} /></Panel>
      <Text size={200} className={s.muted}>Shows conversations you have access to in Dynamics 365.</Text>
    </div>
  );
}
