import { useMemo, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router";
import { Tab, TabList } from "@fluentui/react-components";
import { ArrowRight20Regular, CheckmarkCircle20Regular } from "@fluentui/react-icons";
import { useQuery } from "@tanstack/react-query";
import { useCube, loadExamples } from "../data/cube";
import { inPeriod } from "../data/facts";
import { filtersJson, type Filters } from "../data/filters";
import { guid, isOutcome, outcomes, priorities, segments, scopeFor, instructions, type Priority, type Outcome } from "../data/priorities";
import type { TopicRow } from "../data/types";
import { reportLink } from "../navigation/reportLink";
import { TaskButton } from "../components/TaskButton";
import { ExportButton } from "../components/ExportButton";
import { ExplainPanel } from "../components/ExplainPanel";
import { Loading, ErrorNote, PageHeader, Panel } from "../components/ui";
import { fmtPct, fmtNum, fmtDateTime, useUi } from "../components/format";

const points = (n:number) => (n>0?"+":"")+(100*n).toFixed(1)+" pp";
const signed = (n:number) => (Math.round(n)>0?"+":"")+fmtNum(Math.round(n));
const rate = (p:Priority["now"])=>p.base ? fmtPct(p.rate,1) : "—";

export function Priorities() {
  const s = useUi();
  const [params] = useSearchParams();
  const { filters,data,error,set,rangeLabel } = useCube();
  const outcome = params.get("outcome");
  const key = isOutcome(outcome) ? outcome : "repeat";
  const rising = params.get("rank")==="rate";
  const items = useMemo(()=>{
    if (!data) return [];
    const prior = filters.compare==="previous"?data.prevPeriod:data.lyPeriod;
    const current = inPeriod(data.all,data.period);
    const previous = data.historyStart<=prior.from ? inPeriod(data.all,prior) : [];
    const ranked = priorities(current,previous,data.topics,key).filter(i=>i.now.count>0);
    return rising ? ranked.filter(x=>x.change?.movement==="Rising")
      .sort((a,b)=>b.change!.byRate-a.change!.byRate) : ranked;
  },[data,filters.compare,key,rising]);
  if (error) return <ErrorNote error={error}/>;
  if (!data) return <Loading/>;
  const requested = params.get("focus");
  const focus = items.find(x=>x.id===requested) ?? items[0];
  const biased = (key==="repeat" && filters.repeatOnly) || (key==="neg" && filters.sentiment);
  return <div className={s.page}>
    <PageHeader title="Priorities" subtitle={rangeLabel+" · Rates compared with "+(filters.compare==="previous"?"the previous period":"the same period last year")}>
      <ExportButton filename={"vox-"+key} rows={items.map(x=>({
        topic:x.name,measure:outcomes[key],events:x.now.count,denominator:x.now.base,rate:rate(x.now),
        previousEvents:x.before.count, previousDenominator:x.before.base,previousRate:rate(x.before),
        percentagePointChange:x.change && +(x.change.delta*100).toFixed(2),movement:x.change?.movement ?? "No baseline",
      }))}/>
      <Link className="board-link" to="/actions"><CheckmarkCircle20Regular/>Follow-ups</Link>
    </PageHeader>
    <div className="priority-controls">
      <TabList selectedValue={key} onTabSelect={(_,d)=>set("outcome",String(d.value))}>
        {Object.entries(outcomes).map(([id,label])=><Tab key={id} value={id}>{label}</Tab>)}
      </TabList>
      <select aria-label="Comparison" value={filters.compare} onChange={e=>set("cmp",e.target.value==="lastYear"?"ly":undefined)}>
        <option value="previous">Previous period</option><option value="lastYear">Last year</option>
      </select>
    </div>
    {requested && focus && focus.id !== requested && !biased && <div className="goal-note">The linked topic has no matching events in this ranking. Showing {focus.name}.</div>}
    {biased ? <Panel title="This filter fixes the outcome">
      <Link to={"?"+without(params,key==="repeat"?"repeat":"sentiment")}>Remove the {key==="repeat"?"repeat-only":"sentiment"} filter to compare rates</Link>
    </Panel> : <div className="priority-grid">
      <section className="paper queue">
        <div className="section-head"><h2>Topics · {items.length}</h2>
          <select aria-label="Rank topics" value={rising?"rate":"count"} onChange={e=>set("rank",e.target.value==="rate"?"rate":undefined)}>
            <option value="count">Most affected</option><option value="rate">Rising rates</option>
          </select>
        </div>
        <p>{rising?"Ranked by extra events at the selected volume.":"Ranked by affected conversations."}</p>
        <div className="queue-rows">
          {items.map(i=><button key={i.id} aria-pressed={focus.id===i.id} onClick={()=>set("focus",i.id)}>
            <span><strong>{i.name}</strong><b>{fmtNum(i.now.count)}</b></span>
            <span><small>{rate(i.now)} of {fmtNum(i.now.base)}</small>
            <small className={i.change?.movement}>{i.change ? points(i.change.delta):"No baseline"}</small></span>
          </button>)}
        </div>
        {!items.length && <p>{rising?"No clear rate increases. Try Most affected or a longer period.":"No matching events in this period."}</p>}
        <details><summary>How ranking works</summary>
          <p>One conversation counts once per measure. Sentiment uses only scored conversations. Churn counts scores of at least 0.60. Repeat and churn rates use all conversations in the topic.</p>
          <p>Rising and falling require at least 30 observations per period and non-overlapping 95% Wilson intervals. This screening rule treats conversations as independent, even when the same customer returns. Changes are in percentage points (pp).</p>
        </details>
      </section>
      {focus ? <Investigation key={focus.id+key} row={focus} measure={key} filters={filters} topics={data.topics} /> :
        <Panel title="Try another comparison">A topic needs observations in both periods to show a rate change.</Panel>}
    </div>}
  </div>;
}

function without(p: URLSearchParams, key:string) {
  const next = new URLSearchParams(p);
  next.delete(key);
  return next.toString();
}

function Investigation({row,measure,filters,topics}:{row:Priority;measure:Outcome;filters:Filters;topics:Map<string,TopicRow>}) {
  const { search } = useLocation();
  const [reduction,target] = useState(20);
  const [minutes,setMinutes] = useState("8");
  const [by,group] = useState<"channel"|"customerType"|"topicId"|"city">("channel");
  const {now,before,change,id} = row;
  const projected = now.count*reduction/100;
  const evidence = reportLink(`/conversations?topic=${id}&${scopeFor[measure]}`,search);
  const scope = {...filters,topics:[id]};
  const examples = useQuery({
    queryKey:["priority-examples",scope,measure],
    queryFn:()=>loadExamples({...scope,repeatOnly:measure==="repeat"||filters.repeatOnly,
      sentiment:measure==="neg"?"negative":filters.sentiment},
      {order:"vox_startedon desc",top:3,extra:measure==="churn"?"vox_churnrisk ge 0.6":undefined}),
  });
  const groups = useMemo(()=>segments(row,measure,by),[row,measure,by]);
  const canTrack = guid.test(id);
  const cohort=Array.from(topics.values()).filter(t=>t.id===id||t.parentId===id).map(t=>t.id).filter(t=>!filters.topics.length||filters.topics.includes(id)||filters.topics.includes(t));
  const taskRoute = reportLink(`/priorities?measure=2&cohort=${cohort.join(",")}&events=${now.count}&base=${now.base}&focus=${id}&outcome=${measure}&range=custom&from=${filters.period.from.toISOString().slice(0,10)}&to=${new Date(+filters.period.to-1).toISOString().slice(0,10)}`,search);
  return <div className="investigation">
    <section className="paper analysis">
      <div className="section-head"><h2>{row.name}</h2><span className={"movement "+change?.movement}>{change?.movement ?? "No baseline"}</span></div>
      <div className="readout">
        <div><small>{outcomes[measure]}</small><b>{fmtNum(now.count)}</b><small>of {fmtNum(now.base)} {measure==="neg"?"scored":""} conversations</small></div>
        <div><small>Current rate</small><b>{rate(now)}</b><small>Previously {rate(before)}</small></div>
        <div><small>Rate change</small><b>{change ? points(change.delta):"—"}</b><small>{change ? signed(now.count-before.count)+" events":"No comparison"}</small></div>
      </div>
      {change && <div className="components">
        <strong>What changed?</strong>
        <p>At the earlier rate, {fmtNum(now.base)} conversations would produce about {fmtNum(Math.round(now.base*before.rate))} events. {fmtNum(now.count)} were observed.</p>
        <div><span>Volume effect <b>{signed(change.byVolume)}</b></span><span>Rate effect <b>{signed(change.byRate)}</b></span></div>
        <small>Volume effect holds the earlier rate fixed. Rate effect uses the current volume. Figures are rounded.</small>
      </div>}
    </section>
    <section className="paper scenario">
      <div className="section-head"><h2>Set an improvement goal</h2><strong>−{reduction}%</strong></div>
      <input type="range" aria-label="Relative reduction" min="5" max="80" step="5" value={reduction} onChange={e=>target(+e.target.value)}/>
      <div className="section-head">
        <div><b>{fmtNum(Math.round(projected))}</b> fewer {measure==="repeat"?"repeat flags":measure==="neg"?"negative conversations":"risk flags"} · target {fmtPct(now.rate*(1-reduction/100),1)}</div>
        {measure==="repeat" && <label><input type="number" min="0" max="1440" value={minutes} onChange={e=>setMinutes(e.target.value)}/> min per contact</label>}
      </div>
      <p>{measure==="repeat" && minutes && +minutes>0 && +minutes<=1440 ? <strong>About {(projected*(+minutes)/60).toFixed(1)} staff hours per period. </strong> : null}Scenario assumes the same volume and mix.</p>
      <TaskButton goal={canTrack?{topic:id,key:measure,reduction}:undefined} subject={`Reduce ${outcomes[measure].toLowerCase()} · ${row.name}`} route={taskRoute}
        note={instructions[measure]} label="Plan follow-up"/>
    </section>
    <section className="paper analysis">
      <div className="section-head"><h2>Where to investigate</h2>
        <select aria-label="Breakdown" value={by} onChange={e=>group(e.target.value as typeof by)}>
          <option value="channel">Channel</option><option value="customerType">Customer type</option><option value="topicId">Subtopic</option>
          {row.facts.some(f=>f.city)&&<option value="city">Location</option>}
        </select>
      </div>
      <div className="slices"><small>Segment</small><small>Events</small><small>Rate</small><small>Change</small></div>
      {groups.slice(0,8).map(g=>{
        const label = by==="topicId" ? topics.get(g.name)?.name ?? "Unclassified" : g.name;
        const param = {channel:"channel",customerType:"ctype",city:"city",topicId:"topic"}[by];
        const [path,query] = evidence.split("?");
        const q = new URLSearchParams(query);
        q.set(param,encodeURIComponent(g.name));
        return <div className="slices" key={g.name}>
          {g.name==="Unknown" || by==="topicId" && g.name===id ? <span>{label}</span> : <Link to={path+"?"+q}>{label}</Link>}
          <b>{fmtNum(g.now.count)}</b><span>{rate(g.now)}</span><span className={g.change?.movement}>{g.change?points(g.change.delta):"—"}</span>
        </div>;
      })}
      {groups.length===1 && groups[0].name==="Unknown" && <small>Unavailable in this rollup. Try a different breakdown.</small>}
    </section>
    <section className="paper analysis">
      <div className="section-head"><h2>Recent evidence</h2><Link className="board-link" to={evidence}>View conversations <ArrowRight20Regular/></Link></div>
      {examples.isLoading && <Loading/>}
      {examples.error && <ErrorNote error={examples.error}/>}
      {examples.data?.length===0 && <p>No matching records visible to you.</p>}
      {examples.data?.map(e=><Link key={e.id} className="example-link" to={reportLink("/conversations/"+e.id,search)}>
        <strong>{e.reason || e.name}</strong><small>{e.channel} · {fmtDateTime(e.startedOn)}</small>
      </Link>)}
      <p>{instructions[measure]}</p>
      {canTrack && measure==="repeat" && <ExplainPanel title="How could we reduce repeat contacts?" topicId={id} filtersJson={filtersJson(scope)} kind="reduce-repeat"/>}
    </section>
  </div>;
}
