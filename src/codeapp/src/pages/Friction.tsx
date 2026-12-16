import type { TopicRow } from "../data/types";
import { useReportNavigate } from "../navigation/useReportNavigate";
import { useMemo, useState } from "react";

import { useQuery } from "@tanstack/react-query";
import { Text } from "@fluentui/react-components";
import { loadSignalQuotes, useCube, usePhraseFacts } from "../data/cube";
import { similar, stemSet, topLevelOf } from "../data/analytics";
import { Empty, ErrorNote, Loading, PageHeader, Panel } from "../components/ui";
import { useUi } from "../components/format";
import { HBar } from "../components/charts";

interface Group { name: string; names: Set<string>; stems: Set<string>; mentions: number; customers: number; topics: Map<string, number>; prev: number }

export function Friction() {
  const s = useUi();
  const { data, error, filters } = useCube();
  const fr = usePhraseFacts("friction");
  const [open, setOpen] = useState<string>();

  const groups = useMemo(() => {
    if (!data || !fr.data) return null;
    const ts = new Set(filters.topics);
    const inScope = (t?: string) => !ts.size || (!!t && (ts.has(t) || ts.has(topLevelOf(t, data.topics) ?? "")));
    const gs: Group[] = [];
    for (const x of fr.data) {
      if (!inScope(x.topicId)) continue;
      if (x.date >= data.period.from && x.date < data.period.to) add(gs, data.topics, x.text, x.topicId, x.count, x.customers, false);
      else if (x.date >= data.prevPeriod.from && x.date < data.prevPeriod.to) add(gs, data.topics, x.text, x.topicId, x.count, x.customers, true);
    }
    return gs.filter((g) => g.mentions > 0).sort((a, b) => b.customers - a.customers).slice(0, 30);
  }, [data, fr.data, filters.topics]);

  if (error || fr.error) return <ErrorNote error={error ?? fr.error} />;
  if (!groups) return <Loading />;
  return (
    <div className={s.page}>
      <PageHeader title="Quiet friction" subtitle="Recurring complaints by date and topic. Customer counts are summed across days and may include the same person more than once." />
      {groups.length > 0 && (
        <Panel title="Most widespread frictions"><HBar data={groups.slice(0, 10).map((g) => ({ name: g.name, value: g.customers }))} valueFormatter={(v) => `${v} customers`} /></Panel>
      )}
      <Panel>
        {groups.length === 0 && <Empty>No frictions detected in this period.</Empty>}
        <table className={s.table}>
          <thead><tr><th>Friction</th><th>Customers</th><th>Mentions</th><th>vs previous</th><th>Topics</th></tr></thead>
          <tbody>
            {groups.map((g) => (
              <FrictionRow key={g.name} g={g} open={open === g.name} onToggle={() => setOpen(open === g.name ? undefined : g.name)} />
            ))}
          </tbody>
        </table>
      </Panel>
    </div>
  );
}

function FrictionRow({ g, open, onToggle }: { g: Group; open: boolean; onToggle: () => void }) {
  const s = useUi();
  const navigate = useReportNavigate();
  const quotes = useQuery({ queryKey: ["quotes", g.name], queryFn: () => loadSignalQuotes(g.name, 3), enabled: open });
  const delta = g.prev ? Math.round(((g.mentions - g.prev) / g.prev) * 100) : undefined;
  return (
    <>
      <tr data-link onClick={onToggle}>
        <td><Text weight="semibold">{g.name}</Text>{g.names.size > 1 && <Text size={200} className={s.muted}> (+{g.names.size - 1} similar)</Text>}</td>
        <td>{g.customers}</td>
        <td>{g.mentions}</td>
        <td>{delta === undefined ? "new" : `${delta > 0 ? "+" : ""}${delta}%`}</td>
        <td>{[...g.topics.keys()].slice(0, 3).join(", ")}</td>
      </tr>
      {open && (
        <tr>
          <td colSpan={5}>
            {quotes.isLoading && <Text size={200}>Loading quotes…</Text>}
            {(quotes.data ?? []).map((q, i) => (
              <div key={i} className={s.quote} style={{ margin: "4px 0", cursor: "pointer" }} onClick={() => navigate(`/conversations/${q.insightId}`)}>“{q.quote}”</div>
            ))}
          </td>
        </tr>
      )}
    </>
  );
}

    function add(gs: Group[], topics: Map<string,TopicRow>, text: string, topicId: string | undefined, count: number, customers: number, isPrev: boolean) {
      const stems = stemSet(text);
      let g = gs.find((x) => similar(x.stems, stems));
      if (!g) { g = { name: text, names: new Set(), stems, mentions: 0, customers: 0, topics: new Map(), prev: 0 }; gs.push(g); }
      g.names.add(text);
      if (isPrev) { g.prev += count; return; }
      g.mentions += count; g.customers += customers;
      const t = topics.get(topLevelOf(topicId, topics) ?? "")?.name;
      if (t) g.topics.set(t, (g.topics.get(t) ?? 0) + count);
    }
