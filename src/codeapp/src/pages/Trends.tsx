import { useReportNavigate } from "../navigation/useReportNavigate";
import { useMemo } from "react";

import { useCube } from "../data/cube";
import { groupFacts, totals } from "../data/facts";
import { DAY, lastNDays, topLevelOf } from "../data/analytics";
import { ErrorNote, Loading, PageHeader, Panel } from "../components/ui";
import { useUi } from "../components/format";
import { Chart, SentimentLine, StackedArea } from "../components/charts";

const weekKey = (d: Date) => {
  const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  x.setUTCDate(x.getUTCDate() - ((x.getUTCDay() + 6) % 7));
  return x.toISOString().slice(0, 10);
};

/** Twelve months, week by week: topic heatmap, volume by channel, sentiment and repeat rate. */
export function Trends() {
  const s = useUi();
  const navigate = useReportNavigate();
  const { data, error } = useCube();
  const view = useMemo(() => {
    if (!data) return null;
    const period = lastNDays(364);
    const rows = data.all.filter((f) => f.date >= period.from && f.date < period.to);
    const weeks: string[] = [];
    for (let t = period.from.getTime(); t < period.to.getTime(); t += 7 * DAY) { const k = weekKey(new Date(t)); if (!weeks.includes(k)) weeks.push(k); }
    const tops = [...data.topics.values()].filter((t) => !t.parentId);
    const cells = groupFacts(rows, (f) => `${topLevelOf(f.topicId, data.topics) ?? ""}|${weekKey(f.date)}`);
    const heat: [number, number, number][] = [];
    tops.forEach((t, y) => weeks.forEach((w, x) => heat.push([x, y, totals(cells.get(`${t.id}|${w}`) ?? []).n])));
    const byWeek = groupFacts(rows, (f) => weekKey(f.date));
    const channels = [...new Set(rows.map((f) => f.channel ?? "Other"))].sort();
    const chanPoints = weeks.map((w) => {
      const g = groupFacts(byWeek.get(w) ?? [], (f) => f.channel ?? "Other");
      return Object.fromEntries([["date", w], ...channels.map((c) => [c, totals(g.get(c) ?? []).n])]);
    });
    const sentiment = weeks.map((w) => ({ date: w, value: totals(byWeek.get(w) ?? []).avgSentiment ?? null }));
    const repeat = weeks.map((w) => { const t = totals(byWeek.get(w) ?? []); return { date: w, value: t.n ? t.repeatRate : null }; });
    return { weeks, tops, heat, max: Math.max(1, ...heat.map((h) => h[2])), chanPoints, channels, sentiment, repeat };
  }, [data]);
  if (error) return <ErrorNote error={error} />;
  if (!view) return <Loading />;
  return (
    <div className={s.page}>
      <PageHeader title="Trends" subtitle="Twelve months of what customers have been talking about, week by week." />
      <Panel title="Topics by week">
        <Chart
          height={Math.max(260, view.tops.length * 28 + 80)}
          onClick={(p) => navigate(`/topics/${view.tops[(p.data as number[])[1]].id}?range=90d`)}
          option={{
            tooltip: { position: "top", formatter: (p: unknown) => { const d = (p as { data: number[] }).data; return `${view.tops[d[1]].name}<br/>Week of ${view.weeks[d[0]]}: ${d[2]}`; } },
            grid: { left: 8, right: 8, top: 8, bottom: 56, containLabel: true },
            xAxis: { type: "category", data: view.weeks.map((w) => w.slice(5)), splitArea: { show: true }, axisLabel: { interval: 3 } },
            yAxis: { type: "category", data: view.tops.map((t) => t.name), inverse: true, splitArea: { show: true } },
            visualMap: { min: 0, max: view.max, calculable: true, orient: "horizontal", left: "center", bottom: 0, inRange: { color: ["#f4f2ff", "#5b3df5"] } },
            series: [{ type: "heatmap", data: view.heat }],
          }}
        />
      </Panel>
      <Panel title="Weekly volume by channel"><StackedArea points={view.chanPoints} series={view.channels} /></Panel>
      <div className={s.halves}>
        <Panel title="Average customer sentiment by week"><SentimentLine points={view.sentiment} height={220} /></Panel>
        <Panel title="Repeat contact rate by week">
          <Chart height={220} option={{ tooltip: { trigger: "axis", valueFormatter: (v: unknown) => `${Math.round(Number(v) * 100)}%` }, grid: { left: 40, right: 12, top: 12, bottom: 24 }, xAxis: { type: "category", data: view.repeat.map((r) => r.date.slice(5)) }, yAxis: { type: "value", axisLabel: { formatter: (v: number) => `${Math.round(v * 100)}%` } }, series: [{ type: "line", smooth: true, data: view.repeat.map((r) => r.value), areaStyle: { opacity: 0.12 } }] }} />
        </Panel>
      </div>
    </div>
  );
}
