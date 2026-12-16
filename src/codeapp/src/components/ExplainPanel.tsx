import { useReportNavigate } from "../navigation/useReportNavigate";
import { useQuery } from "@tanstack/react-query";
import { Button, Link, Spinner, Text, makeStyles, tokens } from "@fluentui/react-components";
import { ArrowClockwise16Regular, Sparkle16Regular } from "@fluentui/react-icons";

import { explain } from "../data/ai";

const useStyles = makeStyles({
  box: { display: "flex", flexDirection: "column", gap: tokens.spacingVerticalS },
  item: { display: "flex", flexDirection: "column", gap: "2px", paddingLeft: tokens.spacingHorizontalM, borderLeft: `3px solid ${tokens.colorBrandStroke2}` },
  meta: { color: tokens.colorNeutralForeground3, fontStyle: "italic" },
});

/** AI explanation (why a topic changed / how to reduce repeat contacts), with links to the evidence. */
export function ExplainPanel({ kind, topicId, filtersJson, title }: { kind: "topic-change" | "reduce-repeat"; topicId: string; filtersJson: string; title: string }) {
  const s = useStyles();
  const navigate = useReportNavigate();
  const q = useQuery({ queryKey: ["explain", kind, topicId, filtersJson], queryFn: () => explain(kind, topicId, filtersJson), enabled: false, retry: false });
  const refresh = useQuery({ queryKey: ["explain-force", kind, topicId, filtersJson], queryFn: () => explain(kind, topicId, filtersJson, true), enabled: false, retry: false });
  const data = refresh.data ?? q.data;

  return (
    <div className={s.box}>
      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
        <Sparkle16Regular />
        <Text weight="semibold">{title}</Text>
        {data && <Button size="small" appearance="transparent" icon={<ArrowClockwise16Regular />} onClick={() => refresh.refetch()} disabled={refresh.isFetching} title="Regenerate" />}
      </div>
      {!data && !q.isFetching && <div><Button size="small" icon={<Sparkle16Regular/>} onClick={() => q.refetch()}>Explain with Vox</Button></div>}
      {(q.isLoading || refresh.isFetching) && <Spinner size="tiny" label="Vox is reading the conversations…" labelPosition="after" />}
      {q.error && !data && <Text size={200} className={s.meta}>Couldn't generate an explanation: {(q.error as Error).message}</Text>}
      {data && !refresh.isFetching && (
        <>
          <Text>{data.summary}</Text>
          {data.items.map((it, i) => (
            <div key={i} className={s.item}>
              <Text weight="semibold">{it.title}</Text>
              <Text size={200}>
                {it.detail}{" "}
                {it.citations.slice(0, 4).map((c) => (
                  <Link key={c.n} onClick={() => navigate(`/conversations/${c.id}`)} title={c.title} style={{ marginRight: 4 }}>
                    [{c.n}]
                  </Link>
                ))}
              </Text>
            </div>
          ))}
          <Text size={100} className={s.meta}>
            {import.meta.env.MODE==="demo"?"Sample explanation from":"AI-generated from"} {data.basedOn} recent conversations · {new Date(data.generatedOn).toLocaleString()}
          </Text>
        </>
      )}
    </div>
  );
}
