import { getClient, type IOperationResult } from "@microsoft/power-apps/data";
import { dataSourcesInfo } from "../../.power/schemas/appschemas/dataSourcesInfo";
import { encodeGoal, guid, type Goal } from "./priorities";

const client = getClient(dataSourcesInfo);
export const category = "Vox follow-up";
export interface Person { systemuserid:string; fullname:string; internalemailaddress?:string }
export interface Task {
  activityid:string; subject:string; scheduledend?:string; actualend?:string; actualstart?:string;
  statecode:number; subcategory?:string; description?:string;
  "_ownerid_value@OData.Community.Display.V1.FormattedValue"?:string;
  _ownerid_value?:string;
}
function result<T>(res: IOperationResult<T>): T {
  if (!res.success) throw new Error((res.error as {message?:string})?.message ?? "Dynamics could not complete the request. Check Task permissions.");
  return res.data;
}
export async function searchPeople(term:string) {
  const q = term.trim().replaceAll("'","''");
  if (q.length < 2) return [];
  return result(await client.retrieveMultipleRecordsAsync<Person>("systemusers",{
    select:["systemuserid","fullname","internalemailaddress"],
    filter:`isdisabled eq false and applicationid eq null and (startswith(fullname,'${q}') or startswith(internalemailaddress,'${q}'))`,
    orderBy:["fullname asc"], top:10,
  }));
}
export async function loadTasks() {
  return result(await client.retrieveMultipleRecordsAsync<Task>("tasks",{
    select:["activityid","subject","scheduledend","actualend","actualstart","statecode","subcategory","description","_ownerid_value"],
    filter:`category eq '${category}' and (statecode eq 0 or statecode eq 1)`,
    orderBy:["statecode asc","modifiedon desc"], top:200,
  }));
}
export interface Draft {subject:string; due:string; owner?:Person; notes:string; goal?:Goal}
export async function createTask(draft:Draft) {
  if (!draft.subject.trim() || !draft.due || (draft.owner && !guid.test(draft.owner.systemuserid))) throw new Error("Check the subject, due date and owner.");
  const record = {
    category, subject:draft.subject.trim(), description:draft.notes.trim(),
    scheduledend:new Date(draft.due+"T17:00:00").toISOString(),
    ...(draft.goal ? {subcategory:encodeGoal(draft.goal)} : {}),
    ...(draft.owner ? {"ownerid@odata.bind":"/systemusers("+draft.owner.systemuserid+")"} : {}),
  };
  return result(await client.createRecordAsync<typeof record,Task>("tasks",record));
}

export async function completeTask(id:string,launch?:string) {
  if (!guid.test(id)) throw new Error("Invalid task");
  const when=launch?new Date(launch+"T00:00:00Z"):undefined;
  if(when&&(!Number.isFinite(+when)||+when>Date.now()))throw Error("Choose a launch date up to today.");
  const changes = {statecode:1,statuscode:5,actualend:new Date().toISOString(),...(when?{actualstart:when.toISOString()}:{})};
  return result(await client.updateRecordAsync<typeof changes,Task>("tasks",id,changes));
}

export async function ownerNames(ids:string[]) {
  const names = new Map<string,string>();
  for(let i=0;i<ids.length;i+=40) {
    const filter = ids.slice(i,i+40).filter(id=>guid.test(id)).map(id=>"systemuserid eq "+id).join(" or ");
    if(!filter) continue;
    const users = result(await client.retrieveMultipleRecordsAsync<Person>("systemusers",{
      select:["systemuserid","fullname"], filter,
    }));
    for (const user of users) names.set(user.systemuserid,user.fullname);
  }
  return names;
}
