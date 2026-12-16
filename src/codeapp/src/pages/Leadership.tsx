import { useMemo, useRef } from "react";
import { Link, useLocation } from "react-router";
import { Button, Tab, TabList } from "@fluentui/react-components";
import { ArrowDownload20Regular } from "@fluentui/react-icons";
import { useQuery } from "@tanstack/react-query";
import { useCube, loadSignalCounts } from "../data/cube";
import { dates, outcomeLabels } from "../data/signalCounts";
import { inPeriod, totals } from "../data/facts";
import { compare, priorities, sample, type Outcome } from "../data/priorities";
import { fmtNum, fmtPct, useUi } from "../components/format";
import { Loading, ErrorNote, PageHeader, Panel } from "../components/ui";
import { reportLink } from "../navigation/reportLink";
import style from "./leadership.css?inline";
import "./leadership.css";

const keys:Outcome[] = ["repeat","neg","churn"];
const delta = (n:number)=> (n>0?"+":"")+fmtNum(n);
const points = (n:number)=> (n>0?"+":"")+(100*n).toFixed(1)+" pp";

export function Leadership() {
  const s = useUi();
  const {search} = useLocation();
  const print = useRef<HTMLElement>(null);
  const {data,filters,error,set,mode} = useCube();
  const period = filters.compare==="lastYear"?data?.lyPeriod:data?.prevPeriod;
  const covered = !!(data && period && data.historyStart<=period.from);
  const current = useQuery({queryKey:["signal-counts",filters],enabled:!!data,
    queryFn:()=>loadSignalCounts(filters,data!.topics)});
  const earlier = useQuery({queryKey:["signal-counts",{...filters,period}],enabled:covered,
    queryFn:()=>loadSignalCounts({...filters,period:period!},data!.topics)});
  const view = useMemo(()=>{
    if(!data || !period) return;
    const rows = inPeriod(data.all,filters.period);
    const base = covered?inPeriod(data.all,period):[];
    const count = totals(rows).n, prior = totals(base).n;
    const scope = [...filters.channels,...filters.customerTypes,...filters.cities,...filters.topics.map(id=>data.topics.get(id)?.name ?? "Unclassified"),filters.sentiment,filters.repeatOnly?"Repeat only":""].filter(Boolean).join(" · ");
    const summary = keys.map(key=>{
      const now = sample(rows,key), before = sample(base,key);
      const change = compare(now,before);
      const fixed = key==="repeat" && filters.repeatOnly || key==="neg" && filters.sentiment;
      const ranked = fixed?[]:priorities(rows,base,data.topics,key).filter(x=>x.now.count>0);
      const rising = ranked.filter(x=>x.change?.movement==="Rising").sort((a,b)=>b.change!.byRate-a.change!.byRate);
      const top = rising[0] ?? ranked[0];
      return {key,now,before,change,top,fixed};
    });
    return {count,prior,summary,scope};
  },[data,period,filters,covered]);
  if(error) return <ErrorNote error={error}/>;
  if(!view || !period) return <Loading/>;
  if(!view.count) return <Panel title="No conversations match">Change the date range or clear filters to prepare a brief.</Panel>;

  const download = ()=>{
    if(!print.current) return;
    // Serialize only the aggregate report. Strip links and interactive controls.
    const copy = print.current.cloneNode(true) as HTMLElement;
    copy.querySelectorAll("a").forEach(a=>a.replaceWith(document.createTextNode(a.textContent ?? "")));
    const html = `<!doctype html><html lang="en"><head><meta charset="utf-8">
      <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
      <meta name="viewport" content="width=device-width,initial-scale=1"><title>Vox · Leadership brief</title>
      <style>body{background:#f6f7fb;margin:2vw}${style}</style></head><body>${copy.outerHTML}</body></html>`;
    const href = URL.createObjectURL(new Blob([html],{type:"text/html;charset=utf-8"}));
    const a = document.createElement("a");
    a.href=href;
    a.download="Vox-brief-"+new Date().toISOString().slice(0,10)+".html";
    a.click();
    setTimeout(()=>URL.revokeObjectURL(href),1500);
  };
  const loading = current.isLoading || (covered && earlier.isLoading);
  const failed = !!(current.error || (covered && earlier.error));
  return <div className={s.page}>
    <PageHeader title="Leadership brief" subtitle="Download a standalone report with topic names, filter labels and totals. Review before sharing.">
      <TabList size="small" selectedValue={filters.compare} onTabSelect={(_,d)=>set("cmp",d.value==="lastYear"?"ly":undefined)}>
        <Tab value="previous">Previous period</Tab><Tab value="lastYear">Last year</Tab>
      </TabList>
      <Button appearance="primary" icon={<ArrowDownload20Regular/>} onClick={download} disabled={loading}>Download HTML</Button>
    </PageHeader>
    <article className="leadership" ref={print}>
      <header>
        <div><strong>Vox</strong> / Customer intelligence {import.meta.env.MODE==="demo" && "· Synthetic preview"}</div>
        <h2>{dates(filters.period)}</h2>
        <div>{covered ? "Compared with "+dates(period):"Insufficient comparison history"} · UTC</div>
        <div>{view.scope || "All conversations"} · {mode==="detail"?"Accessible records · 400-day history":"Organisation totals"}</div>
      </header>
      <div className="summary-stats">
        <div>Conversations<b>{fmtNum(view.count)}</b><small>{covered ? delta(view.count-view.prior)+" vs comparison":"—"}</small></div>
        {view.summary.map(x=><div key={x.key}>{outcomeLabels[x.key]}<b>{x.now.base?fmtPct(x.now.rate,1):"—"}</b>
          <small>{x.change?points(x.change.delta)+" · ":""}{fmtNum(x.now.count)} of {fmtNum(x.now.base)}</small>
        </div>)}
      </div>
      <h3>Where to focus</h3>
      {view.summary.map(({key,top,fixed})=><div className="brief-topic" key={key}>
        <b>{outcomeLabels[key]}</b>
        {top ? <div>
          <Link to={reportLink("/priorities?outcome="+key+"&focus="+top.id,search)}>{top.name}</Link>
          {" · "}{fmtNum(top.now.count)} of {fmtNum(top.now.base)} ({fmtPct(top.now.rate,1)}).
          {top.change?.movement==="Rising" ? ` Up ${points(top.change.delta)}, about ${fmtNum(Math.round(top.change.byRate))} more than expected at the previous rate.` :
            " Highest affected volume."}
        </div> : <div>{fixed?"Outcome fixed by filters.":"No recorded events."}</div>}
      </div>)}
      <h3>Commercial and product signals</h3>
      {loading ? <p>Counting distinct conversations…</p> : failed ? <p>Signal data unavailable. Counts have been omitted.</p> :
        <div className="brief-signals">{["Sales","Product"].map(team=>{
          const list = current.data?.filter(x=>x.team===team) ?? [];
          const max = Math.max(1,...list.map(x=>x.count));
          return <section key={team}><Link to={reportLink("/lenses?lens="+team.toLowerCase(),search)}>{team}</Link>
            {list.map(x=>{
              const prior = covered ? earlier.data?.find(p=>p.type===x.type) : undefined;
              return <div key={x.type}><span>{x.name}</span><i><i style={{width:100*x.count/max+"%"}}/></i>
                <b>{fmtNum(x.count)}</b><small>{prior ? delta(x.count-prior.count):"—"}</small></div>;
            })}
          </section>;
        })}</div>}
      <footer>
        Counts and changes in the signal lists use distinct, accessible conversations per signal. A conversation can appear in several groups. Bars scale within each team.
        Negative share uses scored conversations. Churn risk counts scores ≥ 0.60. Rate changes use percentage points (pp).
        Focus topics prioritise clear rate increases, then volume. The current day may be incomplete.
        <div>Prepared {new Date().toISOString().slice(0,16).replace("T"," ")} UTC · Internal use</div>
      </footer>
    </article>
  </div>;
}
