import { useReportNavigate } from "../navigation/useReportNavigate";
import { useMemo } from "react";
import { useParams } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { Badge, Button, Text } from "@fluentui/react-components";
import { Sparkle20Regular } from "@fluentui/react-icons";
import { loadExamples, useCube, usePhraseFacts } from "../data/cube";
import { factSeries, inPeriod, topicFactStats, totals } from "../data/facts";
import { pctChange, topLevelOf, isNoisePhrase } from "../data/analytics";
import { filtersJson } from "../data/filters";
import type { InsightRow } from "../data/types";
import { Empty, ErrorNote, Kpi, Loading, PageHeader, Panel } from "../components/ui";
import { fmtDateTime, fmtNum, fmtPct, fmtSentiment, fmtSigned, useUi } from "../components/format";
import { SentimentLine, StackedTrend, Sunburst, WordCloud } from "../components/charts";
import { ExplainPanel } from "../components/ExplainPanel";
import { ExportButton } from "../components/ExportButton";

export function Topics() {
  const s = useUi();
  const navigate = useReportNavigate();
  const { data, error } = useCube();
  const view = useMemo(() => {
    if (!data) return null;
    const cur = inPeriod(data.all, data.period);
    const prev = inPeriod(data.all, data.prevPeriod);
    const top = topicFactStats(cur, prev, data.topics);
    const leaf = topicFactStats(cur, prev, data.topics, false);
    const sun = top.map((t) => ({
      name: t.name, id: t.topicId, value: t.n,
      children: leaf.filter((l) => l.topicId !== t.topicId && data.topics.get(l.topicId)?.parentId === t.topicId).map((l) => ({ name: l.name, value: l.n, id: l.topicId })),
    }));
    return { top, sun };
  }, [data]);
  if (error) return <ErrorNote error={error} />;
  if (!view) return <Loading />;
  return (
    <div className={s.page}>
      <PageHeader title="Topics" subtitle="Why customers are getting in touch. Click any topic to drill in." />
      <div className={s.halves}>
        <Panel title="Topic mix"><Sunburst data={view.sun} onClick={(id) => navigate(`/topics/${id}`)} /></Panel>
        <Panel title="All topics" action={<ExportButton filename="vox-topics" rows={view.top.map((t) => ({ topic: t.name, conversations: t.n, share: t.share.toFixed(3), change: t.change?.toFixed(3) ?? "", sentiment: t.avgSentiment?.toFixed(2) ?? "", repeatRate: t.repeatRate.toFixed(3), effort: t.avgEffort?.toFixed(2) ?? "" }))} />}>
          <table className={s.table}>
            <thead><tr><th>Topic</th><th>Conversations</th><th>Change</th><th>Sentiment</th><th>Repeat</th><th>Effort</th></tr></thead>
            <tbody>
              {view.top.map((t) => (
                <tr key={t.topicId} data-link onClick={() => navigate(`/topics/${t.topicId}`)}>
                  <td>{t.name}</td>
                  <td>{fmtNum(t.n)} <Text size={200} className={s.muted}>({fmtPct(t.share)})</Text></td>
                  <td>{fmtSigned(t.change)}</td>
                  <td>{fmtSentiment(t.avgSentiment)}</td>
                  <td>{fmtPct(t.repeatRate)}</td>
                  <td>{t.avgEffort?.toFixed(1) ?? "–"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      </div>
    </div>
  );
}

export function TopicDetail() {
  const s = useUi();
  const navigate = useReportNavigate();
  const { id } = useParams();
  const { data, error, filters } = useCube();
  const phrases = usePhraseFacts("phrase");
  const frictions = usePhraseFacts("friction");
  const scoped = { ...filters, topics: id ? [id] : [] };
  const recent = useQuery({ queryKey: ["examples", "topic", id, filters], queryFn: () => loadExamples(scoped, { order: "vox_startedon desc", top: 15 }), enabled: !!id });

  const view = useMemo(() => {
    if (!data || !id) return null;
    const inTopic = (t?: string) => t === id || topLevelOf(t, data.topics) === id;
    const all = data.all.filter((f) => inTopic(f.topicId));
    const cur = inPeriod(all, data.period);
    const prev = inPeriod(all, data.prevPeriod);
    const ph = new Map<string, number>();
    for (const x of phrases.data ?? []) if (inTopic(x.topicId) && x.date >= data.period.from && x.date < data.period.to && !isNoisePhrase(x.text)) ph.set(x.text, (ph.get(x.text) ?? 0) + x.count);
    const fr = new Map<string, { n: number; c: number }>();
    for (const x of frictions.data ?? []) if (inTopic(x.topicId) && x.date >= data.period.from && x.date < data.period.to) {
      const e = fr.get(x.text) ?? { n: 0, c: 0 };
      fr.set(x.text, { n: e.n + x.count, c: e.c + x.customers });
    }
    return {
      topic: data.topics.get(id), k: totals(cur), kp: totals(prev),
      trend: factSeries(cur, data.period, (f) => f.channel ?? "Other"),
      sentiment: factSeries(cur, data.period, () => "s", (fs) => totals(fs).avgSentiment ?? NaN).points.map((p) => ({ date: p.date as string, value: Number.isNaN(p.s as number) ? null : (p.s as number) })),
      phrases: [...ph].map(([text, value]) => ({ text, value })).sort((a, b) => b.value - a.value).slice(0, 40),
      frictions: [...fr].sort((a, b) => b[1].c - a[1].c).slice(0, 8),
      subtopics: topicFactStats(cur, prev, data.topics, false).filter((t) => t.topicId !== id),
    };
  }, [data, id, phrases.data, frictions.data]);

  if (error) return <ErrorNote error={error} />;
  if (!view) return <Loading />;
  const { k, kp } = view;
  return (
    <div className={s.page}>
      <PageHeader title={view.topic?.name ?? "Topic"} subtitle={view.topic?.description}>
        <Button onClick={()=>navigate("/priorities?focus="+id)}>Review priorities</Button>
        <Button appearance="primary" icon={<Sparkle20Regular />} onClick={() => navigate(`/ask?q=${encodeURIComponent(`What is driving conversations about ${view.topic?.name ?? "this topic"}, and what should we do about it?`)}&topic=${id}`)}>
          Ask Vox about this topic
        </Button>
      </PageHeader>
      <div className={s.grid}>
        <Kpi label="Conversations" value={fmtNum(k.n)} change={pctChange(k.n, kp.n)} />
        <Kpi label="Repeat contact rate" value={fmtPct(k.repeatRate)} change={pctChange(k.repeatRate, kp.repeatRate)} />
        <Kpi label="Negative" value={fmtPct(k.negativeShare)} change={pctChange(k.negativeShare, kp.negativeShare)} />
        <Kpi label="Average sentiment" value={fmtSentiment(k.avgSentiment)} higherIsBad={false} />
        <Kpi label="Customer effort" value={k.avgEffort ? k.avgEffort.toFixed(1) : "–"} />
        <Kpi label="At-risk customers" value={fmtNum(k.churn)} change={pctChange(k.churn, kp.churn)} />
      </div>
      <div className={s.two}>
        <Panel title="Volume by channel"><StackedTrend points={view.trend.points} series={view.trend.series} /></Panel>
        <Panel title="Phrases">{view.phrases.length ? <WordCloud words={view.phrases} onClick={(w) => navigate(`/conversations?q=${encodeURIComponent(w)}&topic=${id}`)} /> : <Empty>No phrases yet.</Empty>}</Panel>
      </div>
      <div className={s.halves}>
        <Panel title="What's driving this topic">
          {id && <ExplainPanel kind="topic-change" topicId={id} filtersJson={filtersJson(scoped)} title="AI summary of recent conversations" />}
        </Panel>
        <Panel title="Sentiment over time"><SentimentLine points={view.sentiment} /></Panel>
      </div>
      <div className={s.halves}>
        <Panel title="Frictions customers mention">
          {view.frictions.length === 0 && <Empty>No frictions detected.</Empty>}
          {view.frictions.map(([name, x]) => (
            <div key={name} style={{ padding: "4px 0" }}><Text weight="semibold">{name}</Text> <Text size={200} className={s.muted}>· {x.c} customers · {x.n} mentions</Text></div>
          ))}
        </Panel>
        <Panel title="Subtopics">
          {view.subtopics.length === 0 ? <Empty>No subtopics.</Empty> : (
            <table className={s.table}>
              <thead><tr><th>Subtopic</th><th>Conversations</th><th>Change</th><th>Sentiment</th></tr></thead>
              <tbody>
                {view.subtopics.map((t) => (
                  <tr key={t.topicId} data-link onClick={() => navigate(`/topics/${t.topicId}`)}>
                    <td>{t.name}</td><td>{t.n}</td><td>{fmtSigned(t.change)}</td><td>{fmtSentiment(t.avgSentiment)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Panel>
      </div>
      <Panel title="Recent conversations"><ConversationList rows={recent.data ?? []} loading={recent.isLoading} /></Panel>
    </div>
  );
}

export function ConversationList({ rows, loading }: { rows: InsightRow[]; loading?: boolean }) {
  const s = useUi();
  const navigate = useReportNavigate();
  if (!rows.length) return <Empty>{loading ? "Loading…" : "No conversations."}</Empty>;
  return (
    <table className={s.table}>
      <thead><tr><th>When</th><th>Reason for contact</th><th>Channel</th><th>Location</th><th>Sentiment</th><th></th></tr></thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.id} data-link onClick={() => navigate(`/conversations/${r.id}`)}>
            <td style={{ whiteSpace: "nowrap" }}>{fmtDateTime(r.startedOn)}</td>
            <td>{r.reason ?? r.name}</td>
            <td>{r.channel}</td>
            <td>{r.city ?? "–"}</td>
            <td>{fmtSentiment(r.sentiment)}</td>
            <td>{r.isRepeat && <Badge appearance="tint" color="warning">Repeat</Badge>}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
