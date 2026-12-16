import { useReportNavigate } from "../navigation/useReportNavigate";
import { useMemo } from "react";
import { useSearchParams } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { Badge, Text } from "@fluentui/react-components";
import { loadExamples, useCube } from "../data/cube";
import { useCityBase } from "../data/loaders";
import { groupFacts, inPeriod, segmentFacts, totals } from "../data/facts";
import { ErrorNote, Loading, PageHeader, Panel } from "../components/ui";
import { fmtNum, fmtPct, fmtSentiment, useUi } from "../components/format";
import { Donut, HBar } from "../components/charts";
import { ConversationList } from "./Topics";
import { ExportButton } from "../components/ExportButton";

export function Customers() {
  const s = useUi();
  const navigate = useReportNavigate();
  const [params] = useSearchParams();
  const { data, error, filters, set } = useCube();
  const base = useCityBase();
  const city = params.get("city");
  const recent = useQuery({ queryKey: ["examples", "city", filters], queryFn: () => loadExamples(filters, { order: "vox_startedon desc", top: 25 }), enabled: !!filters.cities.length });
  // Account leaderboard from the most recent conversations in the period (server-filtered sample).
  const sample = useQuery({ queryKey: ["examples", "accounts", filters], queryFn: () => loadExamples(filters, { order: "vox_startedon desc", top: 5000, extra: "_vox_account_value ne null" }) });

  const view = useMemo(() => {
    if (!data) return null;
    const curCity = inPeriod(data.cityFacts, data.period);
    const cur = inPeriod(data.all, data.period);
    return {
      cities: segmentFacts(curCity, (f) => f.city, base.data, data.topics),
      types: [...groupFacts(cur, (f) => f.customerType)].map(([name, fs]) => ({ name, value: totals(fs).n })),
    };
  }, [data, base.data]);

  const accounts = useMemo(() => {
    const m = new Map<string, { n: number; neg: number; sent: number; sc: number; repeat: number }>();
    for (const r of sample.data ?? []) {
      const e = m.get(r.accountId!) ?? { n: 0, neg: 0, sent: 0, sc: 0, repeat: 0 };
      e.n++; if (r.sentiment !== undefined) { e.sent += r.sentiment; e.sc++; if (r.sentiment <= -0.15) e.neg++; } if (r.isRepeat) e.repeat++;
      m.set(r.accountId!, e);
    }
    return [...m].map(([id, e]) => ({ id, ...e, avg: e.sc ? e.sent / e.sc : undefined })).sort((a, b) => b.n - a.n).slice(0, 12);
  }, [sample.data]);

  if (error) return <ErrorNote error={error} />;
  if (!view) return <Loading />;

  return (
    <div className={s.page}>
      <PageHeader title="Customers & segments" subtitle="Who is contacting you, normalised by how many customers you have in each segment." />
      <div className={s.halves}>
        <Panel title="Contact rate by location" action={<Text size={200} className={s.muted}>conversations per 100 customers · click to filter</Text>}>
          <HBar data={view.cities.filter((c) => c.rate !== undefined).sort((a, b) => b.rate! - a.rate!).slice(0, 12).map((c) => ({ name: c.value, value: Math.round(c.rate! * 10) / 10, id: c.value }))} onClick={(c) => set("city", [c])} />
        </Panel>
        <Panel title="By customer type" action={<Text size={200} className={s.muted}>click to filter</Text>}>
          <Donut data={view.types} onClick={(t) => set("ctype", [t])} />
        </Panel>
      </div>
      {!view.cities.length && (filters.channels.length > 0 || filters.customerTypes.length > 0) && <Text className={s.muted}>Clear channel and customer type filters to compare locations, or select a location to see its conversations.</Text>}
      <Panel title="Locations" action={<ExportButton filename="vox-locations" rows={view.cities.map((c) => ({ location: c.value, conversations: c.n, customers: c.base ?? "", contactRatePer100: c.rate?.toFixed(2) ?? "", index: c.index?.toFixed(2) ?? "", sentiment: c.avgSentiment?.toFixed(2) ?? "", repeatRate: c.repeatRate.toFixed(3), topTopic: c.topTopic ?? "" }))} />}>
        <table className={s.table}>
          <thead><tr><th>Location</th><th>Conversations</th><th>Customers</th><th>Contact rate</th><th>vs average</th><th>Sentiment</th><th>Repeat</th><th>Top topic</th></tr></thead>
          <tbody>
            {view.cities.map((c) => (
              <tr key={c.value} data-link onClick={() => set("city", [c.value])}>
                <td>{c.value}</td>
                <td>{fmtNum(c.n)}</td>
                <td>{c.base ? fmtNum(c.base) : "–"}</td>
                <td>{c.rate !== undefined ? c.rate.toFixed(1) : "–"}</td>
                <td>{c.index !== undefined ? <Badge appearance="tint" color={c.index >= 1.5 ? "danger" : c.index <= 0.7 ? "success" : "informative"}>{c.index.toFixed(1)}×</Badge> : "–"}</td>
                <td>{fmtSentiment(c.avgSentiment)}</td>
                <td>{fmtPct(c.repeatRate)}</td>
                <td>{c.topTopic ?? "–"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>
      <Panel title="Business accounts contacting you most" action={<Text size={200} className={s.muted}>from the latest {fmtNum((sample.data ?? []).length)} account conversations</Text>}>
        {sample.isLoading ? <Loading label="" /> : (
          <table className={s.table}>
            <thead><tr><th>Account</th><th>Conversations</th><th>Negative</th><th>Repeat</th><th>Sentiment</th></tr></thead>
            <tbody>
              {accounts.map((a) => (
                <tr key={a.id} data-link onClick={() => navigate(`/accounts/${a.id}`)}>
                  <td><AccountName id={a.id} /></td><td>{a.n}</td><td>{a.neg}</td><td>{a.repeat}</td><td>{fmtSentiment(a.avg)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>
      {filters.cities.length > 0 && (
        <Panel title={`Recent conversations from ${filters.cities.join(", ")}${city ? "" : ""}`}><ConversationList rows={recent.data ?? []} loading={recent.isLoading} /></Panel>
      )}
    </div>
  );
}

export function AccountName({ id }: { id: string }) {
  const q = useQuery({ queryKey: ["name", "account", id], queryFn: async () => (await import("../data/loaders")).loadName("account", id), staleTime: 60 * 60_000 });
  return <>{q.data ?? "…"}</>;
}
