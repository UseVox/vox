import type { Period } from "./types";
import type { Outcome } from "./priorities";

export const signals = [
  {name:"Buying intent", type:586200008, team:"Sales"},
  {name:"Objections", type:586200005, team:"Sales"},
  {name:"Pricing concerns", type:586200007, team:"Sales"},
  {name:"Competitor mentions", type:586200006, team:"Sales"},
  {name:"Bug reports", type:586200003, team:"Product"},
  {name:"Feature requests", type:586200002, team:"Product"},
  {name:"Praise", type:586200004, team:"Product"},
] as const;
export const outcomeLabels:Record<Outcome,string> = {repeat:"Repeat contact rate",neg:"Negative share",churn:"Churn-risk share"};

export interface CountRow { type:number; id:string }
export function signalCounts(rows:CountRow[]) {
  const unique = new Map<number,Set<string>>();
  for (const row of rows) {
    if (!row.id) continue;
    if (!unique.has(row.type)) unique.set(row.type,new Set());
    unique.get(row.type)!.add(row.id);
  }
  return signals.map(s=>({...s,count:unique.get(s.type)?.size ?? 0}));
}
const day = (d:Date)=>d.toLocaleDateString("en-GB",{timeZone:"UTC",year:"numeric",month:"short",day:"numeric"});
export const dates = (period:Period)=>day(period.from)+" – "+day(new Date(+period.to-1));
