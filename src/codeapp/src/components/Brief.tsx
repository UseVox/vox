import { useMemo } from "react";
import { Link, useLocation, useSearchParams } from "react-router";
import { ArrowRight20Regular, ChatMultiple20Regular, ArrowRepeatAll20Regular, EmojiSad20Regular, Warning20Regular } from "@fluentui/react-icons";
import { breakdown, measures, timeline, type Measure } from "../data/brief";
import type { Fact } from "../data/facts";
import type { Period, TopicRow } from "../data/types";
import { reportLink } from "../navigation/reportLink";
import { Chart, Sparkline } from "./charts";
import { fmtNum, fmtSigned } from "./format";

const styles = {
  n: ["#6346ee", ChatMultiple20Regular], repeat: ["#187ad2", ArrowRepeatAll20Regular],
  neg: ["#dc516f", EmojiSad20Regular], churn: ["#c57914", Warning20Regular]
} as const;
const scopes = {n:"", repeat:"repeat=1", neg:"sentiment=negative", churn:"risk=1"};
const labels = {n:"All conversations", repeat:"Repeat conversations", neg:"Sentiment ≤ −0.15", churn:"Churn score ≥ 0.60"};
const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB",{timeZone:"UTC",day:"numeric",month:"short"});

interface Props {
  rows: Fact[]; baseline: Fact[]; topics: Map<string,TopicRow>; period: Period; comparison: Period;
  cmpLabel: string; complete: boolean;
}

export function Brief({rows, baseline, topics, period, comparison, cmpLabel, complete}: Props) {
  const {search} = useLocation();
  const [params,setParams] = useSearchParams();
  const selected = params.get("metric");
  const key: Measure = selected === "repeat" || selected === "neg" || selected === "churn" ? selected : "n";
  const choose = (id: Measure) => setParams(p => {
    if (id === "n") p.delete("metric");
    else p.set("metric", id);
    return p;
  });
  const metrics = useMemo(() => (Object.keys(measures) as Measure[]).map(id => {
    const current = timeline(rows,period,id);
    const prior = complete ? timeline(baseline,comparison,id) : [];
    const n = current.reduce((s,p)=>s+p.value,0);
    const prev = prior.reduce((s,p)=>s+p.value,0);
    return {id,current,prior,n,prev};
  }),[rows,baseline,period,comparison,complete]);
  const {current,prior,n} = metrics.find(m=>m.id===key)!;
  const ranked = useMemo(()=> breakdown(rows,baseline,topics,key), [rows,baseline,topics,key]);
  const color = styles[key][0];
  const evidence = (id?: string) => reportLink("/conversations?" + scopes[key] + (id ? "&topic="+encodeURIComponent(id) : ""), search);
  const driver = complete && ranked.filter(t=>t.delta>0).sort((a,b)=>b.delta-a.delta)[0];
  return <>
    <div className="metrics">
      {metrics.map(({id,current,n,prev})=>{
        const [accent,Icon] = styles[id];
        return <button key={id} type="button" title={labels[id]} aria-pressed={key===id} className="paper metric" onClick={()=>choose(id)}>
          <span><i style={{color:accent,background:accent+"12"}}><Icon/></i>{measures[id]}</span>
          <strong>{fmtNum(n)}</strong>
          <span className="mini" style={{display:n>=100000 ? "none":undefined}}><Sparkline values={current.map(p=>p.value)} color={accent} height={42}/></span>
          <small>{complete ? <><b className={id==="n" || n===prev ? "" : n>prev ? "bad" : "good"}>{prev ? fmtSigned((n-prev)/prev) : n ? "New" : "0%"}</b> vs {fmtNum(prev)}</> : "No full comparison"}</small>
        </button>;
      })}
    </div>
    <div className="overview">
      <section className="paper">
        <div className="section-head"><h2>{measures[key]}</h2><Link to={evidence()}>View conversations <ArrowRight20Regular/></Link></div>
        <div className="legend"><i style={{background:color}}/>{day(current[0].date)} – {day(current.at(-1)!.date)}
          {complete && <><i className="dashed"/>{cmpLabel}</>}
        </div>
        <Chart height={238} option={{
          tooltip:{trigger:"axis",confine:true,renderMode:"richText"},
          grid:{left:4,right:16,bottom:6,top:20,containLabel:true},
          xAxis:{type:"category",boundaryGap:false,data:current.map(p=>p.date),axisLabel:{formatter:day,hideOverlap:true,color:"#68748b",margin:14},axisTick:{show:false},axisLine:{show:false}},
          yAxis:{type:"value",minInterval:1,axisLabel:{color:"#68748b"},splitLine:{lineStyle:{color:"#e6e9f2",type:"dashed"}}},
          series:[
            {type:"line",name:"Selected period",smooth:0.28,showSymbol:current.length===1,data:current.map(p=>p.value),color,lineStyle:{width:3},areaStyle:{color:{type:"linear",x:0,y:0,x2:0,y2:1,colorStops:[{offset:0,color:color+"54"},{offset:1,color:color+"04"}]}}},
            {type:"line",name:cmpLabel,smooth:0.28,showSymbol:prior.length===1,data:prior.map(p=>p.value),color:"#a7b1c6",lineStyle:{type:"dashed",width:2}}
          ]
        }}/>
      </section>
      <section className="paper">
        <div className="section-head"><h2>Top topics</h2><Link to={reportLink("/topics",search)}>Explore <ArrowRight20Regular/></Link></div>
        <div className="legend">{labels[key]} · ranked by count</div>
        {!ranked.length && <p>No matching conversations.</p>}
        {ranked.slice(0,5).map(t=><Link key={t.id} className="driver" to={evidence(t.id)}>
          <span>{t.name}</span><b>{fmtNum(t.n)}</b><small>{Math.round(t.n/n*100)}%</small>
          <i><i style={{width:100*t.n/ranked[0].n+"%",background:color}}/></i>
        </Link>)}
      </section>
    </div>
    {driver && <div className="focus"><div><strong>Largest increase · {driver.name}</strong>
      <div>{fmtNum(driver.n)} {key==="churn" ? "conversations flagged for churn risk" : key==="neg" ? "negative conversations" : measures[key].toLowerCase()} compared with {fmtNum(driver.prior)} in the {cmpLabel} (+{fmtNum(driver.delta)}).</div></div>
      <div className="task-meta">
        <Link to={evidence(driver.id)}>Review evidence</Link>
        <Link to={reportLink("/priorities?outcome="+(key==="n"?"repeat":key)+"&focus="+driver.id,search)}>Plan action <ArrowRight20Regular/></Link>
      </div>
    </div>}
  </>;
}
