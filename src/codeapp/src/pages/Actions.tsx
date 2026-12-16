import { useMemo, useState } from "react";
import { Button, TabList, Tab } from "@fluentui/react-components";
import { ArrowClockwise20Regular, Checkmark20Regular } from "@fluentui/react-icons";
import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import { Link } from "react-router";
import { taskEvidence } from "../navigation/deepLink";
import { measurement } from "../data/measurement";
import { loadInsights } from "../data/loaders";
import { factFromInsight } from "../data/facts";
import { loadTasks, ownerNames, completeTask, type Task } from "../data/actions";
import { useDailyFacts, useRollupRefresh } from "../data/cube";
import { useTopics } from "../data/loaders";
import { topLevelOf } from "../data/analytics";
import { groupFacts, type Fact } from "../data/facts";
import { decodeGoal, impact, outcomes, utcDay } from "../data/priorities";
import { fmtDate, fmtPct, useUi } from "../components/format";
import { ErrorNote, Loading, PageHeader, Panel } from "../components/ui";
import { RecordLink } from "../navigation/RecordLink";
import { TaskButton } from "../components/TaskButton";

const late = (task:Task, now:Date) => task.statecode===0 && task.scheduledend && +new Date(task.scheduledend)<+now;

export function Actions() {
  const s = useUi();
  const tasks = useQuery({queryKey:["tasks"],queryFn:loadTasks,retry:false,refetchOnMount:"always"});
  const ids = [...new Set((tasks.data ?? []).flatMap(t=>t._ownerid_value && !t["_ownerid_value@OData.Community.Display.V1.FormattedValue"]?[t._ownerid_value]:[]))].sort();
  const names = useQuery({queryKey:["task-owners",ids],queryFn:()=>ownerNames(ids),enabled:ids.length>0,retry:false});
  const daily = useDailyFacts();
  const topics = useTopics();
  useRollupRefresh();
  const [tab,select] = useState("open");
  const today = new Date();
  const grouped = useMemo(()=>{
    const facts = daily.data ?? [];
    const map = topics.data;
    return { rows:map ? groupFacts(facts, f=>topLevelOf(f.topicId,map)) : new Map<string,Fact[]>(),
      start:facts.reduce((n,f)=>Math.min(n,utcDay(f.date)),Infinity) };
  },[daily.data, topics.data]);
  const open = (tasks.data ?? []).filter(t=>t.statecode===0).sort((a,b)=>(a.scheduledend??"z").localeCompare(b.scheduledend??"z"));
  const done = (tasks.data ?? []).filter(t=>t.statecode===1);
  const overdue = open.filter(t=>late(t,today));
  const list = tab==="done"?done:tab==="late"?overdue:open;
  return <div className={s.page}>
    <PageHeader title="Follow-ups" subtitle="Dynamics 365 tasks you can access, across all report filters.">
      <Button icon={<ArrowClockwise20Regular/>} disabled={tasks.isFetching} onClick={()=>tasks.refetch()}>Refresh</Button>
      <TaskButton subject="" label="New task" />
    </PageHeader>
    <TabList selectedValue={tab} onTabSelect={(_,d)=>select(String(d.value))}>
      <Tab value="open">Open · {open.length}</Tab><Tab value="late">Overdue · {overdue.length}</Tab><Tab value="done">Completed · {done.length}</Tab>
    </TabList>
    {tasks.error ? <ErrorNote error={tasks.error}/> : tasks.isLoading ? <Loading/> :
      !list.length && <Panel title={tab==="late"?"Nothing overdue":"No tasks in this view"}><Link to="/priorities">Review opportunities</Link></Panel>}
    {(daily.error || topics.error) && <ErrorNote error={daily.error ?? topics.error}/>}
    {list.map(task=>{
      const goal = decodeGoal(task.subcategory);
      return <TaskCard key={task.activityid} task={task} ownerName={names.data?.get(task._ownerid_value ?? "")} today={today} start={grouped.start}
        topic={goal && topics.data?.get(goal.topic)?.name} rows={goal && grouped.rows.get(goal.topic)}/>;
    })}
    {tasks.data?.length===200 && <small>Showing 200 tasks, open tasks first. Open Dynamics 365 for the complete history.</small>}
    {tab==="done" && <small>Comparisons use equal numbers of full UTC days before and after launch (completion for older tasks), up to 28 on each side. The launch day and today are excluded. Other changes may affect results.</small>}
  </div>;
}

