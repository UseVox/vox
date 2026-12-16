import { TaskButton } from "../components/TaskButton";
import { useReportNavigate } from "../navigation/useReportNavigate";
import { useMemo, useState } from "react";
import { useSearchParams } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { Button, Drawer, DrawerBody, DrawerHeader, DrawerHeaderTitle, Tab, TabList, Text } from "@fluentui/react-components";
import { loadSignalsByType, useCube, type SignalLite } from "../data/cube";
import { groupFacts, inPeriod, segmentFacts, topicFactStats, totals } from "../data/facts";
import { similar, stemSet } from "../data/analytics";
import { Empty, ErrorNote, Loading, PageHeader, Panel } from "../components/ui";
import { fmtDate, fmtNum, fmtPct, fmtSentiment, useUi } from "../components/format";
import { Chart, HBar } from "../components/charts";

// vox_signaltype values
const T = { product: 586200001, feature: 586200002, bug: 586200003, praise: 586200004, objection: 586200005, competitor: 586200006, pricing: 586200007, buying: 586200008, churn: 586200009 };

const LENSES = {
  product: { title: "Product", subtitle: "What customers say about your products and features: bugs, requests and praise.", types: [T.product, T.feature, T.bug, T.praise] },
  sales: { title: "Sales", subtitle: "Objections, competitor mentions, pricing concerns and buying signals.", types: [T.objection, T.competitor, T.pricing, T.buying, T.churn] },
  marketing: { title: "Marketing", subtitle: "How different customer segments feel, and how they react to prices, offers and competitors.", types: [T.pricing, T.competitor, T.praise] },
} as const;
type LensKey = keyof typeof LENSES;

/** Groups signal labels by meaning and counts distinct conversations. */
function cluster(signals: SignalLite[], label: (s: SignalLite) => string) {
  const gs: { name: string; stems: Set<string>; items: SignalLite[] }[] = [];
  for (const s of signals) {
    const l = label(s);
    if (!l) continue;
    const st = stemSet(l);
    const g = gs.find((x) => similar(x.stems, st));
    if (g) g.items.push(s);
    else gs.push({ name: l, stems: st, items: [s] });
  }
  return gs.map((g) => ({ name: g.name, n: new Set(g.items.map((i) => i.insightId)).size, items: g.items })).sort((a, b) => b.n - a.n);
}

export function Lenses() {
  const s = useUi();
  const navigate = useReportNavigate();
  const [params, setParams] = useSearchParams();
  const selected = params.get("lens");
  const lens: LensKey = selected === "sales" || selected === "marketing" ? selected : "product";
  const { data, error, filters } = useCube();
  const signals = useQuery({
    queryKey: ["lens", lens, filters], enabled: !!data,
    queryFn: () => loadSignalsByType([...LENSES[lens].types], filters, data!.topics),
  });

  const view = useMemo(() => {
    if (!signals.data || !data) return null;
    const sg = signals.data;
    const by = (types: number[]) => sg.filter((x) => types.some((t) => x.type === typeName(t)));
    const cur = inPeriod(data.all, data.period);
    return {
      products: cluster(by([T.product, T.feature, T.bug, T.praise]), (x) => x.subject ?? x.name),
      features: cluster(by([T.feature]), (x) => x.name),
      bugs: cluster(by([T.bug]), (x) => x.name),
      praise: cluster(by([T.praise]), (x) => x.name),
      competitors: cluster(by([T.competitor]), (x) => x.subject ?? x.name),
      objections: cluster(by([T.objection]), (x) => x.name),
      pricing: cluster(by([T.pricing]), (x) => x.name),
      buying: cluster(by([T.buying]), (x) => x.name),
      churn: cluster(by([T.churn]), (x) => x.name),
      segments: [...groupFacts(cur, (f) => f.customerType)].map(([name, fs]) => ({ name, ...totals(fs) })),
      cities: segmentFacts(inPeriod(data.cityFacts, data.period), (f) => f.city, undefined, data.topics).slice(0, 10),
      lensTopics: topicFactStats(cur, inPeriod(data.all, data.prevPeriod), data.topics).filter((t) => (data.topics.get(t.topicId)?.lenses ?? "").toLowerCase().includes(lens)),
    };
  }, [signals.data, data, lens]);

  if (error || signals.error) return <ErrorNote error={error ?? signals.error} />;
  return (
    <div className={s.page}>
      <PageHeader title={`${LENSES[lens].title} lens`} subtitle={LENSES[lens].subtitle}>
        <TabList selectedValue={lens} onTabSelect={(_, d) => setParams((p) => { p.set("lens", String(d.value)); return p; })}>
          <Tab value="product">Product</Tab>
          <Tab value="sales">Sales</Tab>
          <Tab value="marketing">Marketing</Tab>
        </TabList>
      </PageHeader>
      {!view ? <Loading /> : (
        <>
          {lens === "product" && (
            <>
              <List title="Products and features mentioned" items={view.products} empty="No product mentions." />
              <div style={{ display: "grid", gap: 16, gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 320px), 1fr))" }}>
                <List title="Bugs reported" items={view.bugs} empty="No bugs reported." />
                <List title="Feature requests" items={view.features} empty="No feature requests." />
                <List title="Praise" items={view.praise} empty="No praise in this period." />
              </div>
            </>
          )}
          {lens === "sales" && (
            <div style={{ display: "grid", gap: 16, gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 380px), 1fr))" }}>
              <List title="Competitors mentioned" items={view.competitors} empty="No competitor mentions." />
              <List title="Objections" items={view.objections} empty="No objections." />
              <List title="Pricing concerns" items={view.pricing} empty="No pricing concerns." />
              <List title="Buying signals" items={view.buying} empty="No buying signals." />
              <List title="Reasons customers may leave" items={view.churn} empty="No churn signals." />
            </div>
          )}
          {lens === "marketing" && (
            <>
              <div className={s.halves}>
                <Panel title="Sentiment by customer type">
                  <Chart height={240} option={{ tooltip: { trigger: "axis" }, grid: { left: 8, right: 16, top: 8, bottom: 8, containLabel: true }, xAxis: { type: "value", min: -1, max: 1 }, yAxis: { type: "category", data: view.segments.map((x) => x.name) }, series: [{ type: "bar", data: view.segments.map((x) => Math.round((x.avgSentiment ?? 0) * 100) / 100), itemStyle: { color: "#5b3df5", borderRadius: 4 }, label: { show: true, position: "right" } }] }} />
                </Panel>
                <Panel title="Sentiment by location">
                  <table className={s.table}><thead><tr><th>Location</th><th>Conversations</th><th>Sentiment</th><th>Negative</th></tr></thead>
                    <tbody>{view.cities.map((c) => <tr key={c.value}><td>{c.value}</td><td>{fmtNum(c.n)}</td><td>{fmtSentiment(c.avgSentiment)}</td><td>{fmtPct(c.negativeShare)}</td></tr>)}</tbody></table>
                </Panel>
              </div>
              <div className={s.halves}>
                <List title="Reactions to prices and offers" items={view.pricing} empty="No pricing reactions." />
                <List title="Competitors customers compare you with" items={view.competitors} empty="No competitor mentions." />
              </div>
            </>
          )}
          {view.lensTopics.length > 0 && (
            <Panel title={`Topics tagged for ${LENSES[lens].title}`}>
              <table className={s.table}><thead><tr><th>Topic</th><th>Conversations</th><th>Sentiment</th><th>Repeat</th></tr></thead>
                <tbody>{view.lensTopics.map((t) => <tr key={t.topicId} data-link onClick={() => navigate(`/topics/${t.topicId}`)}><td>{t.name}</td><td>{fmtNum(t.n)}</td><td>{fmtSentiment(t.avgSentiment)}</td><td>{fmtPct(t.repeatRate)}</td></tr>)}</tbody></table>
            </Panel>
          )}
          <Text size={200} className={s.muted}>Based on {fmtNum(signals.data?.length ?? 0)} signals extracted from conversations in this period.</Text>
        </>
      )}
    </div>
  );
}

