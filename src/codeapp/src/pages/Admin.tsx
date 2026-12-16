import { useMutation, useQuery } from "@tanstack/react-query";
import { Badge, Button, Text } from "@fluentui/react-components";
import { ArrowClockwise20Regular, Wrench20Regular } from "@fluentui/react-icons";
import { useNavigate } from "react-router";
import { useHostContext } from "../navigation/host";
import { addTopic, loadEmergingTopics, loadRecentErrors, loadStatusCounts, retryFailed, useTopics } from "../data/loaders";
import { ErrorNote, Empty, Kpi, Loading, PageHeader, Panel } from "../components/ui";
import { fmtNum, useUi } from "../components/format";

export function Admin() {
  const s = useUi();
  const counts = useQuery({ queryKey: ["statusCounts"], queryFn: loadStatusCounts, refetchInterval: 30_000 });
  const errors = useQuery({ queryKey: ["recentErrors"], queryFn: loadRecentErrors, refetchInterval: 60_000 });
  const topics = useTopics();
  const navigate = useNavigate();
  const host = useHostContext();
  const emerging = useQuery({ queryKey: ["emergingTopics"], queryFn: loadEmergingTopics });
  const add = useMutation({ mutationFn: (g: { name: string; examples: string[] }) => addTopic(g.name, `Customers contacting about ${g.name.toLowerCase()}. e.g. ${g.examples.slice(0, 2).join("; ")}`), onSuccess: () => { emerging.refetch(); topics.refetch(); } });
  const retry = useMutation({ mutationFn: () => retryFailed(250), onSuccess: () => { counts.refetch(); errors.refetch(); } });
  if (counts.error) return <ErrorNote error={counts.error} />;
  if (!counts.data) return <Loading label="Loading status…" />;
  const c = counts.data;
  const total = Object.values(c).reduce((a, b) => a + b, 0);

  return (
    <div className={s.page}>
      <PageHeader title="Admin" subtitle="Processing status and configuration. Every setting is a Dataverse table, so you can also edit it in the Vox Admin app.">
        <Button appearance="primary" icon={<Wrench20Regular />} onClick={() => navigate("/admin/setup")}>Run setup</Button>
      </PageHeader>
      <div className={s.grid}>
        <Kpi label="Conversations captured" value={fmtNum(total)} />
        <Kpi label="Analysed" value={fmtNum(c.Analysed)} hint={total ? `${Math.round((c.Analysed / total) * 100)}% complete` : undefined} />
        <Kpi label="Queued / in progress" value={fmtNum(c.Pending + c.Processing)} hint="Refreshes every 30 seconds" />
        <Kpi label="Skipped (no text)" value={fmtNum(c.Skipped)} />
        <Kpi label="Errors" value={fmtNum(c.Error)} />
      </div>
      <div className={s.halves}>
        <Panel
          title="Recent errors"
          action={c.Error > 0 && (
            <Button size="small" icon={<ArrowClockwise20Regular />} disabled={retry.isPending} onClick={() => retry.mutate()}>
              {retry.isPending ? "Re-queuing…" : retry.data !== undefined ? `Re-queued ${retry.data}` : "Retry failed"}
            </Button>
          )}
        >
          {errors.data?.length === 0 && <Empty>No errors.</Empty>}
          {errors.data?.map((e) => (
            <div key={e.vox_conversationinsightid} style={{ padding: "4px 0" }}>
              <Text weight="semibold">{e.vox_name}</Text>
              <br />
              <Text size={200} className={s.muted}>{e.vox_statusreason}</Text>
            </div>
          ))}
        </Panel>
        <Panel title="Topic taxonomy">
          {[...(topics.data?.values() ?? [])].filter((t) => !t.parentId).map((t) => (
            <div key={t.id} style={{ padding: "3px 0" }}>
              <Text weight="semibold">{t.name}</Text>{" "}
              {(t.lenses ?? "").split(",").filter(Boolean).map((l) => <Badge key={l} size="small" appearance="tint" style={{ marginLeft: 4 }}>{l.trim()}</Badge>)}
              <br />
              <Text size={200} className={s.muted}>{t.description}</Text>
            </div>
          ))}
        </Panel>
      </div>
      <Panel title="Emerging topics" action={<Text size={200} className={s.muted}>suggested by the AI when no existing topic fitted · last 90 days</Text>}>
        {emerging.isLoading && <Text size={200}>Looking for emerging topics…</Text>}
        {emerging.data?.length === 0 && <Empty>Every recent conversation fitted an existing topic.</Empty>}
        {emerging.data && emerging.data.length > 0 && (
          <table className={s.table}>
            <thead><tr><th>Suggested topic</th><th>Conversations</th><th>Examples</th><th></th></tr></thead>
            <tbody>
              {emerging.data.map((g) => (
                <tr key={g.name}>
                  <td><Text weight="semibold">{g.name}</Text></td>
                  <td>{g.count}</td>
                  <td><Text size={200}>{g.examples.join(" · ")}</Text></td>
                  <td><Button size="small" disabled={add.isPending} onClick={() => add.mutate(g)}>Add as topic</Button></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <Text size={200} className={s.muted}>New topics apply to conversations analysed from now on. Re-run analysis on history from the Vox Admin app if needed.</Text>
      </Panel>
      <Panel title="Diagnostics">
        <table className={s.table}>
          <tbody>
            <tr><td>Environment</td><td>{host?.app.environmentId ?? "–"}</td></tr>
            <tr><td>App</td><td>{host?.app.appId ?? "–"}</td></tr>
            <tr><td>Dataverse</td><td>{host?.app.dataverseOrgUrl ?? "–"}</td></tr>
            <tr><td>Signed in as</td><td>{host?.user.userPrincipalName ?? "–"}</td></tr>
            <tr><td>Build</td><td>{import.meta.env.MODE}</td></tr>
          </tbody>
        </table>
      </Panel>
    </div>
  );
}
