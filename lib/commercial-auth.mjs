import { randomBytes, createHash } from "node:crypto";
export const SITE="https://viral.valdyweb.com";
export const CALLBACK=SITE+"/api/commercial-auth/callback";
export const PROJECT_URL="https://sxwxxnkjvtrscslcpudy.supabase.co";
export const COOKIE="__Host-vmv-commercial-access";
export const FLOW="__Host-vmv-commercial-flow";
export const RECOVERY="__Host-vmv-commercial-recovery";
export const emailOf=v=>typeof v==="string" ? v.trim().toLowerCase() : "";
export const validEmail=v=>v.length<=254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
export function config(env=process.env){
 const emails=new Set(String(env.VMV_COMMERCIAL_TEST_EMAILS||"").split(",").map(emailOf).filter(validEmail));
 const key=String(env.VMV_COMMERCIAL_PUBLISHABLE_KEY||"");
 const enabled=env.VMV_COMMERCIAL_AUTH_TEST_ENABLED==="true" && emails.size>0 && key.startsWith("sb_publishable_");
 return {enabled,emails,key};
}
export function allowed(cfg,email){return cfg.enabled && cfg.emails.has(emailOf(email));}
export function trustedOrigin(req){return req.headers.get("origin")===SITE && req.headers.get("host")==="viral.valdyweb.com";}
export function newFlow(mode,email){
 const verifier=randomBytes(48).toString("base64url");
 return {mode,email:emailOf(email),verifier,challenge:createHash("sha256").update(verifier).digest("base64url")};
}
export function encodeFlow(flow){return Buffer.from(JSON.stringify({mode:flow.mode,email:flow.email,verifier:flow.verifier})).toString("base64url");}
export function decodeFlow(value){
 try{const f=JSON.parse(Buffer.from(value||"","base64url").toString());return ["signup","recover"].includes(f.mode)&&validEmail(f.email)&&/^[A-Za-z0-9_-]{64}$/.test(f.verifier)?f:null;}catch{return null;}
}
export function verifiedUser(cfg,user){return Boolean(user && typeof user.id==="string" && user.email_confirmed_at && !user.is_anonymous && allowed(cfg,user.email));}
export async function authRequest(cfg,path,{method="GET",payload,token}={}){
 const r=await fetch(PROJECT_URL+"/auth/v1/"+path,{method,headers:{apikey:cfg.key,Accept:"application/json",...(payload?{"Content-Type":"application/json"}:{}),...(token?{Authorization:"Bearer "+token}:{})},...(payload?{body:JSON.stringify(payload)}:{}),cache:"no-store",redirect:"error",signal:AbortSignal.timeout(12000)});
 const data=await r.json().catch(()=>({}));
 return {ok:r.ok,status:r.status,data};
}
export function tokenLifetime(data){return Math.max(0,Math.min(3600,Math.floor(Number(data.expires_in)||0)));}
