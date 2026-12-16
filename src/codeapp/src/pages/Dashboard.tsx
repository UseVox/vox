import { useReportNavigate } from "../navigation/useReportNavigate";
import { useMemo, useState } from "react";

import { useQuery } from "@tanstack/react-query";
import { Badge, Button, Card, MessageBar, MessageBarBody, Tab, TabList, Text, makeStyles, mergeClasses, tokens } from "@fluentui/react-components";
import { ArrowRepeatAll20Regular, Clock20Regular, EmojiSad20Regular, Emoji20Regular } from "@fluentui/react-icons";
import { loadExamples, useCube, useIntervals, usePhraseFacts, type PhraseFact } from "../data/cube";
import { useCityBase } from "../data/loaders";
import { filtersJson } from "../data/filters";
import { changeLabel, topChanges, factChanges, factInsightCards, factSeries, groupFacts, inPeriod, segmentFacts, topicFactStats, totals } from "../data/facts";
import { topLevelOf, isNoisePhrase } from "../data/analytics";
import type { InsightRow, Period, TopicRow } from "../data/types";
import { Empty, ErrorNote, Loading, PageHeader, Panel } from "../components/ui";
import { fmtDateTime, fmtNum, fmtPct, fmtSentiment, useUi } from "../components/format";
import { Chart, Donut, ExpectedVsActual, HBar, SentimentGauge, SentimentLine, StackedArea, WeekdayHourHeatmap, WordCloud } from "../components/charts";
import { PALETTE } from "../components/palette";
import { Brief } from "../components/Brief";
import { ExplainPanel } from "../components/ExplainPanel";
import { InsightCards } from "../components/InsightCards";

const useStyles = makeStyles({
  kpi: { padding: tokens.spacingVerticalM, display: "flex", flexDirection: "column", gap: "2px" },
  kpiValue: { fontSize: "26px", fontWeight: tokens.fontWeightSemibold, lineHeight: "32px" },
  split: { display: "grid", gridTemplateColumns: "minmax(220px, 1fr) minmax(0, 2.2fr)", gap: tokens.spacingHorizontalL, "@media (max-width: 1000px)": { gridTemplateColumns: "1fr" } },
  list: { display: "flex", flexDirection: "column", gap: "4px" },
  listItem: {
    display: "flex", flexDirection: "column", gap: "2px", padding: "8px 10px", borderRadius: tokens.borderRadiusMedium, cursor: "pointer",
    boxShadow: `inset 0 0 0 1px ${tokens.colorNeutralStroke2}`, ":hover": { backgroundColor: tokens.colorNeutralBackground1Hover },
  },
  changeList: { maxHeight: "480px", overflowY: "auto", padding: "3px", scrollbarWidth: "thin" },
  changeButton: {
    border: "none", backgroundColor: tokens.colorNeutralBackground1, color: "inherit", textAlign: "left", font: "inherit",
    ":focus-visible": { outline: "2px solid " + tokens.colorBrandStroke1, outlineOffset: "1px" },
  },
  changeLine: { display: "flex", justifyContent: "space-between", gap: "8px", alignItems: "baseline", fontVariantNumeric: "tabular-nums" },
  selected: { boxShadow: `inset 0 0 0 2px ${tokens.colorBrandStroke1}`, backgroundColor: tokens.colorBrandBackground2 },
  bar: { height: "6px", borderRadius: "3px", backgroundColor: tokens.colorNeutralBackground5, overflow: "hidden" },
  barFill: { height: "100%", borderRadius: "3px" },
  detailGrid: { display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1.4fr)", gap: tokens.spacingHorizontalL, "@media (max-width: 1100px)": { gridTemplateColumns: "1fr" } },
  three: { display: "grid", gap: tokens.spacingHorizontalL, gridTemplateColumns: "repeat(3, minmax(0, 1fr))", "@media (max-width: 1200px)": { gridTemplateColumns: "1fr" } },
  example: { padding: tokens.spacingVerticalM, cursor: "pointer", display: "flex", flexDirection: "column", gap: "4px", ":hover": { boxShadow: tokens.shadow8 } },
  miniKpis: { display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: tokens.spacingHorizontalS },
});

