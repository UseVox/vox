import type { AskResult, Citation, ExplainResult } from "../src/data/ai";
export type Row = Record<string,string|number|boolean>;
type Params = Record<string,string>;
const hints = [
  "Send a corrected invoice and confirm when the duplicate payment will be reversed.",
  "Offer a fresh link on the expiry screen and check delivery times.",
  "Send the next tracking update before customers need to chase it.",
  "Send a quote with a per-seat breakdown and the total annual cost.",
  "Give the customer a refund date and a named contact for updates.",
  "Check which alerts customers need in Teams before planning the connector.",
  "Link the import guide directly from the upload screen.",
  "Compare the renewal quote with last year’s bill and explain the difference.",
];
export const channels = ["Email","Phone","Chat"];

export function respond(records:Row[], topics:Row[], body:Params, explain:boolean): AskResult | ExplainResult {
  const start = performance.now();
  const f = JSON.parse(body.FiltersJson);
  const before = new Date(2*Date.parse(f.from)-Date.parse(f.to)).toISOString();
  const match = (list:unknown[],v:unknown)=>!list?.length || list.includes(v);
  const scoped = records.filter(r=>{
    const s = Number(r.vox_sentiment);
    return r.vox_startedon >= before && r.vox_startedon < f.to &&
      (!body.TopicId || r._vox_primarytopic_value===body.TopicId) &&
      match(f.channels,r.vox_channel) && match(f.topicIds,r._vox_primarytopic_value) &&
      match(f.cities,r.vox_dim01) && match(f.customerTypes,r.vox_dim03) &&
      (!f.repeatOnly || r.vox_isrepeat) &&
      (!f.sentiment || f.sentiment===(s<=-.15?"negative":s>=.15?"positive":"neutral"));
  });
  const current = scoped.filter(r=>r.vox_startedon>=f.from);
  const previous = scoped.filter(r=>r.vox_startedon<f.from);
  const topic = (r:Row)=>topics.findIndex(t=>t.vox_topicid===r._vox_primarytopic_value);
  const cite = (r:Row,i:number):Citation=>({n:i+1,id:String(r.vox_conversationinsightid),title:String(r.vox_reason),
    channel:channels[Number(r.vox_channel)-586200000],date:String(r.vox_startedon),topic:String(topics[topic(r)].vox_name)});
  const rank = (rows:Row[],past:Row[],key:string,change=false)=>{
    const groups = new Map<Row[string],Row[]>();
    for(const row of rows) {
      const k=row[key];
      if(!groups.has(k))groups.set(k,[]);
      groups.get(k)!.push(row);
    }
    return [...groups].map(([k,items])=>{
      const prior=past.filter(r=>r[key]===k).length;
      return {items,prior,score:items.length-(change?prior:0)};
    }).sort((a,b)=>b.score-a.score);
  };
  if(explain){
    const repeats = body.Kind==="reduce-repeat";
    const sample = current.filter(r=>!repeats||r.vox_isrepeat);
    const groups = rank(sample,previous.filter(r=>!repeats||r.vox_isrepeat),"vox_reason",!repeats);
    return {current:current.length,previous:previous.length,generatedOn:new Date().toISOString(),basedOn:sample.length,
      summary:!sample.length?"No matching examples in this period. Try a wider date range.":repeats?
        sample.length+" of "+current.length+" conversations involved repeat contact.":
        current.length+" conversations in this period, compared with "+previous.length+" in the preceding period.",
      items:groups.slice(0,3).map(({items,prior})=>({title:String(items[0].vox_reason),
        detail:items.length+" reports, compared with "+prior+" previously. "+hints[topic(items[0])],citations:items.slice(0,2).map(cite)}))};
  }
  let q=body.Question.toLowerCase();
  const history=JSON.parse(body.HistoryJson || "[]");
  if(/^(why|how|what (should|can)|tell me more|show (me )?examples)\b/.test(q)&&history.length&&!/repeat|price|bill|cancel/.test(q))q+=" "+history.at(-1).q.toLowerCase();
  const city=/location|cit(y|ies)|region|where/.test(q);
  const growth=city||/grow|change|trend|increas|rise|spik/.test(q);
  const interests=[/bill|invoice|charg/,/login|password|access/,/delivery|track|parcel/,/seat|quot|buy|sales/,/refund|return/,/integrat|teams|feature/,/import|onboard/,/renew/];
  const focus=interests.findIndex(pattern=>pattern.test(q));
  const namedCity=["Manchester","Glasgow","London","Leeds","Bristol"].find(name=>q.includes(name.toLowerCase()));
  const namedChannel=channels.findIndex(name=>q.includes(name.toLowerCase()));
  const accepts=(r:Row)=>{
    if(namedCity && r.vox_dim01!==namedCity)return false;
    if(namedChannel>=0 && r.vox_channel!==586200000+namedChannel)return false;
    const j=topic(r);
    if(/cancel|churn|leav/.test(q))return j===4;
    if(/pric|cost|budget|expensive/.test(q))return j===7||j===3;
    if(focus>=0&&focus!==j)return false;
    if(/repeat|chas|contact us again/.test(q))return !!r.vox_isrepeat;
    if(/frustrat|negative|angry|complain/.test(q))return Number(r.vox_sentiment)<=-.15;
    if(/positive|praise|happy/.test(q))return Number(r.vox_sentiment)>=.15;
    return true;
  };
  const rows=current.filter(accepts),past=previous.filter(accepts);
  const groups=rank(rows,past,city?"vox_dim01":"vox_reason",growth).slice(0,3);
  const citations:Citation[]=[];
  const observations= [
    "Customers describe two payments after moving to a new plan.",
    "Customers say the reset email arrives after the link has expired.",
    "Customers are asking for updates between dispatch and delivery.",
    "Teams are asking about seat prices and contract length.",
    "Customers mention cancellation while waiting for a refund.",
    "Teams want notifications in the tools they already use.",
    "Customers credit the import guide and sample file for a smoother start.",
    "Customers are comparing the renewal price with their budget and competing quotes.",
  ];
  const bullets=groups.map(({items,prior},i)=>{
    const example=city?rank(items,[],"vox_reason")[0].items[0]:items[0];
    citations.push(cite(example,i));
    return "- **"+(city?example.vox_dim01+" · ":"")+example.vox_reason+"** — "+items.length+
      (city?" contacts in this city":" conversations")+(growth?" vs "+prior+" previously":"")+". “"+example.vox_summary+"” ["+(i+1)+"]";
  });
  const lead=groups[0];
  const summary=!lead?"":city?String(lead.items[0].vox_dim01)+" had "+lead.items.length+" contacts, compared with "+lead.prior+" previously.":
    growth?String(lead.items[0].vox_reason)+" changed from "+lead.prior+" to "+lead.items.length+" conversations.":
    observations[topic(lead.items[0])];
  const answer=rows.length?summary+"\n\n"+
    "**"+rows.length+" of "+current.length+" conversations** "+(growth?"in this view, compared with "+past.length+" in the preceding period.":"in this view.")+
    "\n\n"+bullets.join("\n")+"\n\n**Next step** · "+hints[topic(groups[0].items[0])]:
    "I couldn’t find matching examples in this selection. Try removing a filter or widening the date range.";
  return {answer,citations,scope:{from:f.from,to:f.to,conversations:current.length,description:"Sample conversations in this view"},
    elapsedMs:performance.now()-start,followUps:["Why do customers contact us again about billing?","Which topics are growing?","What are customers saying about prices?","Which cities changed most?"].filter(x=>x.toLowerCase()!==q).slice(0,3)};
}
