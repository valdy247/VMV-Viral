import {timingSafeEqual} from "node:crypto";
export const ACTIVE_PHASES = new Set(["audio","image-start","image-wait","video-start","video-wait","drive","auto-plan","auto-image","auto-video-start","auto-video-wait","auto-assemble","edit-analyze","edit-validate","edit-repair","edit-failure-report","edit-render","edit-review","edit-outro","edit-report","edit-drive","trial-start","trial-wait","trial-drive"]);
export const validId=id=>typeof id==="string"&&/^[a-z0-9][a-z0-9-]{0,63}$/.test(id);
export function authorized(header,secret){
 if(typeof secret!=="string"||secret.length<32||typeof header!=="string")return false;
 const expected=Buffer.from("Bearer "+secret),actual=Buffer.from(header);
 return actual.length===expected.length&&timingSafeEqual(actual,expected);
}
const checkpoint=d=>JSON.stringify([d.phase,d.imageIndex,d.driveIndex,d.edit?.driveIndex,d.edit?.repairs,d.trial?.driveIndex,d.autonomy?.index,d.autonomy?.status,d.files?.length,d.providerId,d.autonomy?.job?.providerId,d.scenePilot?.index,d.scenePilot?.step,d.scenePilot?.status,d.scenePilot?.job?.providerId]);
export async function runScheduled(id,{get,advance,now=Date.now,limitMs=75000,maxSteps=12}){
 const deadline=now()+limitMs;
 for(let i=0;i<maxSteps&&now()<deadline;i++){
  const r=await get("project",id);
  if(!r||!ACTIVE_PHASES.has(r.data.phase)||Number(r.data.busyUntil)>now())return;
  const old=r.data,next=await advance(id);
  // Don't re-poll an unchanged model job or an in-progress audio request in this invocation.
  if(!next||!ACTIVE_PHASES.has(next.data.phase)||Number(next.data.busyUntil)>now()||checkpoint(old)===checkpoint(next.data))return;
 }
}