function phraseTotals(ph: PhraseFact[], p: Period, topicFilter: (t?: string) => boolean) {
  const m = new Map<string, number>();
  for (const x of ph) if (x.date >= p.from && x.date < p.to && topicFilter(x.topicId) && !isNoisePhrase(x.text)) m.set(x.text, (m.get(x.text) ?? 0) + x.count);
  return m;
}
const toWords = (m: Map<string, number>, limit = 60) => [...m].map(([text, value]) => ({ text, value })).sort((a, b) => b.value - a.value).slice(0, limit);
function driverWords(cur: Map<string, number>, prev: Map<string, number>, ratio: number, limit = 50) {
  return [...cur]
    .filter(([, n]) => n >= 2)
    .map(([text, n]) => ({ text, value: Math.round(((n + 1) / ((prev.get(text) ?? 0) * ratio + 1)) * 10) / 10 }))
    .filter((x) => x.value > 1.3)
    .sort((a, b) => b.value - a.value)
    .slice(0, limit);
}

export function Dashboard() {
  const s = useStyles();
  const ui = useUi();
  const navigate = useReportNavigate();
  const { data, error, filters, set, rangeLabel, mode } = useCube();
  const cityBase = useCityBase();
  const phrases = usePhraseFacts("phrase");
  const intervals = useIntervals();
  const [changeTopic, setChangeTopic] = useState<string>();
  const [repeatTopic, setRepeatTopic] = useState<string>();
  const [cloud, setCloud] = useState<"volume" | "drivers">("drivers");

  const negative = useQuery({ queryKey: ["examples", "neg", filters], queryFn: () => loadExamples(filters, { order: "vox_sentiment asc", top: 3, extra: "vox_sentiment le -0.15" }) });
  const positive = useQuery({ queryKey: ["examples", "pos", filters], queryFn: () => loadExamples(filters, { order: "vox_sentiment desc", top: 3, extra: "vox_sentiment ge 0.15" }) });

  const v = useMemo(() => {
    if (!data) return null;
    const { all, cityFacts, topics, period, historyStart } = data;
    const cmpPeriod = filters.compare === "lastYear" ? data.lyPeriod : data.prevPeriod;
    const cur = inPeriod(all, period);
    const cmp = inPeriod(all, cmpPeriod);
    const k = totals(cur);

    const stats = topicFactStats(cur, cmp, topics);
    const top6 = stats.slice(0, 6).map((t) => t.topicId);
    const topicName = (id: string) => topics.get(id)?.name ?? "Unclassified";
    const byTopic = factSeries(cur, period, (f) => {
      const t = topLevelOf(f.topicId, topics) ?? "unclassified";
      return top6.includes(t) ? topicName(t) : "Other";
    });
    const sentimentDaily = factSeries(cur, period, () => "s", (fs) => totals(fs).avgSentiment ?? NaN).points.map((p) => ({
      date: p.date as string,
      value: Number.isNaN(p.s as number) ? null : (p.s as number),
    }));
    const channels = [...groupFacts(cur, (f) => f.channel)].map(([name, fs]) => ({ name, value: totals(fs).n }));
    const curCity = inPeriod(cityFacts, period);
    return {
      k, cur, cmp, cmpPeriod, stats, byTopic, channels, sentimentDaily, topicName,
      changes: topChanges(factChanges(all, period, topics, historyStart)),
      cards: factInsightCards(all, cityFacts, period, topics, historyStart, cityBase.data),
      cities: segmentFacts(curCity, (f) => f.city, cityBase.data, topics).filter((c) => c.rate !== undefined).sort((a, b) => (b.index ?? 0) - (a.index ?? 0)).slice(0, 8),
    };
  }, [data, cityBase.data, filters.compare]);

  const words = useMemo(() => {
    if (!data || !phrases.data) return { volume: [], drivers: [] };
    const ts = new Set(filters.topics);
    const tf = (t?: string) => !ts.size || (!!t && (ts.has(t) || ts.has(topLevelOf(t, data.topics) ?? "")));
    const cur = phraseTotals(phrases.data, data.period, tf);
    const prev = phraseTotals(phrases.data, data.prevPeriod, tf);
    const ratio = (v?.k.n ?? 1) / Math.max(totals(inPeriod(data.all, data.prevPeriod)).n, 1);
    return { volume: toWords(cur), drivers: driverWords(cur, prev, ratio) };
  }, [data, phrases.data, filters.topics, v?.k.n]);

  const longest = useQuery({
    queryKey: ["examples", "long", filters, v?.k.avgDuration],
    queryFn: () => loadExamples(filters, { order: "vox_durationseconds desc", top: 100, extra: `vox_durationseconds ge ${Math.round((v?.k.avgDuration ?? 0) * 2)}` }),
    enabled: !!v?.k.avgDuration,
  });

  if (error) return <ErrorNote error={error} />;
  if (!data || !v) return <Loading />;
  if (data.empty)
    return (
      <div className={ui.page}>
        <PageHeader title="Welcome to Vox" subtitle="No analysed conversations yet." />
        <Panel>
          <Text>Run setup to connect your data sources, choose an AI model and agree your topics. Insights appear within minutes of new conversations arriving.</Text>
          <div><Button appearance="primary" onClick={() => navigate("/admin/setup")}>Set up Vox</Button></div>
        </Panel>
      </div>
    );

  if (!v.k.n) return <div className={ui.page}>
    <PageHeader title="Customer intelligence" subtitle={rangeLabel}/>
    <Panel title="No conversations match"><Text>Try a different date range or clear your filters.</Text></Panel>
  </div>;
  const changeList = v.changes;
  const selChange = changeList.find((c) => c.topicId === changeTopic) ?? changeList[0];
  const repeatList = v.stats.filter((t) => t.n >= 5).sort((a, b) => b.repeatRate - a.repeatRate);
  const selRepeat = repeatList.find((t) => t.topicId === repeatTopic) ?? repeatList[0];
  const fj = filtersJson(filters);
  const cmpLabel = filters.compare === "lastYear" ? "same period last year" : "previous period";
  const filterTopic = (id: string) => set("topic", [id]);
  const long = longest.data ?? [];
  const longCounts = new Map<string, number>();
  for (const r of long) {
    const t = topLevelOf(r.topicId, data.topics) ?? "unclassified";
    longCounts.set(t, (longCounts.get(t) ?? 0) + 1);
  }
  const longByTopic = [...longCounts].map(([id, value]) => ({ id, name: v.topicName(id), value })).sort((a, b) => b.value - a.value).slice(0, 6);

  return (
    <div className={ui.page}>
      <PageHeader title="Customer intelligence" subtitle={`${rangeLabel} · ${fmtNum(v.k.n)} conversations · UTC`}>
        <TabList size="small" selectedValue={filters.compare} onTabSelect={(_, d) => set("cmp", d.value === "lastYear" ? "ly" : undefined)}>
          <Tab value="previous">vs previous period</Tab>
          <Tab value="lastYear">vs last year</Tab>
        </TabList>
        <Button onClick={()=>navigate("/brief")}>Leadership brief</Button>
      </PageHeader>
      {mode === "detail" && (
        <MessageBar intent="info">
          <MessageBarBody>Sentiment, repeat-only and location + channel filters are calculated from individual conversations (last 400 days) rather than pre-computed totals.</MessageBarBody>
        </MessageBar>
      )}

      <Brief rows={v.cur} baseline={v.cmp} topics={data.topics} period={data.period}
        comparison={v.cmpPeriod} cmpLabel={cmpLabel} complete={data.historyStart <= v.cmpPeriod.from} />

      {v.cards.length > 0 && (
        <Panel title="Insights" action={<Text size={200} className={ui.muted}>significant changes, ranked</Text>}>
          <InsightCards cards={v.cards.slice(0, 6)} />
        </Panel>
      )}

      <Panel title="Top changes" action={<Text size={200} className={ui.muted}>vs expected volume</Text>}>
        {changeList.length === 0 ? (
          <Empty>No meaningful changes against the expected volume for this period.</Empty>
        ) : (
          <div className={s.split}>
            <div className={mergeClasses(s.list, s.changeList)}>
              {changeList.map((c) => {
                const { count, rate } = changeLabel(c.n, c.expected);
                const tone = c.n > c.expected ? ui.up : ui.down;
                const selected = selChange?.topicId === c.topicId;
                return (
                  <button type="button" key={c.topicId} aria-pressed={selected}
                    className={mergeClasses(s.listItem, s.changeButton, selected && s.selected)} onClick={() => setChangeTopic(c.topicId)}>
                    <span className={s.changeLine}>
                      <Text weight="semibold">{c.name}</Text>
                      <Text weight="bold" className={tone}>{count}</Text>
                    </span>
                    <span className={s.changeLine}>
                      <Text size={200} className={ui.muted}>{fmtNum(c.n)} conversations · expected {c.expected.toLocaleString("en-GB", {maximumFractionDigits: 2})}</Text>
                      <Text size={200} weight="semibold" className={tone}>{rate}</Text>
                    </span>
                  </button>
                );
              })}
            </div>
            {selChange && (
              <div className={s.detailGrid}>
                <div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <Text weight="semibold">{selChange.name}</Text>
                    <Button size="small" appearance="subtle" onClick={() => filterTopic(selChange.topicId)}>Filter to this topic</Button>
                  </div>
                  <ExpectedVsActual expected={selChange.expected} actual={selChange.n} />
                  <Text size={200} className={ui.muted}>Expected = average of up to the four previous equal periods.</Text>
                  {phrases.data && (
                    <WordCloud
                      height={170}
                      words={driverWords(
                        phraseTotals(phrases.data, data.period, (t) => (topLevelOf(t, data.topics) ?? "") === selChange.topicId),
                        phraseTotals(phrases.data, data.prevPeriod, (t) => (topLevelOf(t, data.topics) ?? "") === selChange.topicId),
                        selChange.n / Math.max(selChange.previous, 1),
                        30,
                      )}
                    />
                  )}
                </div>
                <ExplainPanel kind="topic-change" topicId={selChange.topicId} filtersJson={fj} title={`What's driving the change in ${selChange.name}?`} />
              </div>
            )}
          </div>
        )}
      </Panel>

      <div className={ui.two}>
        <Panel title="Why customers are getting in touch">
          <StackedArea points={v.byTopic.points} series={v.byTopic.series} />
        </Panel>
        <Panel title="Channels" action={<Text size={200} className={ui.muted}>click to filter</Text>}>
          <Donut data={v.channels} onClick={(c) => set("channel", [c])} />
        </Panel>
      </div>

      <Panel title="Topic map" action={<Text size={200} className={ui.muted}>size = volume · position = change and sentiment · click to filter</Text>}>
        <TopicMatrix stats={v.stats} onPick={filterTopic} />
      </Panel>

      <Panel title="Repeat contacts" action={<Text size={200} className={ui.muted}><ArrowRepeatAll20Regular style={{ verticalAlign: "middle" }} /> Average effort {v.k.avgEffort?.toFixed(1) ?? "–"} / 5</Text>}>
        {repeatList.length === 0 ? <Empty>No repeat contacts in this period.</Empty> : (
          <div className={s.split}>
            <div className={s.list}>
              {repeatList.slice(0, 8).map((t) => (
                <div key={t.topicId} className={mergeClasses(s.listItem, selRepeat?.topicId === t.topicId && s.selected)} onClick={() => setRepeatTopic(t.topicId)}>
                  <div style={{ display: "flex", justifyContent: "space-between" }}>
                    <Text weight="semibold">{t.name}</Text>
                    <Text>{fmtPct(t.repeatRate)}</Text>
                  </div>
                  <div className={s.bar}><div className={s.barFill} style={{ width: `${Math.min(100, t.repeatRate * 100)}%`, backgroundColor: PALETTE[3] }} /></div>
                </div>
              ))}
            </div>
            {selRepeat && (
              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                <div className={s.miniKpis}>
                  <Card className={s.kpi}><Text size={200} className={ui.muted}>Repeat rate</Text><span className={s.kpiValue}>{fmtPct(selRepeat.repeatRate)}</span></Card>
                  <Card className={s.kpi}><Text size={200} className={ui.muted}>Repeat contacts</Text><span className={s.kpiValue}>{Math.round(selRepeat.repeatRate * selRepeat.n)}</span></Card>
                  <Card className={s.kpi}><Text size={200} className={ui.muted}>Sentiment</Text><span className={s.kpiValue}>{fmtSentiment(selRepeat.avgSentiment)}</span></Card>
                </div>
                <ExplainPanel kind="reduce-repeat" topicId={selRepeat.topicId} filtersJson={fj} title={`What could reduce repeat contacts about ${selRepeat.name}?`} />
              </div>
            )}
          </div>
        )}
      </Panel>

      <div className={s.three}>
        <Panel
          title="Phrases by topic"
          action={
            <TabList size="small" selectedValue={cloud} onTabSelect={(_, d) => setCloud(d.value as "volume" | "drivers")}>
              <Tab value="drivers">Drivers</Tab>
              <Tab value="volume">Volume</Tab>
            </TabList>
          }
        >
          <Text size={200} className={ui.muted}>Uses date and topic filters only</Text>
          {(cloud === "volume" ? words.volume : words.drivers).length ? (
            <WordCloud words={cloud === "volume" ? words.volume : words.drivers} height={250} onClick={(w) => navigate(`/conversations?q=${encodeURIComponent(w)}`)} />
          ) : <Empty>{phrases.isLoading ? "Loading phrases…" : "No phrases growing unusually."}</Empty>}
        </Panel>
        <Panel title="Customer sentiment">
          <SentimentGauge value={v.k.avgSentiment} height={170} />
          <SentimentLine points={v.sentimentDaily} height={110} />
        </Panel>
        <Panel title="When customers get in touch" action={<Text size={200} className={ui.muted}>last 5 weeks · topic and channel filters</Text>}>
          {intervals.data ? <WeekdayHourHeatmap data={heatFromIntervals(intervals.data)} /> : <Loading label="" />}
        </Panel>
      </div>

      <div className={ui.halves}>
        <Panel title="Top time consumers" action={<Text size={200} className={ui.muted}><Clock20Regular style={{ verticalAlign: "middle" }} /> conversations ≥ 2× average length</Text>}>
          {!v.k.avgDuration ? <Empty>No duration data.</Empty> : long.length === 0 ? <Empty>{longest.isLoading ? "Loading…" : "No unusually long conversations."}</Empty> : (
            <>
              <Text>
                The <b>{long.length}{long.length === 100 ? "+" : ""}</b> longest conversations took <b>{Math.round(long.reduce((a, r) => a + (r.durationSeconds ?? 0), 0) / 3600)} hours</b>. The average is {Math.round(v.k.avgDuration / 60)} min.
              </Text>
              <HBar data={longByTopic} onClick={(id) => navigate(`/topics/${id}`)} />
            </>
          )}
        </Panel>
        <Panel title="Where it's coming from" action={<Text size={200} className={ui.muted}>contact rate vs average · click to filter</Text>}>
          {v.cities.length === 0 ? <Empty>{filters.channels.length || filters.customerTypes.length ? "Select a location or clear channel and customer type filters to view location data." : "No location data."}</Empty> : (
            <HBar data={v.cities.map((c) => ({ name: `${c.value}${c.topTopic ? ` · ${c.topTopic}` : ""}`, value: Math.round((c.index ?? 0) * 100) / 100, id: c.value }))} valueFormatter={(x) => `${x}×`} onClick={(city) => set("city", [city])} />
          )}
        </Panel>
      </div>

      <div className={ui.halves}>
        <ExampleList title="Most negative conversations" icon={<EmojiSad20Regular />} rows={negative.data ?? []} topics={data.topics} tone="danger" loading={negative.isLoading} />
        <ExampleList title="Most positive conversations" icon={<Emoji20Regular />} rows={positive.data ?? []} topics={data.topics} tone="success" loading={positive.isLoading} />
      </div>
    </div>
  );
}

