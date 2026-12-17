import {createHash,createHmac,timingSafeEqual} from "node:crypto";
import {checkAccessToken,validLibrarySession} from "./library-session.mjs";
export const MODEL="bytedance/seedance-v1.0-pro-fast";
export const PRICE=0.103;
export const DURATION=5;
export const RESOLUTION="720x1280";
export const ASPECT="9:16";
export const BASE="https://zlcvigvvluvxdwmofmnw.supabase.co/rest/v1";
export const ORIGIN="https://vmv-viral.vercel.app";
export const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const activeStates=new Set(["submitting","pending","uncertain"]);
export function equal(a,b){if(typeof a!=="string"||typeof b!=="string")return false;const x=Buffer.from(a),y=Buffer.from(b);return x.length===y.length&&timingSafeEqual(x,y)}
export function authorized(req){return checkAccessToken(req)||validLibrarySession(req)||Boolean(process.env.VMV_SEEDANCE_KEY&&equal(req.headers.get("x-vmv-seedance-agent"),process.env.VMV_SEEDANCE_KEY));}
export function allowedOrigin(req){const origin=req.headers.get("origin");return req.headers.get("sec-fetch-site")!=="cross-site"&&(!origin||origin===new URL(req.url).origin||origin===ORIGIN)}
export function configured(){return Boolean(process.env.VMV_SEEDANCE_KEY&&process.env.VMV_SEEDANCE_SUPABASE_ANON&&(process.env.AI_GATEWAY_API_KEY||process.env.VERCEL_OIDC_TOKEN));}
export async function db(path,options={}){
 const anon=process.env.VMV_SEEDANCE_SUPABASE_ANON;
 const r=await fetch(BASE+path,{cache:"no-store",signal:AbortSignal.timeout(20000),...options,headers:{apikey:anon,authorization:"Bearer "+anon,"x-vmv-seedance-key":process.env.VMV_SEEDANCE_KEY,"content-type":"application/json",...(options.headers||{})}});
 if(!r.ok)throw Error("database_"+r.status);return r.status===204?null:r.json();
}
// Per-job grant issued by an authorized database administrator; cannot list history or start another job.
export function seedanceRequestHash(args){return createHash("sha256").update(JSON.stringify([args.id,args.prompt,args.reference])).digest("hex")}
export function hasTicket(req){return /^[a-f0-9]{64}$/.test(req.headers.get("x-vmv-seedance-ticket")||"")}
export async function ticketAuthorized(req,id,args=null,lookup=db){
 if(!allowedOrigin(req)||!UUID.test(id||"")||!hasTicket(req))return false;
 const hash=createHash("sha256").update(req.headers.get("x-vmv-seedance-ticket")).digest("hex");
 const suffix=args?"&request_sha256=eq."+seedanceRequestHash(args):"";
 try{const rows=await lookup("/vmv_seedance_grants?select=job_id&job_id=eq."+id.toLowerCase()+"&token_sha256=eq."+hash+suffix+"&expires_at=gt."+encodeURIComponent(new Date().toISOString())+"&limit=1");return rows?.length===1&&rows[0].job_id===id.toLowerCase()}catch{return false}
}
export const COLUMN_LIST="id,prompt,state,created_at,updated_at,error,video_url";
export async function getJob(id,fields=COLUMN_LIST){if(!UUID.test(id))return null;return (await db("/vmv_seedance_jobs?id=eq."+id+"&select="+fields))[0]||null}
export async function patchJob(id,body){const rows=await db("/vmv_seedance_jobs?id=eq."+id,{method:"PATCH",headers:{prefer:"return=representation"},body:JSON.stringify({...body,updated_at:new Date().toISOString()})});if(rows?.length!==1)throw Error("job_not_updated");return rows[0]}
export function present(j){if(!j)return null;return {id:j.id,prompt:j.prompt,state:j.state,createdAt:j.created_at,updatedAt:j.updated_at,error:j.error||null,video:j.state==="ready"?"/api/videos/seedance?id="+j.id+"&media=1":null}}
export function validated(body){
 if(!body||!UUID.test(body.id||"")||body.confirmCost!==true||typeof body.prompt!=="string"||!body.prompt.trim()||body.prompt.trim().length>2000)throw Error("Confirma el costo y revisa el prompt.");
 if(typeof body.reference!=="string"||!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(body.reference)||body.reference.length>1400050)throw Error("Selecciona una imagen JPG válida de hasta 1 MB.");
 const b64=body.reference.split(",")[1], bytes=Buffer.from(b64,"base64");
 if(bytes.length<100||bytes.length>1048576||bytes[0]!==0xff||bytes[1]!==0xd8||bytes.at(-2)!==0xff||bytes.at(-1)!==0xd9)throw Error("Imagen JPG inválida o demasiado grande.");
 return {id:body.id.toLowerCase(),prompt:body.prompt.trim(),reference:b64};
}
export function referenceSignature(id,expires,key=process.env.VMV_SEEDANCE_KEY){return createHmac("sha256",key).update("seedance-reference:v1:"+id+":"+expires).digest("hex")}
export function signedReference(id,now=Date.now()){const expires=Math.floor(now/1000)+3600;const q=new URLSearchParams({id,expires:String(expires),sig:referenceSignature(id,expires)});return ORIGIN+"/api/videos/seedance/reference?"+q}
export function validReference(id,expires,sig,now=Date.now(),key=process.env.VMV_SEEDANCE_KEY){const t=Math.floor(now/1000);return Boolean(key&&UUID.test(id||"")&&/^\d{10}$/.test(expires||"")&&Number(expires)>t&&Number(expires)<=t+3600&&equal(sig,referenceSignature(id,expires,key)))}
export function gatewayOptions(prompt,url,id){return {model:MODEL,prompt,frameImages:[{image:url,frameType:"first_frame"}],duration:DURATION,resolution:RESOLUTION,aspectRatio:ASPECT,n:1,maxRetries:0,headers:{"Idempotency-Key":"vmv-seedance-"+id},providerOptions:{bytedance:{cameraFixed:true,watermark:false,serviceTier:"default"}}}}
export function json(body,status=200){return Response.json(body,{status,headers:{"cache-control":"private, no-store"}})}
export function safeResult(video){if(video?.type==="url"&&video.mediaType==="video/mp4"){let u=new URL(video.url);if(u.protocol==="https:"&&!u.username&&!u.password)return {video_url:u.toString()}}
 if(video?.type==="base64"&&video.mediaType==="video/mp4"&&typeof video.data==="string"&&video.data.length<=5600000&&/^[A-Za-z0-9+/]+={0,2}$/.test(video.data))return {video_b64:video.data};
 throw Error("video_result_unsupported");
}
