// In-memory local fixture. Vite aliases the SDK only when serving in demo mode.
const themes = [
  ["Billing & payments","Charged twice after upgrading","My invoice still shows two charges.",3],
  ["Account access","Password reset link expired","The reset link had expired by the time it arrived.",3],
  ["Delivery & tracking","Tracking has stopped updating","Can you tell me when the parcel will arrive?",0],
  ["Plans & pricing","Request for a team quote","Could you quote for another fifty seats?",8],
  ["Returns & refunds","Refund still outstanding","I will cancel if I have to chase this refund again.",9],
  ["Integrations","Request for a Teams connector","We need alerts in Microsoft Teams.",2],
  ["Onboarding","Help with first import","The import guide was really clear.",4],
  ["Renewals","Annual increase too high","The increase is outside our budget.",7],
] as const;
const cities = ["Manchester","Glasgow","London","Leeds","Bristol"];
const guid = (i:number) => "00000000-0000-4000-8000-"+String(i).padStart(12,"0");
const topics = themes.map(([vox_name],i)=>({vox_name,vox_status:586200000,vox_topicid:guid(i+1),vox_lenses:[0,1,5,6].includes(i)?"product":"sales"}));
let seed = 42;
function random() {seed = seed*16807%2147483647; return seed/2147483647;}
type Row = Record<string,string|number|boolean>;
const records:Row[] = [];
const metrics:Row[] = [];
const signals:Row[] = [];
const now = Date.now();
for(let d=0; d<400; d++){
  const date = new Date(now-d*86400000).toISOString().slice(0,10);
  const count = Math.floor((d<30?106:92)*(1+0.22*Math.cos(d*0.83)+random()*0.45));
  for(let i=0;i<count;i++){
    const j = d<18 && random()<0.23 ? 0 : Math.floor(random()**1.5*themes.length);
    const [,reason,quote,type] = themes[j];
    const topic = guid(j+1), id = guid(records.length+101);
    const started = new Date(Date.parse(date)+random()*(d?86400000:now-Date.parse(date))).toISOString();
    const channel = 586200000+Math.floor(random()*3);
    const effort = 1+Math.floor(random()*5), sent = j===6 ? 0.8 : random()*1.5-(j===0?0.88:0.37);
    const repeat = random()<(j===0?(d<18?0.53:0.23):j===1&&d>35?0.3:0.13), risk = sent < -0.2 && random()<0.45;
    const city = cities[Math.floor(random()*5)], segment = random()<0.65?"Business":"Consumer";
    const duration = Math.round(random()**2*1080);
    const row = {vox_conversationinsightid:id,vox_startedon:started,vox_direction:586200000,vox_name:reason,vox_reason:reason,vox_summary:quote,vox_keyphrases:reason,
      vox_channel:channel,vox_dim01:city,vox_dim03:segment,_vox_primarytopic_value:topic,vox_sentiment:sent,vox_effort:effort,vox_isrepeat:repeat,
      vox_churnrisk:risk?0.85:0.1,vox_durationseconds:duration,vox_status:586200003};
    const pattern=i%31;
    const customer=guid(710000+j*500+(d%9)*31+pattern);
    const linked=[0,3,5,7].includes(j)&&i%7===0;
    const promise=j===0&&d===4&&i<5;
    const quoteText=promise?"The team promised a refund on the last call.":quote;
    Object.assign(row,{
      _vox_contact_value:customer,_vox_account_value:guid(750000+j*50+pattern),_vox_issue_value:customer,
      ...(linked?{_vox_opportunity_value:guid(850000+j)}:{}),
      vox_analysedon:started,vox_summary:quoteText,
      vox_analysisjson:JSON.stringify({version:1,reported:repeat,quote:quoteText,problem:j===0?"Duplicate charges after upgrade":undefined,
        commitments:promise?[{state:"promised",action:"refund",quote:quoteText,who:"Billing",due:new Date(now-86400000).toISOString().slice(0,10)}]:[]})
    });
    records.push(row);
    metrics.push({vox_date:date,_vox_topic_value:topic,vox_volume:1,vox_customers:1,vox_channel:channel,vox_customertype:segment,vox_value:city,
      vox_sentimentcount:1,vox_sentimentsum:sent,vox_negativecount:+(sent<=-0.15),vox_positivecount:+(sent>=0.15),vox_repeatcount:+repeat,
      vox_effortcount:1,vox_effortsum:effort,vox_churnriskcount:+risk,vox_durationcount:1,vox_durationsecondssum:duration,
      vox_bucketstart:started,vox_phrase:reason,vox_count:1,vox_kind:"phrase"});
    signals.push({...row,vox_signalid:guid(records.length+100000),vox_type:586200000+type,vox_quote:quote,vox_occurredon:started,_vox_conversationinsight_value:id,_vox_topic_value:topic});
  }
}
const tables:Record<string,Row[]> = {vox_topics:topics,vox_conversationinsights:records,vox_metricdailies:metrics,vox_metricdimensions:metrics,
  vox_metricintervals:metrics,vox_phrasedailies:metrics,vox_signals:signals,contacts:cities.map(address1_city=>({address1_city,n:4000}))};

