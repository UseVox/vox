// Vite swaps the Power Apps SDK for this in-memory client only in demo builds.
import { channels, respond, type Row } from "./answers";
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
const variants = [
  ["Duplicate card payment","I moved to Pro yesterday and both payments have left my account.",3],
  ["Reset email delayed","I’ve requested three reset emails. The last one took an hour.",0],
  ["Missing dispatch confirmation","The order still says processing. Has it left the warehouse?",0],
  ["Monthly contract requested","We can’t commit to a full year until the trial ends.",5],
  ["Refund missing after return","You received my return last Tuesday. If the refund doesn’t arrive today I’ll cancel.",9],
  ["Teams notifications missing","Please send a Teams message when a customer asks to cancel.",2],
  ["Sample file made setup easier","The example spreadsheet helped me get all our contacts in first time.",4],
  ["Lower competitor quote","Northstar quoted less for the same number of licences.",6],
] as const;
const cities = ["Manchester","Glasgow","London","Leeds","Bristol"];
const guid = (i:number) => "00000000-0000-4000-8000-"+String(i).padStart(12,"0");
const topics = themes.map(([vox_name],i)=>({vox_name,vox_status:586200000,vox_topicid:guid(i+1),vox_lenses:[0,1,5,6].includes(i)?"Product":"Sales",vox_description:themes[i][1]}));
let seed = 42;
function random() {seed = seed*16807%2147483647; return seed/2147483647;}
const records:Row[] = [], metrics:Row[] = [], signals:Row[] = [], friction:Row[]=[];
const contacts:Row[]=[], issues:Row[]=[];
const accounts=Array.from({length:48},(_,i)=>({accountid:guid(750000+i),name:
  ["Cedar","Lark","Haven","Willow","Beacon","Oakwell","Firth","Juniper"][i%8]+" "+
  ["Studios","Logistics","Partners","Energy","Retail","Group"][Math.floor(i/8)]}));
