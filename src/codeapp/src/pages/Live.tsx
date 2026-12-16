import { useReportNavigate } from "../navigation/useReportNavigate";
import { useMemo } from "react";

import { useQuery } from "@tanstack/react-query";
import { Text } from "@fluentui/react-components";
import { loadExamples, useIntervals } from "../data/cube";
import { useTopics } from "../data/loaders";
import { useFilters } from "../data/filters";
import { DAY, topLevelOf } from "../data/analytics";
import { Empty, ErrorNote, Kpi, Loading, PageHeader, Panel } from "../components/ui";
import { fmtDateTime, fmtSigned, useUi } from "../components/format";
import { Chart } from "../components/charts";
import { ConversationList } from "./Topics";

/** Today vs a typical same weekday (mean of the previous 4), by hour; topics running hot; latest conversations. Refreshes every minute. */
export function Live() {
  const s = useUi();
  const navigate = useReportNavigate();
  const { filters } = useFilters();
  const {data: topicMap, error: topicError} = useTopics();
  const intervals = useIntervals();
  const startToday = useMemo(() => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; }, []);
  const today = useQuery({
    queryKey: ["live", filters],
    queryFn: () => loadExamples(filters, { order: "vox_startedon desc", top: 2000, from: startToday, to: new Date(Date.now() + 60_000) }),
    refetchInterval: 60_000,
  });

  const view = useMemo(() => {
    if (!today.data || !intervals.data || !topicMap) return null;
    const now = new Date();
    const hours = [...Array(24).keys()];
    const typical = hours.map((h) => {
      let sum = 0;
      for (let w = 1; w <= 4; w++) {
        const from = startToday.getTime() - w * 7 * DAY + h * 3_600_000;
        sum += intervals.data!.filter((x) => x.bucket.getTime() >= from && x.bucket.getTime() < from + 3_600_000).reduce((a, x) => a + x.n, 0);
      }
      return sum / 4;
    });
    const actual = hours.map((h) => (h <= now.getHours() ? today.data!.filter((r) => r.startedOn.getHours() === h).length : null));
    const expectedSoFar = typical.slice(0, now.getHours() + 1).reduce((a, b) => a + b, 0);
    // topics today vs average day (last 28 days, from 15-minute rollups)
    const base = new Map<string, number>();
    for (const x of intervals.data) if (x.bucket.getTime() >= startToday.getTime() - 28 * DAY && x.bucket < startToday) {
      const t = topLevelOf(x.topicId, topicMap) ?? "";
      base.set(t, (base.get(t) ?? 0) + x.n);
    }
    const cur = new Map<string, number>();
    for (const r of today.data) { const t = topLevelOf(r.topicId, topicMap) ?? ""; cur.set(t, (cur.get(t) ?? 0) + 1); }
    const hot = [...cur].map(([id, n]) => { const b = (base.get(id) ?? 0) / 28; return { id, n, name: topicMap!.get(id)?.name ?? "Unclassified", change: b ? (n - b) / b : undefined }; })
      .sort((a, b) => (b.change ?? 99) - (a.change ?? 99));
    return { typical, actual, expectedSoFar, hot, now };
  }, [today.data, intervals.data, topicMap, startToday]);

  if (today.error || topicError || intervals.error) return <ErrorNote error={today.error ?? topicError ?? intervals.error} />;
  if (!view) return <Loading />;
  const n = today.data!.length;
  const vs = view.expectedSoFar ? (n - view.expectedSoFar) / view.expectedSoFar : undefined;
  return (
    <div className={s.page}>
      <PageHeader title="Live operations" subtitle={`Today so far · updated ${fmtDateTime(view.now)} · refreshes every minute · new conversations appear within 15 minutes`} />
      <div className={s.grid}>
        <Kpi label="Conversations today" value={String(n)} change={vs} hint={`Typical by now: ${view.expectedSoFar.toFixed(0)}`} />
        <Kpi label="Negative today" value={String(today.data!.filter((r) => (r.sentiment ?? 0) <= -0.15).length)} />
        <Kpi label="Repeat contacts today" value={String(today.data!.filter((r) => r.isRepeat).length)} />
        <Kpi label="At risk today" value={String(today.data!.filter((r) => (r.churnRisk ?? 0) >= 0.6).length)} />
      </div>
      <Panel title="Today vs a typical day">
        <Chart height={260} option={{
          tooltip: { trigger: "axis" }, legend: { bottom: 0 }, grid: { left: 36, right: 12, top: 12, bottom: 40 },
          xAxis: { type: "category", data: [...Array(24).keys()].map((h) => `${h}:00`) }, yAxis: { type: "value", minInterval: 1 },
          series: [
            { name: "Today", type: "bar", data: view.actual, barMaxWidth: 18 },
            { name: "Typical (same weekday, last 4 weeks)", type: "line", smooth: true, data: view.typical.map((v) => Math.round(v * 10) / 10), lineStyle: { type: "dashed" } },
          ],
        }} />
      </Panel>
      <div className={s.halves}>
        <Panel title="Topics running hot today" action={<Text size={200} className={s.muted}>vs average day, last 28 days</Text>}>
          {view.hot.length === 0 ? <Empty>No conversations yet today.</Empty> : (
            <table className={s.table}><tbody>
              {view.hot.slice(0, 8).map((t) => (
                <tr key={t.id} data-link onClick={() => navigate(`/topics/${t.id}?range=7d`)}><td>{t.name}</td><td>{t.n} today</td><td>{t.change === undefined ? "new" : fmtSigned(t.change)}</td></tr>
              ))}
            </tbody></table>
          )}
        </Panel>
        <Panel title="Latest conversations"><ConversationList rows={today.data!.slice(0, 10)} /></Panel>
      </div>
    </div>
  );
}