// Only the simple AND/OR clauses emitted by Vox's report queries.
function predicates(filter:string) {
  return filter.split(" and ").map(group=>{
    const tests = group.replaceAll("vox_conversationinsight/","").replace(/^\(|\)$/g,"").split(" or ").map(term=>{
      const match = term.match(/^(\w+) (eq|lt|gt|ge|le|ne) (.+)$/);
      if (!match) {
        const text = term.match(/contains\((\w+),'(.*?)'/);
        return (r:Row)=>!text || String(r[text[1]]).toLowerCase().includes(text[2].toLowerCase());
      }
      const [,key,op,raw] = match;
      const value = raw.replace(/^'|'$/g,"");
      return (r:Row)=>{
        const v = r[key], x = typeof v==="number"?Number(value):value;
        if (op==="eq") return String(v)===value;
        if (op==="ne") return String(v)!==value && v!==undefined;
        return op==="lt"?v<x:op==="gt"?v>x:op==="ge"?v>=x:v<=x;
      };
    });
    return (r:Row)=>tests.some(test=>test(r));
  });
}
const users = [
  {systemuserid:guid(500001),fullname:"Alex Taylor", internalemailaddress:"alex@example.test"},
  {systemuserid:guid(500002),fullname:"Morgan Patel", internalemailaddress:"morgan@example.test"},
];
const ownerLabel = "_ownerid_value@OData.Community.Display.V1.FormattedValue";
const day = (offset:number)=>new Date(now+offset*86400000).toISOString();
tables.vox_alertrules=[];
tables.transactioncurrencies=[{transactioncurrencyid:guid(850011),isocurrencycode:"GBP"}];
tables.opportunities=[0,3,5,7].map((j,k)=>({opportunityid:guid(850000+j),_transactioncurrencyid_value:guid(850011),
  name:["Branch network renewal","Enterprise expansion","Service desk rollout","Regional renewal"][k],
  estimatedvalue:[48500,42000,27500,65000][k],estimatedclosedate:day(5+k),statecode:0,[ownerLabel]:users[k%2].fullname}));
tables.tasks = [
  {activityid:guid(600001),subject:"Check duplicate charges after upgrades",description:"Review the billing timeline and test a clearer invoice breakdown.",category:"Vox follow-up",subcategory:"v1|repeat|"+guid(1)+"|20",statecode:0,scheduledend:day(3),[ownerLabel]:"Alex Taylor"},
  {activityid:guid(600002),subject:"Review renewal objections with Sales",description:"Compare renewal feedback before finalising the next pricing communication.",category:"Vox follow-up",statecode:0,scheduledend:day(-1),[ownerLabel]:"Morgan Patel"},
  {activityid:guid(600003),subject:"Simplify account recovery",description:"Send a fresh reset link when the original expires.",category:"Vox follow-up",subcategory:"v1|repeat|"+guid(2)+"|20",statecode:1,actualend:day(-35),[ownerLabel]:"Alex Taylor"},
];
export const getContext = async () => undefined;
export const getClient = () => ({
  async retrieveMultipleRecordsAsync(table:string,{filter="",orderBy=[],top}:{filter?:string,orderBy?:string[],top?:number}={}) {
    if (table==="systemusers") {
      const term = filter.match(/startswith\(fullname,'([^']*)'/)?.[1].toLowerCase() ?? "";
      return {success:true,data:users.filter(u=>u.fullname.toLowerCase().startsWith(term)||u.internalemailaddress.startsWith(term))};
    }
    const tests = predicates(filter);
    const rows = (tables[table]??[]).filter(r=>tests.every(test=>test(r)));
    if(orderBy.length){
      const [key,dir] = orderBy[0].split(" ");
      rows.sort((a,b)=>a[key]===b[key]?0:(a[key]>b[key]?1:-1)*(dir==="desc"?-1:1));
    }
    return {success:true,data:rows.slice(0,top),count:rows.length};
  },
  async createRecordAsync(table:string,record:Row) {
    if(table==="vox_alertrules"){
      const item={...record,vox_alertruleid:guid(900000+tables.vox_alertrules.length)};
      tables.vox_alertrules.push(item);
      return {success:true,data:item};
    }
    if(table!=="tasks") throw new Error("Administration requires a connected environment.");
    const person = users.find(u=>String(record["ownerid@odata.bind"]).includes(u.systemuserid)) ?? users[0];
    const task = {...record,activityid:guid(600001+tables.tasks.length),statecode:0,[ownerLabel]:person.fullname};
    tables.tasks.unshift(task);
    return {success:true,data:task};
  },
  async updateRecordAsync(table:string,id:string,record:Row) {
    if(table==="vox_alertrules"){
      const rule=tables.vox_alertrules.find(r=>r.vox_alertruleid===id);
      if(!rule)throw Error("Rule not found");
      return {success:true,data:Object.assign(rule,record)};
    }
    const index=tables.tasks.findIndex(t=>t.activityid===id);
    if(table!=="tasks"||index<0) throw new Error("Only sample tasks can be updated.");
    tables.tasks[index]={...tables.tasks[index],...record};
    return {success:true,data:tables.tasks[index]};
  },
  async retrieveRecordAsync(_:string,id:string){return {success:true,data:records.find(r=>r.vox_conversationinsightid===id)};},
  async executeAsync({dataverseRequest}:{dataverseRequest:{parameters:{operationName:string}}}){
    if(dataverseRequest.parameters.operationName==="vox_RefreshRollups") return {success:true,data:{ResultJson:"{}"}};
    return {success:false,error:{message:"Connect to Power Apps to use AI and administration. This preview is read-only."}};
  }
});
