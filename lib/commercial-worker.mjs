import {timingSafeEqual} from "node:crypto";
import {PROJECT_URL} from "./commercial-auth.mjs";
import {adminDb,uuid} from "./paddle-sandbox.mjs";
const tokenOk=s=>typeof s==="string"&&/^[A-Za-z0-9_-]{43,128}$/.test(s);
export function workerConfig(env=process.env){
 const token=env.VMV_WORKER_TOKEN||"",db=env.VMV_COMMERCIAL_WORKER_DB_KEY||"";
 return {enabled:env.VMV_COMMERCIAL_WORKER_ENABLED==="true"&&tokenOk(token)&&db.startsWith("sb_secret_"),cinemaEnabled:env.VMV_COMMERCIAL_CINEMA_ENABLED==="true",token,db};
}
export function authorized(c,header,host){
 if(!c.enabled||host!=="viral.valdyweb.com"||typeof header!=="string"||!header.startsWith("Bearer "))return false;
 const token=header.slice(7);if(!tokenOk(token))return false;
 const a=Buffer.from(token),b=Buffer.from(c.token);return a.length===b.length&&timingSafeEqual(a,b);
}
export function validAction(a){
 if(!a||typeof a!=="object"||Array.isArray(a))return false;
 if(a.action==="claim"||a.action==="expire")return Object.keys(a).length===1;
 if(a.action==="authorize_cinema_stage"){
  const stages=["dialogue","reference-0","reference-1","video","audit"];
  if(!uuid(a.job_id)||!uuid(a.user_id)||!uuid(a.lease_id)||!stages.includes(a.stage))return false;
  const keys=["action","job_id","user_id","lease_id","stage",...(a.stage==="video"?["seconds"]:[])];
  return Object.keys(a).length===keys.length&&Object.keys(a).every(k=>keys.includes(k))&&(a.stage!=="video"||(Number.isInteger(a.seconds)&&a.seconds>=8&&a.seconds<=12));
 }
 return a.action==="settle"&&Object.keys(a).length===4&&uuid(a.job_id)&&uuid(a.lease_id)&&typeof a.success==="boolean";
}
export function mediaPath(j){
 if(!j||![j.user_id,j.job_id,j.lease_id,j.request_id].every(uuid)||j.style!=="stickman-15")throw Error("invalid_claim");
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
export async function workerAction(a,c,{rpc=(name,body)=>adminDb(c,"rpc/"+name,{method:"POST",body}),sign=path=>signedUpload(c,path)}={}){
 if(!validAction(a))throw Error("invalid_action");
 if(a.action==="authorize_cinema_stage"){
  if(!c.enabled||!c.cinemaEnabled)return {allowed:false};
  const r=await rpc("vmv_authorize_cinema_stage",{p_job:a.job_id,p_user:a.user_id,p_lease:a.lease_id,p_stage:a.stage,p_seconds:a.stage==="video"?a.seconds:null});
  return {allowed:r?.allowed===true};
 }
 if(a.action==="expire")return {expired:await rpc("vmv_expire_customer_video",{})};
 if(a.action==="settle")return {state:await rpc("vmv_settle_customer_video",{p_job:a.job_id,p_lease:a.lease_id,p_success:a.success})};
 const job=await rpc("vmv_claim_customer_video",{});
 if(job===null)return {job:null};
 const path=mediaPath(job),upload_url=await sign(path);
 return {job:{...job,upload_url}};
}