const now = Date.now();
const day = (offset:number)=>new Date(now+offset*86400000).toISOString();
const option = 586200000;
const deals=[0,3,5,7,7,0,3,5];
const recent=themes.map(()=>[] as Row[]);
for(let d=799; d>=0; d--){
  const date = day(-d).slice(0,10);
  const count = Math.floor((d<30?10:8)*(1+0.32*Math.cos(d*0.83)+random()*0.45));
  for(let i=0;i<count;i++){
    const promise=(d===4||d===2||d===1)&&i===0;
    const j=promise?0:d<18 && random()<0.27 ? 0 : Math.floor(random()**1.25*themes.length);
    const index=records.length;
    const topic = guid(j+1), id = guid(index+101);
    const started = new Date(Date.parse(date)+(i+random())/count*(d?86400000:now-Date.parse(date))).toISOString();
    const channel = Math.floor(random()*3);
    const prev=recent[j].filter(r=>r.vox_lastcontact<date&&r.vox_lastcontact>=day(-d-10).slice(0,10)&&Number(r.vox_contactcount)<4);
    const prior=!promise && prev.length && random()<(j===0&&d<18?.48:.16)?prev[Math.floor(random()*prev.length)]:undefined;
    const variant=prior?!!prior.variant:!promise&&random()<.36;
    const [,title,words,signal]=themes[j];
    const [reason,quote,type]=variant?variants[j]:[title,words,signal];
    const repeat=!!prior||(!promise&&j!==6&&random()<.06);
    const linked=deals.includes(j)&&(promise||random()<.32);
    const deal=linked? (random()<.5?deals.indexOf(j):deals.lastIndexOf(j)):-1;
    const account=deal>=0?deal:8+Math.floor(random()*40);
    const issue:Row=prior??{vox_issueid:guid(200000+index),vox_name:reason,vox_firstcontact:started,vox_contactcount:0,vox_channelpath:"",
      _vox_primarytopic_value:topic,_vox_contact_value:guid(300000+index),_vox_case_value:guid(400000+index),_vox_account_value:accounts[account].accountid,
      ...(deal>=0?{_vox_opportunity_value:guid(850000+deal)}:{}),variant,vox_dim01:cities[Math.floor(random()*5)],vox_dim03:linked||random()<.64?"Business":"Consumer"};
    if(!prior){
      recent[j].push(issue); issues.push(issue);
      contacts.push({contactid:issue._vox_contact_value,address1_city:issue.vox_dim01,statecode:0,
        fullname:["Jamie","Sophie","Amal","Leo","Sam","Lena","Joe","Mei","Owen","Nadia","Fiona"][index%11]+" "+
        ["Chen","Shah","Novak","Davies","Rose","James","Bell","Miller","Khan","Jones","Smith","Wu","Clarke"][index%13]});
    }
    const effort=j===6?1:repeat?5:1+Math.floor(random()*4);
    const sent=j===6?.81:j===3&&!variant?.51:random()*.92-(repeat||j===0||j===4?.94:.54);
    const risk=j===4||(sent<-.4&&random()<.24);
    const duration = Math.round(45+random()**2*1040);
    const quoteText=promise?"I was promised a refund for the second charge. Can you confirm when it will arrive?":(repeat?"I’ve already contacted you about this. ":"")+quote;
    issue.vox_lastcontact=started;
    issue.vox_summary=quoteText;
    issue.vox_contactcount=issue.vox_inboundcount=Number(issue.vox_contactcount)+1;
    issue.vox_channelpath+=(prior?" → ":"")+channels[channel];
    const row:Row={vox_conversationinsightid:id,vox_startedon:started,vox_analysedon:started,vox_direction:option,vox_name:reason,vox_reason:reason,vox_summary:quoteText,vox_keyphrases:reason,
      vox_channel:option+channel,vox_dim01:issue.vox_dim01,vox_dim03:issue.vox_dim03,_vox_primarytopic_value:topic,vox_sentiment:sent,vox_effort:effort,vox_isrepeat:repeat,
      vox_churnrisk:risk?.85:.1,vox_durationseconds:duration,vox_status:option+3,vox_lastactivityid:guid(500100+index),vox_activityid:guid(500100+index),vox_activitytypecode:["email","phonecall","chat"][channel],
      vox_outcome:option+(promise?2:repeat?3:sent<-.15?1:0),vox_sentimentlabel:option+(sent<-.6?0:sent<=-.15?1:sent<.15?2:sent<.65?3:4),
      _vox_contact_value:issue._vox_contact_value,_vox_account_value:issue._vox_account_value,_vox_case_value:issue._vox_case_value,_vox_issue_value:issue.vox_issueid,
      ...(issue._vox_opportunity_value?{_vox_opportunity_value:issue._vox_opportunity_value}:{}),
      vox_analysisjson:JSON.stringify({version:1,reported:repeat,quote:quoteText,problem:j===0?"Duplicate charges after upgrade":undefined,
        commitments:promise?[{state:"promised",action:"refund",quote:quoteText,who:"Billing",due:day(2-d).slice(0,10)}]:[]})};
    records.push(row);
    const metric={vox_date:date,_vox_topic_value:topic,vox_volume:1,vox_customers:1,vox_channel:option+channel,vox_customertype:issue.vox_dim03,vox_value:issue.vox_dim01,
      vox_sentimentcount:1,vox_sentimentsum:sent,vox_negativecount:+(sent<=-0.15),vox_positivecount:+(sent>=0.15),vox_repeatcount:+repeat,
      vox_effortcount:1,vox_effortsum:effort,vox_churnriskcount:+risk,vox_durationcount:1,vox_durationsecondssum:duration,
      vox_bucketstart:started,vox_phrase:reason,vox_count:1,vox_kind:"phrase"};
    metrics.push(metric);
    if(sent<=-.15)friction.push({...metric,vox_kind:"friction"});
    for(const kind of new Set([type,...(repeat?[10]:[]),...(sent<=-.15?[0,12]:[])])){
      signals.push({...row,vox_signalid:guid(signals.length+100000),vox_type:option+kind,vox_subject:themes[j][0],vox_quote:quoteText,vox_occurredon:started,_vox_conversationinsight_value:id,_vox_topic_value:topic});
    }
  }
}
records.reverse();
signals.reverse();
const tables:Record<string,Row[]> = {vox_topics:topics,vox_conversationinsights:records,vox_metricdailies:metrics,vox_metricdimensions:metrics,
  vox_metricintervals:metrics,vox_phrasedailies:[...metrics,...friction],vox_signals:signals,contacts,accounts,vox_issues:issues};
