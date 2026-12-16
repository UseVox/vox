import {useMemo, useState} from "react";
import {Link,useSearchParams} from "react-router";
import {useQuery} from "@tanstack/react-query";
import {Button} from "@fluentui/react-components";
import {ArrowClockwise20Regular, ArrowRight16Regular, Checkmark20Regular, Eye20Regular, Money24Regular, Box24Regular, Headset24Regular, Megaphone24Regular, ChevronRight16Regular} from "@fluentui/react-icons";
import {DAY} from "../data/analytics";
import {loadInsights,useTopics} from "../data/loaders";
import {loadTasks} from "../data/actions";
import {decisionSignals,loadDeals,usePersonal} from "../data/workspace";
import {buildBoard,latest,distinct,journeys,matches,money,shortDate,type Event,type Rule,type Finding} from "../data/decisions";
import {TaskButton} from "../components/TaskButton";
import {ErrorNote,Loading} from "../components/ui";
import {RecordLink} from "../navigation/RecordLink";
import "./today.css";

const tabs={all:"For you",service:"Service",commercial:"Commercial",revenue:"Revenue",product:"Product",watch:"Watchlist",repeats:"Repeat evidence"};
type Tab=keyof typeof tabs;
const icons={service:Headset24Regular,commercial:Megaphone24Regular,revenue:Money24Regular,product:Box24Regular};
type Personal=ReturnType<typeof usePersonal>;
type Board=ReturnType<typeof buildBoard>;
const rule=(kind:Rule["kind"],key:string,name:string,value="",limit=1):Rule=>({key,kind,name,value,limit,since:Date.now()});
const initial=(label:string)=>label.replace(/^Vox Lab · /,"");
const uniqContacts=(rows:Event[])=>distinct(rows.map(e=>e.contactId)).length;
function Trend({rows,today}:{rows:Event[];today:number}){
  const n=Array.from({length:15},()=>0);
  for(const row of rows){
    const i=14-Math.floor((today+DAY-1-+row.startedOn)/(2*DAY));
    if(i>=0&&i<15)n[i]++;
  }
  const high=Math.max(1,...n);
  return <svg viewBox="0 0 90 33" aria-hidden>{n.map((v,i)=><rect key={i} x={6*i} y={32-(2+29*v/high)} width="4" height={2+29*v/high} rx="2" fill="currentColor" opacity={v?0.76:0.2}/>)}</svg>;
}
export function Today(){
  const [params,set]=useSearchParams();
  const [search,find]=useState("");
  const [history,showHistory]=useState(false);
  const personal=usePersonal();
  const {rules,ready,save}=personal;
  const profile=rules.find(r=>r.kind==="profile");
  const requested=params.get("team")??profile?.value??"all";
  const tab=(Object.hasOwn(tabs,requested)?requested:"all") as Tab;
  const now=+new Date();
  const today=Math.floor(now/DAY)*DAY;
  const from=today-73*DAY;
  const topics=useTopics();
  const recent=useQuery({queryKey:["today",from],queryFn:()=>loadInsights(new Date(from),true),refetchInterval:180000});
  const signals=useQuery({queryKey:["today-signals",from],queryFn:()=>decisionSignals(new Date(from)),refetchInterval:180000});
  const deals=useQuery({queryKey:["deals",recent.dataUpdatedAt],queryFn:()=>loadDeals(recent.data!),enabled:!!recent.data,retry:false});
  const tasks=useQuery({queryKey:["tasks"],queryFn:loadTasks,retry:false});
  const events=useMemo(()=>journeys(recent.data??[],signals.data??[],topics.data??new Map()),[recent.data,signals.data,topics.data]);
  const board=useMemo(()=>buildBoard(events,deals.data??[],rules,today),[events,deals.data,rules,today]);
  const {queue,current,promises,open}=board;
  const due=promises.filter(x=>!x.closed&&x.due&&Date.parse(x.due)<=today);
  const observed=current.filter(e=>e.previous);
  const product=queue.filter(x=>x.team==="product");
  const watches=rules.filter(r=>r.kind==="watch");
  const triggered=watches.filter(w=>{const hits=matches(w,current);return hits.length>=w.limit&&hits.some(e=>latest(e)>w.since)});
  const seen=rules.find(r=>r.kind==="seen"&&r.key===tab);
  const [expand,expandAll]=useState(false);
  const changed=(f:Finding)=>!seen||f.events.some(e=>latest(e)>seen.since)||!!(f.due&&Date.parse(f.due)<=today&&Date.parse(f.due)>seen.since);
  const hidden=(f:Finding)=>rules.some(r=>r.kind==="dismiss"&&r.key===f.key&&!f.events.some(e=>latest(e)>r.since)&&now-r.since<7*DAY);
  const candidates=queue.filter(f=>(tab==="all"||f.team===tab)&& (history?hidden(f)||f.closed:!hidden(f)&&!f.closed)
    && (!search.trim()||[f.title,f.tag,f.why,f.quote,...f.events.map(e=>e.reason)].join(" ").toLowerCase().includes(search.trim().toLowerCase())));
  // Keep the first three distinct across departments and avoid surfacing the same evidence twice.
  const picks:Finding[]=[];
  if(tab==="all")for(const f of candidates){
    if(picks.length===3)break;
    if(!picks.some(x=>x.team===f.team||x.events.some(e=>e.id===f.events[0].id)))picks.push(f);
  }
  const ranked=[...picks,...candidates.filter(f=>!picks.includes(f))];
  const item=params.get("item");
  const collapse=!!seen&&!history&&!search&&!expand&&!item;
  const list=collapse?ranked.filter(changed):ranked;
  const selected=item&&!search?queue.find(f=>f.key===item&& (tab==="all"||tab===f.team)):list[0];
  const [max,more]=useState(10);
  function go(team:Tab){find("");expandAll(false);showHistory(false);more(10);set({team})}
  const refresh=()=>{void recent.refetch();void signals.refetch();void tasks.refetch();void topics.refetch()};
  if(recent.error||signals.error||topics.error)return <ErrorNote error={recent.error??signals.error??topics.error}/>;
  if(recent.isLoading||signals.isLoading||topics.isLoading||deals.isLoading)return <Loading label="Checking conversations, promises and pipeline…"/>;
  const overdue=(tasks.data??[]).filter(t=>!t.statecode&&t.scheduledend&&Date.parse(t.scheduledend)<now);
  return <div className="today">
    <header className="td-head"><div><small>{new Date(today).toLocaleDateString("en-GB",{weekday:"long",day:"numeric",month:"long",timeZone:"UTC"})}</small>
      <h1>Today’s priorities</h1></div>
      <div className="td-inline"><Button appearance="subtle" icon={<ArrowClockwise20Regular/>} disabled={recent.isFetching} onClick={refresh}>Refresh</Button>
      <Link to="/actions">Follow-ups{overdue.length?" · "+overdue.length+" overdue":""}</Link><Link className="td-primary" to="/brief">Leadership brief <ArrowRight16Regular/></Link></div></header>
    <div className="td-metrics">
      {([
        ["service","Promises due",due.length,promises.filter(p=>!p.closed).length+" open commitments",promises.flatMap(p=>p.events)],
        ["revenue","Linked pipeline",deals.error?"Unavailable":money(open),open.length+" open deals",current.filter(r=>r.opportunityId)],
        ["product","Product issues",product.length,distinct(product.flatMap(p=>p.events.map(e=>e.accountId))).length+" linked accounts",current.filter(e=>e.signals.some(s=>s.type===2||s.type===3))],
        ["repeats","Observed repeats",observed.length,current.filter(e=>e.reported).length+" reported · may overlap",observed]
      ] as [Tab,string,string|number,string,Event[]][]).map(([id,name,value,sub,rows])=>
        <button className={"td-stat "+id} key={id} onClick={()=>go(id)} aria-pressed={tab===id}><span>{name} <ChevronRight16Regular/></span><b>{value}</b><small>{sub}</small><Trend rows={rows} today={today}/></button>)}
    </div>
    <div className="td-nav">{(Object.keys(tabs) as Tab[]).map(t=><button key={t} aria-pressed={tab===t} onClick={()=>go(t)}>{tabs[t]}{t==="watch"&&!!triggered.length&&<b>{triggered.length}</b>}</button>)}</div>
    <div className="td-inline td-strip"><span>Last 30 days · {current.length.toLocaleString()} accessible conversations · {uniqContacts(current)} contacts</span>
      <details><summary>Data coverage</summary>
        <p>{current.filter(r=>r.accountId).length} linked to accounts · {current.filter(r=>r.opportunityId).length} linked to deals · {current.filter(r=>r.evidence).length} analysed with commitment detection.</p>
        <p>Bars show supporting conversations in two-day bins. Pipeline counts each visible open opportunity once, in its own currency. Amounts are estimates, not revenue at risk. Older analysis may lack commitments. Today is incomplete.</p>
        <p>Priority order considers due dates, reported risk, affected accounts, deal links and volume. For you favours different teams in the first three places. Checked {new Date(recent.dataUpdatedAt).toLocaleTimeString("en-GB")}.</p>
      </details>
      {tab!=="watch"&&tab!=="repeats"&&<button className="td-text" disabled={!ready||profile?.value===tab} onClick={()=>save({rule:rule("profile","home","My starting view",tab)})}>{profile?.value===tab?"Your starting view":"Make my starting view"}</button>}
    </div>
    {deals.error&&<div className="td-alert">Opportunity data unavailable. Check Sales and currency read privileges.</div>}
    {personal.error&&<div className="td-alert">Personalisation unavailable. Check Vox Alert Rule access. {personal.error.message}</div>}
    {!current.length&&<section className="td-panel"><h2>Start with one customer conversation</h2><Link to="/admin/setup">Connect an activity source and test the model</Link></section>}
    {tab==="repeats"?<RepeatEvidence board={board}/>:tab==="watch"?<Watches board={board} personal={personal}/>:<div className="td-columns">
      <section className="td-stack">
        <div className="td-inline"><input placeholder="Search priorities" aria-label="Search priorities" value={search} onChange={e=>find(e.target.value)}/>
          <button className="td-text" onClick={()=>{set({team:tab});showHistory(!history)}}>{history?"Back to open":"Reviewed"}</button></div>
        {!history&&<div className="td-inline td-check">
          {seen&&<button className="td-text" onClick={()=>{set({team:tab});expandAll(!expand)}}>{collapse?"Include unchanged · "+ranked.length:"Since last review"}</button>}
          <button className="td-text" disabled={!ready||!ranked.some(changed)} onClick={()=>{set({team:tab});expandAll(false);find("");void save({rule:rule("seen",tab,tabs[tab])})}}>Mark view reviewed</button>
        </div>}
        {!list.length&&<div className="td-panel">{collapse?"No new evidence since your last review.":history?"No reviewed items.":"No matching priorities."}</div>}
        {list.slice(0,max).map(f=>{const Icon=icons[f.team];return <button key={f.key} className={"td-row "+f.team} aria-pressed={selected===f} onClick={()=>set({team:tab,item:f.key},{preventScrollReset:true})}>
          <span className="td-icon"><Icon/></span><span className="td-line"><small>{tabs[f.team]} · {f.tag}</small><strong>{initial(f.title)}</strong><span>{f.why}</span></span><ChevronRight16Regular/></button>})}
        {list.length>max&&<Button onClick={()=>more(max+15)}>Show more · {list.length-max} remaining</Button>}
      </section>
      {item&&!selected&&!search&&<section className="td-panel">This priority is outside your current view, has changed, or is no longer accessible. <Link to={"/?team="+tab}>See current priorities</Link></section>}
      {selected&&<Investigation key={selected.key} finding={selected} events={events} board={board} personal={personal} hidden={hidden(selected)}/>}
    </div>}
  </div>
}
function Timeline({rows,limit=6}:{rows:Event[];limit?:number}){
  const [size,set]=useState(limit);
  return <div className="td-time">{rows.slice(0,size).map(e=><Link key={e.id} to={"/conversations/"+e.id}>
    <small>{shortDate(e.startedOn)} · {e.channel}</small>
    <span>{e.reason||e.name}<small>{e.activityType??"Activity"} · {e.direction} {e.outcome&&" · "+e.outcome}</small>{e.evidence?.cause&&<small>{e.evidence.cause}</small>}</span><ChevronRight16Regular/></Link>)}
    {rows.length>size&&<Button size="small" onClick={()=>set(size+15)}>Show {Math.min(15,rows.length-size)} more</Button>}</div>
}
function Investigation({finding:f,events,board,personal,hidden}:{finding:Finding;events:Event[];board:Board;personal:Personal;hidden:boolean}){
  const {rules,save,ready}=personal;
  const [group,rename]=useState(f.title);
  const [pick,choose]=useState(f.events.map(e=>e.id));
  const [note,explain]=useState("");
  const [confirm,ask]=useState(false);
  const [saving,busy]=useState(false);
  const event=f.events[0],promise=f.key.startsWith("promise:"), topic=f.key.startsWith("topic:");
  const existing=rules.find(x=>x.kind==="dismiss"&&x.key===f.key);
  const watchKey=event.opportunityId&&!topic?"deal:"+event.opportunityId:"topic:"+event.parent;
  const watch=rules.find(x=>x.key===watchKey&&x.kind==="watch");
  const checked=rules.find(x=>x.key===f.key&&x.kind==="resolved");
  const timeline=events.filter(e=>f.events.includes(e)||(!topic&&f.team!=="product"&&f.team!=="commercial"&&(
    (event.caseId&&e.caseId===event.caseId)||(event.issueId&&e.issueId===event.issueId)||(event.opportunityId&&event.opportunityId===e.opportunityId)||(event.contactId&&event.contactId===e.contactId))));
  const drivers=distinct(f.events.map(e=>e.evidence?.cause)).slice(0,3);
  const recovery=board.current.find(e=>e.parent===event.parent&&e.id!==event.id&&e.outcome==="Resolved"&&(e.sentiment??0)>0);
  const route="/?"+new URLSearchParams({team:f.team,item:f.key});
  const quote=f.quote??event.evidence?.quote??event.signals.find(s=>s.quote)?.quote;
  const commercial=f.events.flatMap(e=>e.signals).filter(s=>s.type>=5&&s.type<=8);
  const groups=board.queue.filter(x=>x.team==="product");
  const assign=async()=>{
    busy(true);
    try{for(const id of pick)await save({rule:rule("group","group:"+id,"Product review",group.trim())})}
    catch{return}finally{busy(false)}
  };
  return <section className={"td-panel td-detail "+f.team}>
    <div className="td-inline td-top"><span className="td-tag">{tabs[f.team]} · {f.tag}</span>
      <Button appearance="subtle" size="small" icon={<Eye20Regular/>} disabled={!ready} onClick={()=>save({rule:watch??rule("watch",watchKey,watchKey.startsWith("deal:")?f.deals[0]?.name??event.topic:event.topic),off:!!watch})}>{watch?"Watching · remove":watchKey.startsWith("deal:")?"Watch deal":"Watch topic"}</Button></div>
    <h2>{initial(f.title)}</h2><p>{f.why}</p>
    {drivers.length>0&&<div><strong>Reported causes</strong>{drivers.map(c=><p key={c}>{c}</p>)}</div>}
    {quote&&<blockquote>“{quote}”<Link to={"/conversations/"+(f.events.find(e=>e.evidence?.quote===quote||e.signals.some(s=>s.quote===quote))??event).id}>View evidence →</Link></blockquote>}
    <div className="td-advice"><strong>{f.closed?"Outcome":"Recommended next step"}</strong>
      <p>{f.closed&&promise?f.proof?"A later conversation records this action as fulfilled. Confirm it refers to the same commitment.":"Marked fulfilled by you.":f.action}</p>
      {f.proof&&<Link to={"/conversations/"+f.proof.id}>See fulfilment evidence · {shortDate(f.proof.startedOn)}</Link>}
      <div className="td-inline">
        <TaskButton subject={"Review · "+initial(f.title)} note={f.action} route={route} label="Assign follow-up"/>
        {topic&&<Link to={"/priorities?focus="+event.parent+"&outcome="+(f.events.some(e=>e.previous)?"repeat":"churn")}>Model improvement</Link>}
        {promise&&!f.proof&&<Button disabled={!ready} onClick={()=>save({rule:checked??rule("resolved",f.key,f.title),off:!!checked})}><Checkmark20Regular/>{checked?"Reopen":"Confirm fulfilled"}</Button>}
        {!f.closed&&<button className="td-text" disabled={!ready} onClick={()=>hidden&&existing?save({rule:existing,off:true}):ask(!confirm)}>{hidden?"Restore":"Snooze"}</button>}
      </div>
      {confirm&&<div className="td-inline"><input aria-label="Snooze reason" placeholder="Why can this wait?" value={note} onChange={e=>explain(e.target.value)}/><Button disabled={!ready||!note.trim()} onClick={()=>save({rule:rule("dismiss",f.key,f.title,note.trim())})}>Snooze 7 days</Button></div>}
      {hidden&&existing&&<p>{existing.value} · reopens with new evidence or after seven days</p>}
    </div>
    {!!f.deals.length&&<><h3>Linked opportunities</h3>{f.deals.map(d=><div className="td-deal" key={d.id}><div><b>{initial(d.name)}</b>
      <small>{[d.owner,d.stage,d.close&&shortDate(d.close),d.state===0?money([d]):d.state===1?"Won":"Lost"].filter(Boolean).join(" · ")}</small></div>
      <RecordLink entity="opportunity" id={d.id} label="Open deal"/></div>)}</>}
    {!!commercial.length&&<><h3>Commercial signals</h3><div className="td-inline">{distinct(commercial.map(s=>s.name)).slice(0,6).map(n=><span className="td-pill" key={n}>{n}</span>)}</div></>}
    {f.team==="product"&&<Release finding={f} personal={personal} board={board}/>}
    {f.team==="product"&&<details><summary>Edit grouping</summary><p>Choose reports, then use an existing problem to merge or a new name to split. Applies to your view.</p>
      {f.events.map(e=><label key={e.id}><input type="checkbox" checked={pick.includes(e.id)} onChange={()=>choose(pick.includes(e.id)?pick.filter(i=>i!==e.id):[...pick,e.id])}/>{e.reason}</label>)}
      <div className="td-inline"><input list="problems" aria-label="Problem name" value={group} maxLength={140} onChange={e=>rename(e.target.value)}/><datalist id="problems">{groups.map(g=><option key={g.key}>{g.title}</option>)}</datalist>
      <Button disabled={saving||!ready||!pick.length||!group.trim()} onClick={assign}>Save grouping</Button></div></details>}
    {topic&&<p>{f.events.length} conversations vs {f.prior} in the prior 30 days. {uniqContacts(f.events)} distinct contacts. {f.events.filter(e=>e.reported).length} reported prior contact.</p>}
    <h3>{topic||f.team==="product"?"Supporting conversations":"Customer journey"} · {timeline.length}</h3>
    <Timeline rows={timeline}/>
    {recovery&&<p><Link to={"/conversations/"+recovery.id}>Compare a resolved conversation on {event.topic} →</Link></p>}
    <div className="td-inline">{event.accountId&&<Link to={"/accounts/"+event.accountId}>Account history</Link>}{event.contactId&&<Link to={"/contacts/"+event.contactId}>Contact history</Link>}
    {event.caseId&&<RecordLink entity="incident" id={event.caseId} label="Open case"/>}</div>
  </section>
}
function RepeatEvidence({board}:{board:Board}){
  const [tab,pick]=useState(0);
  const inbound=board.current.filter(e=>e.direction==="Inbound");
  const groups=[
    {label:"Observed",note:"A previous inbound conversation on the same case or issue within 14 days.",rows:inbound.filter(e=>e.previous)},
    {label:"Reported",note:"The customer mentioned previous contact or chasing. This can overlap with observed repeats.",rows:inbound.filter(e=>e.reported)},
    {label:"Inferred",note:"Same contact and topic within 14 days without a matching issue. Check these before drawing conclusions.",rows:inbound.filter(e=>e.possible)},
    {label:"Both observed and reported",note:"The customer reported a repeat and the matching issue has a previous inbound contact.",rows:inbound.filter(e=>e.previous&&e.reported)},
  ];
  const group=groups[tab];
  return <section className="td-panel"><h2>What counts as a repeat?</h2>
    <p>{inbound.length} inbound conversations · {inbound.filter(e=>e.isRepeat).length} combined flags in Overview · {inbound.filter(e=>e.issueId||e.caseId).length} linked to an issue or case.</p>
    <div className="td-inline">{groups.map((g,i)=><Button key={g.label} appearance={i===tab?"primary":"secondary"} onClick={()=>pick(i)}>{g.label} · {g.rows.length}</Button>)}</div>
    <p>{group.note} Evidence follows your record access. Do not add these overlapping counts.</p>
    {group.rows.slice(0,50).map(e=><div key={e.id} className="td-pair">
      {(e.previous||e.possible)&&<Link to={"/conversations/"+(e.previous??e.possible)!.id}>{shortDate((e.previous??e.possible)!.startedOn)} · {(e.previous??e.possible)!.channel} → </Link>}
      <Link to={"/conversations/"+e.id}>{shortDate(e.startedOn)} · {e.channel} · {e.reason}</Link>
      <small>{e.signals.find(s=>s.type===10||s.type===11)?.quote}</small></div>)}
    {group.rows.length>50&&<small>Showing the latest 50 matches.</small>}
  </section>
}
function Watches({board,personal}:{board:Board;personal:Personal}){
  const [phrase,edit]=useState("");
  const [limit,set]=useState(3);
  const {rules,save,ready}=personal;
  const watches=rules.filter(r=>r.kind==="watch");
  const draft=rule("watch","phrase:"+phrase.trim().toLowerCase(),phrase.trim(),phrase.trim(),limit);
  return <section className="td-panel"><h2>Your watchlist</h2><p>Track a phrase in reasons, key phrases, signals and reported causes. Watch a deal or topic from its priority. Alerts use your accessible conversations over the last 30 days.</p>
    <form className="td-inline" onSubmit={async e=>{e.preventDefault();await save({rule:draft});edit("")}}>
      <input aria-label="Watch phrase" placeholder="e.g. invoice export" maxLength={100} required minLength={3} value={phrase} onChange={e=>edit(e.target.value)}/>
      <label>Alert at <input aria-label="Minimum matches" type="number" required min={1} max={10000} value={limit} onChange={e=>set(+e.target.value)}/> matches</label>
      <Button type="submit" appearance="primary" disabled={!ready||phrase.trim().length<3}>Watch phrase</Button></form>
    {phrase.trim().length>=3&&<p>{matches(draft,board.current).length} matches so far</p>}
    <p>Teams and email require a personal Power Automate flow. The daily digest contains a count and a secure link. In-app alerts work without a flow.</p>
    {watches.map(w=>{const rows=matches(w,board.current);const fresh=rows.filter(e=>latest(e)>w.since).length;return <section key={w.id} className="td-watch">
      <div className="td-inline"><span className="td-tag">{rows.length>=w.limit?"Threshold met":"Monitoring"}</span><b>{w.name}</b><span>{rows.length} of {w.limit} · {fresh} new</span>
      <label>Delivery <select disabled={!ready} value={w.delivery??"app"} onChange={e=>save({rule:{...w,delivery:e.target.value as Rule["delivery"]}})}>
        <option value="app">In app</option><option value="teams">Teams + app</option><option value="email">Email + app</option></select></label>
      <label>Threshold <input type="number" min={1} max={10000} defaultValue={w.limit} disabled={!ready} onBlur={e=>{if(e.target.validity.valid&&+e.target.value>0&&+e.target.value!==w.limit)void save({rule:{...w,limit:+e.target.value}});else e.target.value=String(w.limit)}}/></label>
      <Button size="small" disabled={!ready||!fresh} onClick={()=>save({rule:{...w,since:Date.now()}})}>Mark read</Button>
      <Button size="small" disabled={!ready} onClick={()=>save({rule:w,off:true})}>Remove</Button></div>
      <Timeline rows={rows} limit={3}/></section>})}
  </section>
}

