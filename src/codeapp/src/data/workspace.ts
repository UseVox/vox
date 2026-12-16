import {getClient,type IOperationResult} from "@microsoft/power-apps/data";
import {dataSourcesInfo} from "../../.power/schemas/appschemas/dataSourcesInfo";
import {useMutation,useQuery,useQueryClient} from "@tanstack/react-query";
import {useHostContext} from "../navigation/host";
import {guid} from "./priorities";
import {distinct,type Rule,type Opportunity,type Signal} from "./decisions";
import type {InsightRow} from "./types";
const client=getClient(dataSourcesInfo);
function unwrap<T>(r:IOperationResult<T>){
  if(!r.success)throw Error((r.error as {message?:string})?.message??"Check Dataverse permissions.");
  return r.data;
}
async function all<T>(set:string,select:string[],filter:string) {
  const rows:T[]=[];
  let skipToken:string|undefined;
  do {
    const res:IOperationResult<T[]>=await client.retrieveMultipleRecordsAsync<T>(set,{select,filter,skipToken,maxPageSize:5000});
    rows.push(...unwrap(res)); skipToken=res.skipToken;
  }while(skipToken);
  return rows;
}
type RecordRow=Record<string,string>;
const formatted="@OData.Community.Display.V1.FormattedValue";
async function byId(table:string,key:string,ids:string[],fields:string[]){
  const rows:RecordRow[]=[];
  const valid=distinct(ids).filter(id=>guid.test(id));
  for(let i=0;i<valid.length;i+=40){
    rows.push(...await all<RecordRow>(table,[key,...fields],valid.slice(i,i+40).map(id=>key+" eq "+id).join(" or ")));
  }
  return rows;
}
export async function loadDeals(rows:InsightRow[]):Promise<Opportunity[]>{
  const deals=await byId("opportunities","opportunityid",rows.flatMap(e=>e.opportunityId?[e.opportunityId]:[]),
    ["name","estimatedvalue","_transactioncurrencyid_value","_ownerid_value","_parentaccountid_value","estimatedclosedate","stepname","statecode"]);
  const currencies=await byId("transactioncurrencies","transactioncurrencyid",deals.map(d=>d._transactioncurrencyid_value),["isocurrencycode"]);
  const users=await byId("systemusers","systemuserid",deals.filter(d=>!d["_ownerid_value"+formatted]).map(d=>d._ownerid_value),["fullname"]).catch(()=>[]);
  return deals.map(d=>({id:d.opportunityid,name:d.name,owner:d["_ownerid_value"+formatted]??users.find(u=>u.systemuserid===d._ownerid_value)?.fullname,
    state:Number(d.statecode),account:d._parentaccountid_value,amount:d.estimatedvalue==null?undefined:Number(d.estimatedvalue),
    currency:currencies.find(c=>c.transactioncurrencyid===d._transactioncurrencyid_value)?.isocurrencycode,close:d.estimatedclosedate?.slice(0,10),stage:d.stepname}));
}
export async function decisionSignals(from:Date):Promise<Signal[]> {
  const raw=await all<RecordRow>("vox_signals",["_vox_conversationinsight_value","vox_type","vox_name","vox_quote"],
    "vox_occurredon ge "+from.toISOString()+" and vox_type le 586200011");
  return raw.map(r=>({type:Number(r.vox_type)-586200000,name:r.vox_name??"",quote:r.vox_quote,id:r._vox_conversationinsight_value}));
}
export function usePersonal(){
  const ctx=useHostContext(), cache=useQueryClient();
  const user=ctx?.user.systemUserId;
  const queryKey=["personal",user];
  const rules=useQuery({queryKey,retry:false,enabled:!!ctx||import.meta.env.MODE==="demo",queryFn:async()=>{
    const owner=user&&guid.test(user)?"_ownerid_value eq "+user:"Microsoft.Dynamics.CRM.EqualUserId(PropertyName='ownerid')";
    const data=await all<RecordRow>("vox_alertrules",["vox_alertruleid","vox_slicejson","vox_name","vox_minvolume","vox_metric"],
      "vox_isenabled eq true and startswith(vox_metric,'decision.') and "+owner);
    return data.flatMap(r=>{
      try{
        const v=JSON.parse(r.vox_slicejson);
        if(typeof v?.key!=="string"||typeof v.value!=="string"||!Number.isFinite(v.since))return [];
        return [{...v,kind:r.vox_metric.slice(9),name:r.vox_name,id:r.vox_alertruleid,limit:Number(r.vox_minvolume)||1} as Rule];
      }catch{return []}
    });
  }});
  const save=useMutation({mutationFn:async({rule,off}:{rule:Rule;off?:boolean})=>{
    const existing=rules.data?.find(x=>x.key===rule.key&&x.kind===rule.kind);
    const id=rule.id??existing?.id;
    const row={vox_name:rule.name.slice(0,195),vox_metric:"decision."+rule.kind,vox_isenabled:!off,vox_minvolume:rule.limit,
      vox_cooldownminutes:1440,vox_slicejson:JSON.stringify({key:rule.key,value:rule.value,since:rule.since,delivery:rule.delivery??"app"})};
    if(id)unwrap(await client.updateRecordAsync("vox_alertrules",id,row));
    else if(!off)unwrap(await client.createRecordAsync("vox_alertrules",row));
  },onSuccess:()=>cache.invalidateQueries({queryKey})});
  return {rules:rules.data??[],ready:!!rules.data&&!save.isPending,error:rules.error??save.error,save:save.mutateAsync};
}
