import {guid,type Goal} from "./priorities";
import type {InsightRow} from "./types";
export function measurement(path:string|undefined,goal:Goal|undefined){
  if(!path?.startsWith("/priorities?")||!goal)return;
  const p=new URLSearchParams(path.split("?")[1]);
  if(p.get("focus")!==goal.topic||p.get("outcome")!==goal.key||p.get("measure")!=="2")return;
  const list=(k:string)=>(p.get(k)??"").split(",").filter(Boolean).map(x=>{try{return decodeURIComponent(x)}catch{return x}});
  const topics=list("cohort").filter(id=>guid.test(id));
  if(!topics.length)return;
  const channels=list("channel"),cities=list("city"),types=list("ctype"),sentiment=p.get("sentiment"),repeat=p.get("repeat")==="1";
  const labels=[...channels,...cities,...types,sentiment,repeat?"Repeat only":""].filter(Boolean);
  const base=Number(p.get("base")),events=Number(p.get("events"));
  return {
    label:labels.join(" · ")||"All channels and segments",
    baseline:base>0&&events>=0&&events<=base?events+" / "+base:undefined,
    sameTopic:(r:InsightRow)=>!!r.topicId&&topics.includes(r.topicId),
    selected:(r:InsightRow)=>(!channels.length||channels.includes(r.channel))&&(!cities.length||cities.includes(r.city??""))&&
      (!types.length||types.includes(r.customerType??""))&&(!repeat||r.isRepeat)&&
      (!sentiment||(r.sentiment!==undefined&&(sentiment==="negative"?r.sentiment<=-0.15:sentiment==="positive"?r.sentiment>=0.15:Math.abs(r.sentiment)<.15))),
  };
}
