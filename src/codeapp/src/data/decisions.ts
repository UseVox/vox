import type { InsightRow, TopicRow } from "./types";
import { DAY, topLevelOf } from "./analytics";

export type Commitment = {action:string;state:"promised"|"fulfilled";who?:string;due?:string;quote:string};
export interface Evidence {version:number;reported:boolean;cause?:string;quote?:string;problem?:string;commitments:Commitment[]}
export interface Signal {type:number;name:string;quote?:string;id:string}
export interface Opportunity {id:string;name:string;owner?:string;amount?:number;currency?:string;close?:string;state:number;account?:string;stage?:string}
export type Event = InsightRow & {signals:Signal[];parent:string;topic:string;previous?:InsightRow;possible?:InsightRow;reported:boolean};
export type Rule = {id?:string;key:string;kind:"watch"|"dismiss"|"resolved"|"profile"|"group"|"seen"|"release";name:string;value:string;limit:number;since:number;delivery?:"teams"|"email"|"app"};
export type Team = "service"|"revenue"|"product"|"commercial";
export type Finding = {key:string;team:Team;title:string;why:string;action:string;score:number;tag:string;events:Event[];deals:Opportunity[];quote?:string;due?:string;prior?:number;closed?:boolean;proof?:Event};
export const shortDate=(s:string|Date)=>new Date(s).toLocaleDateString("en-GB",{day:"numeric",month:"short",timeZone:"UTC"});
export function evidence(raw?:string):Evidence|undefined {
  if (!raw) return;
  try {
    const d=JSON.parse(raw);
    if(d?.version!==1||!Array.isArray(d.commitments))return;
    const str=(x:unknown)=>typeof x==="string"?x:undefined;
    return {version:1,reported:d.reported===true,problem:str(d.problem),cause:str(d.cause),quote:str(d.quote),
      commitments:d.commitments.filter((c:Commitment)=>c && typeof c.action==="string" && typeof c.quote==="string" && c.quote.length && ["promised","fulfilled"].includes(c.state))
        .map((c:Commitment)=>({...c,who:str(c.who),due:c.due&&/^\d{4}-\d\d-\d\d$/.test(c.due)&&Number.isFinite(Date.parse(c.due))?c.due:undefined}))};
  } catch {return}
}
export const distinct=<T,>(a:T[])=>[...new Set(a.filter(Boolean))];
export function money(rows:Opportunity[]) {
  const live=uniqueDeals(rows).filter(d=>d.state===0);
  const groups=new Map<string,number>();
  for(const d of live) if(d.currency && /^[A-Z]{3}$/.test(d.currency) && typeof d.amount==="number")groups.set(d.currency,(groups.get(d.currency)??0)+d.amount);
  return [...groups].map(([currency,amount])=>new Intl.NumberFormat("en-GB",{style:"currency",currency,maximumFractionDigits:0}).format(amount)).join(" + ")||"—";
}
const uniqueDeals=(ds:Opportunity[])=>[...new Map(ds.map(d=>[d.id,d])).values()];
const by=<T,>(rows:T[],key:(x:T)=>string|undefined)=>{
  const m=new Map<string,T[]>();
  for(const r of rows){const k=key(r);if(!k)continue;if(!m.has(k))m.set(k,[]);m.get(k)!.push(r)}
  return m;
};
const label=(x:string)=>x.charAt(0).toUpperCase()+x.slice(1);
const norm=(x:string)=>x.toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim();
function concepts(title:string){
  return new Set(norm(title).split(" ").filter(w=>w.length>3&&!["portal","missing","feature","problem","unable","error"].includes(w))
    .map(w=>w.replace(/(es|s)$/,"").replace(/^(schedul|automat).*/,"schedule").replace(/^crash.*/,"crash")));
}
function overlapping(a:Set<string>, b:Set<string>){
  const common=[...a].filter(w=>b.has(w)).length;
  return common>=2&&common/Math.min(a.size,b.size)>=0.65;
}
export const latest=(e:InsightRow)=>+(e.analysedOn??e.startedOn);
function sameThread(a:InsightRow,b:InsightRow){
  if(a.contactId&&a.contactId!==b.contactId)return false;
  if(a.caseId&&b.caseId)return a.caseId===b.caseId;
  if(a.issueId&&b.issueId)return a.issueId===b.issueId;
  // An opportunity alone can cover many customers and unrelated promises.
  return !!a.contactId && !!a.opportunityId && a.opportunityId===b.opportunityId;
}
export function journeys(rows:InsightRow[],signals:Signal[],topics:Map<string,TopicRow>,windowDays=14) {
  const map=by(signals,s=>s.id);
  const issues=new Map<string,Event>(),contacts=new Map<string,Event>();
  const events:Event[]=[];
  for(const row of [...rows].sort((a,b)=>+a.startedOn-+b.startedOn)){
    const parent=topLevelOf(row.topicId,topics)??"unclassified", ss=map.get(row.id)??[];
    const e:Event={...row,signals:ss,parent,topic:topics.get(parent)?.name??"Unclassified",reported:row.evidence?.reported??ss.some(s=>[10,11].includes(s.type)&&!!s.quote)};
    if(row.direction==="Inbound"){
      const keys=distinct([row.issueId,row.caseId]), contact=row.contactId&&row.topicId?row.contactId+"|"+row.topicId:undefined;
      const prior=(p?:Event)=>p&&+p.startedOn<+row.startedOn&&+row.startedOn-+p.startedOn<=windowDays*DAY?p:undefined;
      for(const key of keys)if(key){
        const match=prior(issues.get(key));
        if(match&&(!e.previous||match.startedOn>e.previous.startedOn))e.previous=match;
        issues.set(key,e);
      }
      if(contact){if(!e.previous)e.possible=prior(contacts.get(contact));contacts.set(contact,e)}
    }
    events.push(e);
  }
  return events.reverse();
}
export function buildBoard(events:Event[],deals:Opportunity[],rules:Rule[],today:number,days=30) {
  const start=today-(days-1)*DAY;
  const current=events.filter(e=>+e.startedOn>=start && +e.startedOn<today+DAY);
  const previous=events.filter(e=>+e.startedOn>=start-days*DAY && +e.startedOn<start);
  const findings:Finding[]=[];
  const opp=new Map(deals.map(d=>[d.id,d]));
  const linked=(rows:Event[])=>uniqueDeals(rows.flatMap(e=>e.opportunityId&&opp.has(e.opportunityId)?[opp.get(e.opportunityId)!]:[]));
  const open=linked(current).filter(d=>d.state===0);
  const fulfilled=current.filter(r=>r.evidence?.commitments.some(p=>p.state==="fulfilled")).reverse();
  const promised=new Set<string>(), used=new Set<string>();
  for(const e of current)for(const c of e.evidence?.commitments??[]){
    if(c.state!=="promised")continue;
    const key="promise:"+e.id+":"+c.action;
    if(promised.has(key))continue;
    promised.add(key);
    const proof=fulfilled.find(r=>+r.startedOn>+e.startedOn && sameThread(e,r)&& !used.has(r.id+c.action) &&
      r.evidence?.commitments.some(p=>p.state==="fulfilled"&&p.action===c.action));
    if(proof)used.add(proof.id+c.action);
    const closed=!!proof || rules.some(r=>r.key===key&&r.kind==="resolved");
    const late=c.due?Math.round((today-Date.parse(c.due))/DAY):undefined;
    const tag=closed?"Reviewed":late===undefined?"Check date":late>0?late+"d overdue":late===0?"Due today":"Due "+shortDate(c.due!);
    findings.push({key,team:"service",tag,closed,proof,due:c.due,title:label(c.action)+" · "+(linked([e])[0]?.name??e.reason??e.topic),
      score:closed?0:late===undefined?52:late>=0?94+Math.min(5,late):70,
      why:(c.who||"Team unspecified")+" · "+(proof?"Later evidence of fulfilment":closed?"Confirmed by reviewer":"No matching fulfilment recorded"),
      action:"Check the customer timeline and confirm delivery before closing.",events:[e],deals:linked([e]),quote:c.quote});
  }
  const promises=findings.slice();
  for(const [id,rows] of by(current,e=>e.opportunityId)){
    const deal=opp.get(id);if(!deal)continue;
    const settled=deal.state!==0;
    const flags=rows.filter(e=>(e.churnRisk??0)>=.6||e.signals.some(s=>[3,5,6,7,9].includes(s.type)));
    const buying=rows.some(e=>e.signals.some(s=>s.type===8));
    const late=promises.some(p=>!p.closed&&p.deals[0]?.id===id&&p.due&&Date.parse(p.due)<=today);
    const near=!!deal.close&&Date.parse(deal.close)<=today+7*DAY;
    const status=settled?(deal.state===1?"Won":"Lost"):late?"Promise due":flags.length?"Review risk":buying?"Buying intent":"Open deal";
    const signal=rows.flatMap(e=>e.signals).find(s=>[5,6,7,8,3].includes(s.type)&&s.quote);
    findings.push({key:"deal:"+id,team:"revenue",tag:status,closed:settled,score:50+(near?15:0)+(flags.length?19:0)+(late?12:0)+(buying?5:0),
      title:deal.name,why:[settled?"Closed":money([deal]),!settled&&deal.close?"Closes "+shortDate(deal.close):settled?"":"No close date",deal.owner].filter(Boolean).join(" · "),
      action:settled?"Compare the outcome with earlier signals and capture lessons for the next deal.":late?"Verify the outstanding commitment with the account owner.":flags.length?"Agree a recovery step before the next deal review.":"Confirm the next buying step and record it in Dynamics.",
      deals:[deal],events:rows,quote:signal?.quote??rows[0].evidence?.quote});
  }
  const assignments=new Map(rules.filter(r=>r.kind==="group").map(r=>[r.key,r.value]));
  for(const team of ["product","commercial"] as const){
    const types=team==="product"?[2,3]:[5,6,7,8];
    const clusters=new Map<string,{title:string;rows:Map<string,Event>;quote?:string;type:number}>();
    const names=new Map<string,Set<string>>();
    for(const e of current)for(const s of e.signals){
      if(!types.includes(s.type))continue;
      const title=(team==="product"?assignments.get("group:"+e.id)||e.evidence?.problem:undefined)||s.name;
      if(!title)continue;
      const words=concepts(title);
      const auto=team==="product"&&!assignments.has("group:"+e.id);
      const similar=auto?[...names].find(([,other])=>overlapping(other,words))?.[0]:undefined;
      const id=similar??team+":"+(team==="product"?"":s.type+":")+norm(title);
      if(auto&&!similar)names.set(id,words);
      if(!clusters.has(id))clusters.set(id,{title,rows:new Map(),quote:s.quote,type:s.type});
      clusters.get(id)!.rows.set(e.id,e);
    }
    for(const [key,group] of clusters){
      const rows=[...group.rows.values()], ds=linked(rows), n=distinct(rows.map(e=>e.accountId)).length;
      const tag=({2:"Feature request",3:"Defect",5:"Objection",6:"Competitor",7:"Pricing",8:"Buying intent"} as Record<number,string>)[group.type];
      findings.push({key,team,tag,title:group.title,score:45+Math.min(24,rows.length*3+n*2)+Math.min(24,ds.length*10)+(group.type===3?5:0),
        why:rows.length+" conversations · "+n+" linked accounts"+(ds.some(d=>d.state===0)?" · "+money(ds)+" open pipeline":""),
        action:team==="product"?"Check affected journeys and record a fix or workaround.":"Review the offer against the customer's stated need with the sales owner.",
        events:rows,deals:ds,quote:group.quote});
    }
  }
  const prev=by(previous,e=>e.parent);
  for(const [topic,rows] of by(current,e=>e.parent)){
    const base=prev.get(topic)??[];
    const repeats=rows.filter(e=>e.previous);
    const risk=rows.filter(e=>(e.churnRisk??0)>=.6);
    const delta=rows.length-base.length;
    const symptoms=by(rows.flatMap(e=>e.signals.filter(s=>s.type===0)),s=>norm(s.name));
    const top=[...symptoms.values()].sort((a,b)=>b.length-a.length)[0]?.[0];
    if(!repeats.length&&!risk.length&&delta<3)continue;
    findings.push({key:"topic:"+topic,team:"service",title:rows[0].topic,tag:delta>0?"+"+delta+" contacts":"Review service",prior:base.length,
      score:40+Math.min(30,repeats.length*5)+Math.min(15,risk.length)+Math.min(20,Math.max(delta,0)),
      why:rows.length+" conversations · "+repeats.length+" observed repeats · "+distinct(risk.map(r=>r.contactId)).length+" contacts with risk flags",
      action:top?"Investigate reported friction — "+top.name:"Review the handoff between contacts and identify the missing next step.",
      quote:top?.quote,events:rows,deals:linked(rows)});
  }
  const queue=findings.sort((a,b)=>b.score-a.score||b.events.length-a.events.length||a.key.localeCompare(b.key));
  return {queue,current,previous,promises,open,start};
}

export function matches(rule:Rule,events:Event[]){
  const phrase=norm(rule.value);
  return events.filter(e=>rule.key.startsWith("phrase:")?
    phrase.length>0&&norm([e.reason,e.topic,e.evidence?.cause,...e.keyPhrases,...e.signals.map(s=>s.name)].join(" ")).includes(phrase):
    rule.key==="topic:"+e.parent||rule.key==="deal:"+e.opportunityId);
}