function TaskCard({task,rows,start,topic,today,ownerName}:{task:Task;ownerName?:string;rows?:Fact[];start:number;topic?:string;today:Date}) {
  const goal = decodeGoal(task.subcategory);
  const client = useQueryClient();
  const [confirm,setConfirm] = useState(false);
  const [launch,setLaunch]=useState(today.toISOString().slice(0,10));
  const source=taskEvidence(task.description??"");
  const scope=measurement(source?.path,goal);
  const broken=!!goal&&!!source?.path.includes("measure=2")&&!scope;
  const finish = useMutation({mutationFn:()=>completeTask(task.activityid,scope?launch:undefined),onSuccess:()=>client.invalidateQueries({queryKey:["tasks"]})});
  const cut=scope?task.actualstart:task.actualend;
  const history=useQuery({queryKey:["outcome-history",utcDay(today)],enabled:!!scope&&!!cut&&task.statecode===1,
    queryFn:()=>loadInsights(new Date(utcDay(today)-400*86400000))});
  const pool=scope&&history.data?.filter(scope.sameTopic);
  const result=!broken&&goal&&cut&&task.statecode===1
    ? scope ? pool&&impact(pool.filter(scope.selected).map(factFromInsight),goal,new Date(cut),today,utcDay(today)-400*86400000)
      : rows&&impact(rows,goal,new Date(cut),today,start) : undefined;
  const comparison=scope&&pool&&goal&&cut&&impact(pool.filter(e=>!scope.selected(e)).map(factFromInsight),goal,new Date(cut),today,utcDay(today)-400*86400000);
  const owner = task["_ownerid_value@OData.Community.Display.V1.FormattedValue"] ?? ownerName;

  const note = source?.note ?? task.description;
  return <section className="paper follow">
    <div className="section-head">
      <div className="task-meta">
        {owner && <strong>{owner}</strong>}
        {task.statecode===1 ? <span>Completed {task.actualend && fmtDate(new Date(task.actualend))}</span> :
          <span className={late(task,today)?"overdue":""}>{task.scheduledend ? (late(task,today)?"Overdue · ":"Due ")+fmtDate(new Date(task.scheduledend)):"No due date"}</span>}
      </div>
      <RecordLink entity="task" id={task.activityid} label="Open in Dynamics 365"/>
    </div>
    <h2>{task.subject}</h2>
    {note && <p>{note}</p>}
    {source && <Link to={source.path}>Review original evidence</Link>}
    {goal && <Link to={`/priorities?focus=${goal.topic}&outcome=${goal.key}`}>{topic ?? "View topic"} · {outcomes[goal.key]}</Link>}
    {scope&&<p>{scope.label} · Original baseline {scope.baseline} · Outcomes use accessible conversations{cut?" · Launched "+cut.slice(0,10):""}</p>}
    {broken&&<p>Original measurement filters unavailable. Cannot compare.</p>}
    {history.error&&<ErrorNote error={history.error}/>}
    {task.statecode===0 ? <div className="task-meta">
      {confirm ? <>
        <strong>Complete this Dynamics task?</strong>
        {scope&&<label>Launch date (UTC) <input type="date" max={today.toISOString().slice(0,10)} value={launch} onChange={e=>setLaunch(e.target.value)}/></label>}
        <Button disabled={finish.isPending||!!scope&&!launch} appearance="primary" onClick={()=>finish.mutate()}>Confirm completion</Button>
        <Button disabled={finish.isPending} onClick={()=>setConfirm(false)}>Cancel</Button>
      </> : <Button size="small" icon={<Checkmark20Regular/>} onClick={()=>setConfirm(true)}>Mark complete</Button>}
    </div> : goal && <div className="goal-note">
      {result ? <>
        <strong>{fmtPct(result.before.rate,1)} → {fmtPct(result.now.rate,1)} · {result.days} days each side</strong>
        <p>{result.before.count} of {result.before.base} before · {result.now.count} of {result.now.base} after · {result.change.movement}</p>
        {comparison&&<p>Other segments on this topic · {fmtPct(comparison.before.rate,1)} → {fmtPct(comparison.now.rate,1)}. Relative difference in changes {((result.change!.delta-comparison.change!.delta)*100).toFixed(1)} pp. Observational comparison only.</p>}
        {result.before.count ? <>Target ≤ {fmtPct(result.target,1)} · {result.days<28?"In progress":result.change.movement==="Small sample"?"Too little data":result.met?"Target met":"Target missed"}</> : "No baseline events to reduce"}
      </> : "No comparable full days on both sides of launch in the available history."}
    </div>}
    {finish.error && <ErrorNote error={finish.error}/>}
  </section>;
}