function heatFromIntervals(xs: { bucket: Date; n: number }[]): [number, number, number][] {
  const m = new Map<string, number>();
  for (const x of xs) {
    const d = (x.bucket.getDay() + 6) % 7;
    const h = x.bucket.getHours();
    m.set(`${d}|${h}`, (m.get(`${d}|${h}`) ?? 0) + x.n);
  }
  const out: [number, number, number][] = [];
  for (let d = 0; d < 7; d++) for (let h = 0; h < 24; h++) out.push([h, d, m.get(`${d}|${h}`) ?? 0]);
  return out;
}

/** Volume (size) vs change (x) vs sentiment (y); click to filter. */
function TopicMatrix({ stats, onPick }: { stats: ReturnType<typeof topicFactStats>; onPick: (id: string) => void }) {
  const data = stats
    .filter((t) => t.topicId !== "unclassified")
    .map((t) => ({ name: t.name, id: t.topicId, value: [Math.round((t.change ?? 0) * 100), Math.round((t.avgSentiment ?? 0) * 100) / 100, t.n] }));
  const max = Math.max(1, ...data.map((d) => d.value[2]));
  return (
    <Chart
      height={320}
      onClick={(p) => onPick((p.data as { id: string }).id)}
      option={{
        tooltip: {
          formatter: (p: unknown) => {
            const d = (p as { data: { name: string; value: number[] } }).data;
            return `<b>${d.name.replaceAll("&", "&amp;").replaceAll("<", "&lt;")}</b><br/>${d.value[2]} conversations<br/>Change ${d.value[0]}%<br/>Sentiment ${d.value[1]}`;
          },
        },
        grid: { left: 48, right: 24, top: 24, bottom: 40 },
        xAxis: { type: "value", name: "change vs comparison (%)", nameLocation: "middle", nameGap: 26, splitLine: { lineStyle: { type: "dashed" } } },
        yAxis: { type: "value", name: "sentiment", min: -1, max: 1, splitLine: { lineStyle: { type: "dashed" } } },
        series: [
          {
            type: "scatter",
            data,
            symbolSize: (val: number[]) => 14 + 46 * Math.sqrt(val[2] / max),
            label: { show: true, formatter: (p: { data: { name: string } }) => p.data.name, position: "top", fontSize: 11 },
            itemStyle: { color: (p: { data: { value: number[] } }) => (p.data.value[1] <= -0.4 ? "#d64550" : p.data.value[1] < 0 ? "#e8a33d" : "#0f9d8a"), opacity: 0.8 },
          } as never,
        ],
      }}
    />
  );
}

function ExampleList({ title, icon, rows, topics, tone, loading }: { title: string; icon: React.ReactNode; rows: InsightRow[]; topics: Map<string, TopicRow>; tone: "danger" | "success"; loading: boolean }) {
  const s = useStyles();
  const ui = useUi();
  const navigate = useReportNavigate();
  return (
    <Panel title={title} action={icon}>
      {rows.length === 0 && <Empty>{loading ? "Loading…" : "None in this period."}</Empty>}
      {rows.map((r) => (
        <Card key={r.id} className={s.example} onClick={() => navigate(`/conversations/${r.id}`)}>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <Badge appearance="tint" color={tone}>{fmtSentiment(r.sentiment)}</Badge>
            <Text weight="semibold">{r.reason ?? r.name}</Text>
          </div>
          <Text size={200} className={ui.muted}>{topics.get(topLevelOf(r.topicId, topics) ?? "")?.name ?? ""} · {r.channel} · {r.city ?? "–"} · {fmtDateTime(r.startedOn)}</Text>
        </Card>
      ))}
    </Panel>
  );
}
