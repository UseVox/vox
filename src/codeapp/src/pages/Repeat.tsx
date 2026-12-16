import { useReportNavigate } from "../navigation/useReportNavigate";
import { useMemo } from "react";

import { useQuery } from "@tanstack/react-query";
import { Text, Button } from "@fluentui/react-components";
import { loadChannelPaths, loadTopIssues, useCube } from "../data/cube";
import { factSeries, inPeriod, topicFactStats, totals } from "../data/facts";
import { pctChange } from "../data/analytics";
import { filtersJson } from "../data/filters";
import { Empty, ErrorNote, Kpi, Loading, PageHeader, Panel } from "../components/ui";
import { fmtPct, fmtSentiment, useUi } from "../components/format";
import { Chart, HBar } from "../components/charts";
import { ExplainPanel } from "../components/ExplainPanel";

export function Repeat() {
  const s = useUi();
  const navigate = useReportNavigate();
  const { data, error, filters } = useCube();
  const issues = useQuery({ queryKey: ["issues", filters.period], queryFn: () => loadTopIssues(filters.period.from, filters.period.to) });
  const paths = useQuery({ queryKey: ["paths", filters.period], queryFn: () => loadChannelPaths(filters.period.from, filters.period.to) });
  const view = useMemo(() => {
    if (!data) return null;
    const cur = inPeriod(data.all, data.period);
    const prev = inPeriod(data.all, data.prevPeriod);
    const k = totals(cur);
    return {
      k, kp: totals(prev),
      byTopic: topicFactStats(cur, prev, data.topics).filter((t) => t.n >= 5).sort((a, b) => b.repeatRate - a.repeatRate),
      trend: factSeries(cur, data.period, () => "r", (fs) => { const t = totals(fs); return t.n ? Math.round(t.repeatRate * 100) : NaN; }).points,
    };
  }, [data]);
  if (error) return <ErrorNote error={error} />;
  if (!view) return <Loading />;
  const worst = view.byTopic[0];
  return (
    <div className={s.page}>
      <PageHeader title="Repeat & effort" subtitle="Flags combine customer reports and multiple inbound contacts on one issue. Review observed versus reported evidence in Today.">
        <Button appearance="primary" onClick={()=>navigate("/priorities?outcome=repeat")}>Plan improvements →</Button>
      </PageHeader>
      <div className={s.grid}>
        <Kpi label="Repeat contact rate" value={fmtPct(view.k.repeatRate)} change={pctChange(view.k.repeatRate, view.kp.repeatRate)} />
        <Kpi label="Repeat contacts" value={String(Math.round(view.k.repeatRate * view.k.n))} />
        <Kpi label="Customer effort" value={view.k.avgEffort ? view.k.avgEffort.toFixed(1) : "–"} change={view.k.avgEffort && view.kp.avgEffort ? pctChange(view.k.avgEffort, view.kp.avgEffort) : undefined} />
        <Kpi label="Sentiment of repeat-heavy topics" value={fmtSentiment(worst?.avgSentiment)} higherIsBad={false} />
      </div>
      <div className={s.halves}>
        <Panel title="Repeat rate by topic">
          <HBar data={view.byTopic.map((t) => ({ name: t.name, value: Math.round(t.repeatRate * 100), id: t.topicId }))} valueFormatter={(v) => `${v}%`} onClick={(id) => navigate(`/topics/${id}`)} />
        </Panel>
        <Panel title="Repeat rate over time">
          <Chart height={260} option={{ tooltip: { trigger: "axis" }, grid: { left: 36, right: 12, top: 12, bottom: 24 }, xAxis: { type: "category", data: view.trend.map((p) => (p.date as string).slice(5)) }, yAxis: { type: "value", axisLabel: { formatter: "{value}%" } }, series: [{ type: "line", smooth: true, connectNulls: true, data: view.trend.map((p) => (Number.isNaN(p.r as number) ? null : p.r)), areaStyle: { opacity: 0.12 } }] }} />
        </Panel>
      </div>
      {worst && <Panel><ExplainPanel kind="reduce-repeat" topicId={worst.topicId} filtersJson={filtersJson(filters)} title={`How to reduce repeat contacts about ${worst.name} (highest repeat rate)`} /></Panel>}
      <Text className={s.muted}>Issue history uses the last contact date and includes all channels and topics.</Text>
      <div className={s.halves}>
        <Panel title="How customers move between channels" action={<Text size={200} className={s.muted}>issues with more than one contact</Text>}>
          {(paths.data ?? []).length === 0 ? <Empty>{paths.isLoading ? "Loading…" : "No multi-contact issues."}</Empty> : (
            <HBar data={(paths.data ?? []).slice(0, 10).map(([p, n]) => ({ name: p, value: n }))} />
          )}
        </Panel>
        <Panel title="Issues needing the most contacts">
          {(issues.data ?? []).length === 0 ? <Empty>{issues.isLoading ? "Loading…" : "None."}</Empty> : (
            <table className={s.table}>
              <thead><tr><th>Issue</th><th>Contacts</th><th>Path</th></tr></thead>
              <tbody>
                {(issues.data ?? []).map((i) => (
                  <tr key={i.vox_issueid} data-link onClick={() => navigate(`/issues/${i.vox_issueid}`)}>
                    <td>{i.vox_summary ?? i.vox_name}</td><td>{i.vox_contactcount}</td><td><Text size={200}>{i.vox_channelpath}</Text></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Panel>
      </div>
    </div>
  );
}