const users = [
  {systemuserid:guid(500001),fullname:"Alex Taylor", internalemailaddress:"alex@example.test"},
  {systemuserid:guid(500002),fullname:"Morgan Patel", internalemailaddress:"morgan@example.test"},
];
const ownerLabel = "_ownerid_value@OData.Community.Display.V1.FormattedValue";
tables.vox_alertrules=[];
tables.transactioncurrencies=[{transactioncurrencyid:guid(850011),isocurrencycode:"GBP"}];
tables.tasks = [
  {activityid:guid(600001),subject:"Check duplicate charges after upgrades",description:"Review the billing timeline and test a clearer invoice breakdown.",category:"Vox follow-up",subcategory:"v1|repeat|"+guid(1)+"|20",statecode:0,scheduledend:day(3),[ownerLabel]:"Alex Taylor"},
  {activityid:guid(600002),subject:"Review renewal objections with Sales",description:"Compare renewal feedback before finalising the next pricing communication.",category:"Vox follow-up",statecode:0,scheduledend:day(-1),[ownerLabel]:"Morgan Patel"},
  {activityid:guid(600003),subject:"Simplify account recovery",description:"Send a fresh reset link when the original expires.",category:"Vox follow-up",subcategory:"v1|repeat|"+guid(2)+"|20",statecode:1,actualend:day(-35),[ownerLabel]:"Alex Taylor"},
];
tables.opportunities=deals.map((_,i)=>({opportunityid:guid(850000+i),_transactioncurrencyid_value:guid(850011),
  name:accounts[i].name+[" renewal"," expansion"," rollout"," annual contract"," renewal"," upgrade"," new licences"," integration"][i],
  _parentaccountid_value:accounts[i].accountid,stepname:i%2?"Proposal":"Negotiation",
  estimatedvalue:[48500,42000,27500,65000,38000,53600,46000,38500][i],estimatedclosedate:day(3+i),statecode:0,[ownerLabel]:users[i%2].fullname}));
tables.systemusers=users.map(u=>({...u,isdisabled:false}));
tables.vox_configurations=[{vox_configurationid:guid(950001),statecode:0,vox_industry:"Software & SaaS",vox_companydescription:"A subscription service for growing teams.",vox_onboardingstate:"complete"}];
tables.vox_aimodels=[{vox_aimodelid:guid(950002),vox_purpose:option,vox_provider:option,vox_authmode:"managedidentity",vox_endpoint:"https://vox-example.openai.azure.com",vox_deployment:"sample-model"}];
const sources=["email","phonecall","chat","task"].map((table,i)=>({table,label:["Email","Phone Call","Chat","Task"][i],typeCode:[4202,4210,9999,4212][i],channel:option+i,custom:false,records:records.filter(r=>r.vox_activitytypecode===table).length,recommended:i<3,enabled:i<3,handler:"activity"}));
tables.vox_channelsources=sources.map((s,i)=>({vox_channelsourceid:guid(950010+i),vox_tablelogicalname:s.table,vox_name:s.label,vox_isenabled:s.enabled}));