const NAMES: Record<number, string> = {
  586200001: "Product mention", 586200002: "Feature request", 586200003: "Bug", 586200004: "Praise", 586200005: "Objection", 586200006: "Competitor mention",
  586200007: "Pricing concern", 586200008: "Buying signal", 586200009: "Churn risk",
};
const typeName = (t: number) => NAMES[t];

function List({ title, items, empty }: { title: string; items: ReturnType<typeof cluster>; empty: string }) {
  const s = useUi();
  const navigate = useReportNavigate();
  const [name, select] = useState<string>();
  const group = items.find(item => item.name === name);
  const examples = [...new Map(group?.items.map(signal => [signal.insightId,signal])).values()]
    .sort((a,b) => +b.date - +a.date);
  return (
    <Panel title={title}>
      {items.length === 0 ? <Empty>{empty}</Empty> : <>
        <HBar data={items.slice(0, 8).map(i => ({ name: i.name, value: i.n, id: i.name }))} onClick={select} />
        {items[0].items[0].quote && <div className={s.quote}>“{items[0].items[0].quote}”</div>}
        <div><Button size="small" onClick={() => select(items[0].name)}>Review leading signal</Button></div>
      </>}
      <Drawer open={!!group} position="end" onOpenChange={(_,d)=>{if(!d.open) select(undefined);}}>
        <DrawerHeader><DrawerHeaderTitle action={<Button size="small" onClick={()=>select(undefined)}>Close</Button>}>{group?.name}</DrawerHeaderTitle></DrawerHeader>
        <DrawerBody>
          <div style={{marginBottom:12}}><TaskButton subject={"Review "+title.toLowerCase()} route={examples.length ? "/conversations/"+examples[0].insightId : undefined}
            note="Review the linked example and confirm the next step with the team." /></div>
          <Text className={s.muted}>{fmtNum(examples.length)} conversations · most recent first</Text>
          {examples.slice(0,50).map(e => <div key={e.insightId} className="signal-example">
            <Text size={200} className={s.muted}>{fmtDate(e.date)} · {e.type}</Text>
            <Text>{e.quote ? "“"+e.quote+"”" : e.name}</Text>
            <div><Button size="small" onClick={()=>navigate("/conversations/"+e.insightId)}>Open conversation</Button></div>
          </div>)}
          {examples.length>50 && <Text>Showing the latest 50. Narrow the date range to review earlier examples.</Text>}
        </DrawerBody>
      </Drawer>
    </Panel>
  );
}
