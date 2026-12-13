import {timingSafeEqual} from "node:crypto";
import {PROJECT_URL} from "./commercial-auth.mjs";
import {adminDb,uuid} from "./paddle-sandbox.mjs";
import {cinemaOwnerWidget} from "./cinema-owner-widget.mjs";
const tokenOk=s=>typeof s==="string"&&/^[A-Za-z0-9_-]{43,128}$/.test(s);
const referenceName=/^(?:dialogue(?:-[0-6])?\.mp3|character-[01]\.jpg)$/;
const allStages=/^(?:reference-[01]|(?:dialogue|video|audit)(?:-[0-6])?)$/;
const storyStages=/^(?:reference-[01]|(?:dialogue|video|audit)-[0-6])$/;
const priceAmount=(n,max)=>n===null||(Number.isSafeInteger(n)&&n>=0&&n<=max);
function validReceipt(r){
 return r&&["outcome","request_id","actual_microusd","estimated_microusd","units","unit"].every(key=>Object.hasOwn(r,key))&&Object.keys(r).length===6&&
  ["succeeded","failed","unknown"].includes(r.outcome)&&(r.request_id===null||(typeof r.request_id==="string"&&/^[A-Za-z0-9:_-]{1,160}$/.test(r.request_id)))&&
  priceAmount(r.actual_microusd,10000000000)&&priceAmount(r.estimated_microusd,10000000000)&&priceAmount(r.units,1000000)&&[null,"credits","audio_ms","seconds","images"].includes(r.unit);
}
export function workerConfig(env=process.env){
 const token=env.VMV_WORKER_TOKEN||"",db=env.VMV_COMMERCIAL_WORKER_DB_KEY||"";
 const ownerWidgetJob=env.VMV_CINEMA_OWNER_WIDGET_JOB_ID;
 return {enabled:env.VMV_COMMERCIAL_WORKER_ENABLED==="true"&&tokenOk(token)&&db.startsWith("sb_secret_"),cinemaEnabled:env.VMV_COMMERCIAL_CINEMA_ENABLED==="true",token,db,...(uuid(ownerWidgetJob)?{ownerWidgetJob}:{})};
}
export function authorized(c,header,host){
 if(!c.enabled||host!=="viral.valdyweb.com"||typeof header!=="string"||!header.startsWith("Bearer "))return false;
 const token=header.slice(7);if(!tokenOk(token))return false;
 const a=Buffer.from(token),b=Buffer.from(c.token);return a.length===b.length&&timingSafeEqual(a,b);
}
export function validAction(a){
 if(!a||typeof a!=="object"||Array.isArray(a))return false;
 if(a.action==="claim"||a.action==="claim_cinema"||a.action==="expire")return Object.keys(a).length===1;
 if(a.action==="cinema_owner_widget"||a.action==="cinema_owner_download")return Object.keys(a).length===2&&uuid(a.job_id);
 if(a.action==="cinema_ref_upload"||a.action==="cinema_ref_read")return Object.keys(a).length===5&&uuid(a.job_id)&&uuid(a.user_id)&&uuid(a.lease_id)&&typeof a.name==="string"&&referenceName.test(a.name);
 if(a.action==="cinema_record_usage")return Object.keys(a).length===6&&uuid(a.job_id)&&uuid(a.user_id)&&uuid(a.lease_id)&&typeof a.stage==="string"&&allStages.test(a.stage)&&validReceipt(a.receipt);
 if(a.action==="authorize_cinema_stage"){
  const storyboard=a.storyboard===true;
  if(!uuid(a.job_id)||!uuid(a.user_id)||!uuid(a.lease_id)||typeof a.stage!=="string"||!(storyboard?storyStages.test(a.stage):["dialogue","reference-0","reference-1","video","audit"].includes(a.stage)))return false;
  const video=a.stage.startsWith("video");
  const keys=["action","job_id","user_id","lease_id","stage",...(video?["seconds"]:[]),...(storyboard?["storyboard"]:[])];
  return Object.keys(a).length===keys.length&&Object.keys(a).every(k=>keys.includes(k))&&(!video||(Number.isInteger(a.seconds)&&a.seconds>=8&&a.seconds<=12));
 }
 return a.action==="settle"&&Object.keys(a).length===4&&uuid(a.job_id)&&uuid(a.lease_id)&&typeof a.success==="boolean";
}
export function mediaPath(j,style="stickman-15"){
 if(!j||![j.user_id,j.job_id,j.lease_id,j.request_id].every(uuid)||j.style!==style||(style==="cinema-dialogue"&&j.attempt!==1))throw Error("invalid_claim");
 const path=j.user_id+"/"+j.job_id+"/"+j.lease_id+".mp4";
 if(j.media_path!==path)throw Error("invalid_path");return path;
}
export async function signedUpload(c,path,fetcher=fetch){
 const expected="/object/upload/sign/vmv-customer-videos/"+path;
 const r=await fetcher(PROJECT_URL+"/storage/v1"+expected,{method:"POST",headers:{apikey:c.db,"Content-Type":"application/json","x-upsert":"false"},body:"{}",redirect:"error",cache:"no-store",signal:AbortSignal.timeout(8000)});
 if(!r.ok)throw Error("storage_unavailable");
 const d=await r.json();
 if(typeof d.url!=="string"||!d.url.startsWith(expected+"?"))throw Error("invalid_storage_response");
 const u=new URL(PROJECT_URL+"/storage/v1"+d.url);
 if(u.origin!==PROJECT_URL||u.pathname!=="/storage/v1"+expected||u.hash||u.username||u.password||u.searchParams.getAll("token").length!==1||!u.searchParams.get("token")||[...u.searchParams.keys()].some(k=>k!=="token"))throw Error("invalid_upload_url");
 return u.href;
}
export async function signCinemaReference(c,path,read,fetcher=fetch){
 const parts=typeof path==="string"?path.split("/"):[];
 if(parts.length!==4||!parts.slice(0,3).every(uuid)||!referenceName.test(parts[3]))throw Error("invalid_reference_path");
 const expected="/object/"+(read?"sign/":"upload/sign/")+"vmv-customer-cinema-refs/"+path;
 const r=await fetcher(PROJECT_URL+"/storage/v1"+expected,{method:"POST",headers:{apikey:c.db,"Content-Type":"application/json",...(!read?{"x-upsert":"false"}:{})},body:JSON.stringify(read?{expiresIn:1800}:{}),redirect:"error",cache:"no-store",signal:AbortSignal.timeout(8000)});
 if(!r.ok)throw Error("storage_unavailable");
 const d=await r.json(),relative=read?d.signedURL:d.url;
 if(typeof relative!=="string"||!relative.startsWith(expected+"?"))throw Error("invalid_storage_response");
 const u=new URL(PROJECT_URL+"/storage/v1"+relative);
 if(u.origin!==PROJECT_URL||u.pathname!=="/storage/v1"+expected||u.hash||u.username||u.password||u.searchParams.getAll("token").length!==1||!u.searchParams.get("token")||[...u.searchParams.keys()].some(k=>k!=="token"))throw Error("invalid_reference_url");
 return u.href;
}
export async function workerAction(a,c,{rpc=(name,body)=>adminDb(c,"rpc/"+name,{method:"POST",body}),sign=path=>signedUpload(c,path),signRef=(path,read)=>signCinemaReference(c,path,read)}={}){
 if(!validAction(a))throw Error("invalid_action");
 if(a.action==="cinema_owner_widget"||a.action==="cinema_owner_download")return c.enabled?cinemaOwnerWidget(a,c,rpc):null;
 if(a.action==="cinema_ref_upload"||a.action==="cinema_ref_read"){
  if(!c.enabled||!c.cinemaEnabled)return {url:null};
  const read=a.action==="cinema_ref_read";
  const referenceRpc=a.name.startsWith("dialogue-")?"vmv_cinema_story_audio_path":"vmv_cinema_reference_path";
  const path=await rpc(referenceRpc,{p_job:a.job_id,p_user:a.user_id,p_lease:a.lease_id,p_name:a.name,p_read:read});
  if(path===null)return {url:null};
  if(path!==[a.user_id,a.job_id,a.lease_id,a.name].join("/"))throw Error("invalid_reference_path");
  return {url:await signRef(path,read)};
 }
 if(a.action==="authorize_cinema_stage"){
  if(!c.enabled||!c.cinemaEnabled)return {allowed:false};
  const r=await rpc(a.storyboard?"vmv_authorize_cinema_story_stage":"vmv_authorize_cinema_stage",{p_job:a.job_id,p_user:a.user_id,p_lease:a.lease_id,p_stage:a.stage,p_seconds:a.stage.startsWith("video")?a.seconds:null});
  return {allowed:a.storyboard?r===true:r?.allowed===true};
 }
 if(a.action==="cinema_record_usage")return {recorded:await rpc("vmv_record_cinema_usage",{p_job:a.job_id,p_user:a.user_id,p_lease:a.lease_id,p_stage:a.stage,p_receipt:a.receipt})===true};
 if(a.action==="expire")return {expired:await rpc("vmv_expire_customer_video",{})};
 if(a.action==="settle")return {state:await rpc("vmv_settle_customer_video",{p_job:a.job_id,p_lease:a.lease_id,p_success:a.success})};
 const cinema=a.action==="claim_cinema";
 if(cinema&&(!c.enabled||!c.cinemaEnabled))return {job:null};
 const job=await rpc(cinema?"vmv_claim_cinema":"vmv_claim_customer_video",{});
 if(job===null)return {job:null};
 const path=mediaPath(job,cinema?"cinema-dialogue":"stickman-15"),upload_url=await sign(path);
 return {job:{...job,upload_url}};
}