// Parse only the comparisons and string functions used by Vox. Keep quoted
// search terms intact, even when they contain "and", "or" or parentheses.
type Test = (row:Row)=>boolean;
function predicate(filter:string):Test {
  if(!filter)return ()=>true;
  let quoted=false,depth=0,and=-1;
  for(let i=0;i<filter.length;i++){
    const c=filter[i];
    if(c==="'")quoted=!quoted;
    if(quoted)continue;
    if(c==="(")depth++;
    if(c===")")depth--;
    if(depth)continue;
    if(filter.startsWith(" or ",i)){
      const a=predicate(filter.slice(0,i)),b=predicate(filter.slice(i+4));
      return row=>a(row)||b(row);
    }
    if(and<0&&filter.startsWith(" and ",i))and=i;
  }
  if(and>=0){
    const a=predicate(filter.slice(0,and)),b=predicate(filter.slice(and+5));
    return row=>a(row)&&b(row);
  }
  if(filter.startsWith("("))return predicate(filter.slice(1,-1));
  if(filter.startsWith("Microsoft.Dynamics.CRM.EqualUserId"))return ()=>true;
  const term=filter.replace("vox_conversationinsight/","");
  const fn=term.match(/^(contains|startswith)\((\w+),'(.*)'\)$/);
  if(fn){
    const needle=fn[3].replaceAll("''","'").toLowerCase();
    return row=>{
      const field=String(row[fn[2]]??"").toLowerCase();
      return fn[1]==="contains"?field.includes(needle):field.startsWith(needle);
    };
  }
  const parts=term.match(/^(\w+) (eq|lt|gt|ge|le|ne) (.+)$/);
  if(!parts)throw Error("Unsupported sample filter: "+term);
  const [,key,op,raw]=parts;
  const value=raw.replace(/^'|'$/g,"").replaceAll("''","'");
  return row=>{
    const v=row[key],x=typeof v==="number"?Number(value):value;
    if(raw==="null")return op==="eq"?v==null:v!=null;
    if(op==="eq")return String(v)===value;
    if(op==="ne")return String(v)!==value;
    return op==="lt"?v<x:op==="gt"?v>x:op==="ge"?v>=x:v<=x;
  };
}
const key=(table:string)=>table==="tasks"?"activityid":table.slice(0,-1)+"id";
const find=(table:string,id:string)=>tables[table]?.find(r=>r[key(table)]===id);
let seq=960000;
type Options={filter?:string;orderBy?:string[];top?:number;apply?:string;skipToken?:string;maxPageSize?:number};
export const getContext = async () => undefined;
export const getClient = () => ({
  async retrieveMultipleRecordsAsync(table:string,{filter="",orderBy=[],top,apply,skipToken,maxPageSize}:Options={}) {
    if(table==="contacts"&&apply)return {success:true,data:cities.map(address1_city=>({address1_city,n:contacts.filter(r=>r.address1_city===address1_city).length}))};
    const rows=(tables[table]??[]).filter(predicate(filter));
    for(const order of [...orderBy].reverse()){
      const [name,dir]=order.split(" ");
      rows.sort((a,b)=>a[name]===b[name]?0:(a[name]>b[name]?1:-1)*(dir==="desc"?-1:1));
    }
    const offset=Number(skipToken??0),end=offset+(top??maxPageSize??rows.length);
    return {success:true,data:rows.slice(offset,end),count:rows.length,skipToken:!top&&end<rows.length?String(end):undefined};
  },
  async createRecordAsync(table:string,record:Row){
    const item:Row={...record,[key(table)]:guid(seq++),statecode:0,modifiedon:new Date().toISOString()};
    if(table==="tasks")item[ownerLabel]=(users.find(u=>String(record["ownerid@odata.bind"]).includes(u.systemuserid))??users[0]).fullname;
    if(table==="vox_topics"&&item["vox_parenttopic@odata.bind"])item._vox_parenttopic_value=String(item["vox_parenttopic@odata.bind"]).slice(-37,-1);
    (tables[table]??=[]).push(item);
    return {success:true,data:item};
  },
  async updateRecordAsync(table:string,id:string,record:Row){
    const item=find(table,id);
    if(!item)throw Error("Sample record unavailable. Reset the demo to start again.");
    Object.assign(item,record,{modifiedon:new Date().toISOString()});
    return {success:true,data:item};
  },
  async retrieveRecordAsync(table:string,id:string){
    return {success:true,data:find(table,id)};
  },
  async executeAsync({dataverseRequest}:{dataverseRequest:{parameters:{operationName:string,body:Record<string,string>}}}){
    const {operationName,body}=dataverseRequest.parameters;
    const ok=(result:unknown)=>({success:true,data:{ResultJson:JSON.stringify(result)}});
    switch(operationName){
      case "vox_Ask":
      case "vox_Explain": return ok(respond(records,topics,body,operationName==="vox_Explain"));
      case "vox_Discover": return ok({sources:sources.map(s=>({...s,enabled:tables.vox_channelsources.some(r=>r.vox_tablelogicalname===s.table&&r.vox_isenabled)})),apps:["Vox"],transcriptTables:[],aiBuilderPrompt:{id:guid(960000),name:"Sample analysis"}});
      case "vox_TestModel": return ok({ok:true,latencyMs:0,message:"Demo connection successful. No request was sent."});
      case "vox_SuggestTopics": return ok({topics:topics.map(t=>({name:t.vox_name,description:t.vox_description,id:t.vox_topicid})),sampleSize:100});
      case "vox_SyncCaptureSteps":
      case "vox_RefreshRollups": return ok({});
      case "vox_BackfillPage": {
        const n=records.filter(r=>r.vox_activitytypecode===body.EntityName&&r.vox_startedon>=body.Since).length;
        return ok({processed:n,captured:0,more:false,page:1});
      }
      default: throw Error("This action is unavailable in the demo.");
    }
  }
});

export function sampleRecord(entity:string,id:string){
  if(entity==="task"){
    const t=find("tasks",id);
    if(t)return [t.subject,t[ownerLabel],t.statecode?"Completed":"Open",String(t.description).split("Review in Vox:")[0]];
  }
  if(entity==="opportunity"){
    const t=find("opportunities",id);
    if(t)return [t.name,t.stepname,"£"+Number(t.estimatedvalue).toLocaleString("en-GB"),t[ownerLabel],"Closes "+String(t.estimatedclosedate).slice(0,10)];
  }
  const rows=records.filter(r=>r[entity==="incident"?"_vox_case_value":entity==="account"?"_vox_account_value":entity==="contact"?"_vox_contact_value":"vox_activityid"]===id);
  const label=entity==="account"?find("accounts",id)?.name:entity==="contact"?find("contacts",id)?.fullname:rows[0]?.vox_reason;
  return [label??"Sample record",...rows.slice(0,5).map(r=>String(r.vox_startedon).slice(0,10)+" · "+r.vox_summary)];
}