function Release({finding,personal,board}:{finding:Finding;personal:Personal;board:Board}){
  const {rules,save,ready}=personal;
  const prior=rules.find(r=>r.kind==="release"&&r.key===finding.key);
  const today=new Date().toISOString().slice(0,10);
  const [date,setDate]=useState(prior?.value??today);
  const [name,setName]=useState(prior?.name??"");
  const accounts=distinct(finding.events.flatMap(e=>e.accountId?[e.accountId]:[]));
  const cut=Date.parse(prior?.value??"");
  const before=distinct(finding.events.flatMap(e=>e.accountId&&+e.startedOn<cut?[e.accountId]:[]));
  const after=board.current.filter(e=>e.accountId&&before.includes(e.accountId)&&+e.startedOn>=cut+DAY);
  const returned=distinct(after.map(e=>e.accountId)).length;
  const affected=distinct(after.filter(e=>finding.events.includes(e)).map(e=>e.accountId)).length;
  return <details><summary>{prior?"Review release · "+prior.name:"Track release or workaround"}</summary>
    {prior&&<p>From {prior.value} · {before.length} prior reporting accounts. {returned} contacted us after launch, {affected} on this problem. Counts cover the current 30-day window. Silence does not confirm a fix.</p>}
    <div className="td-inline"><input placeholder="Release or workaround" aria-label="Release or workaround" value={name} maxLength={160} onChange={e=>setName(e.target.value)}/>
      <input type="date" aria-label="Rollout date" value={date} max={today} onChange={e=>setDate(e.target.value)}/>
      <Button disabled={!ready||!name.trim()||!date||date>today} onClick={()=>save({rule:rule("release",finding.key,name.trim(),date)})}>Save rollout</Button></div>
    <p>{accounts.length} reporting accounts · {uniqContacts(finding.events)} distinct contacts. Saved to your view.</p>
    {accounts.map((a,i)=><Link key={a} to={"/accounts/"+a}>Account {i+1} · {finding.events.filter(e=>e.accountId===a).length} reports ↗ </Link>)}
  </details>
}
