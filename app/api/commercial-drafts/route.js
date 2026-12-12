import {NextResponse} from "next/server";
import {config,authRequest,verifiedUser,trustedOrigin,PROJECT_URL,COOKIE,RECOVERY} from "../../../lib/commercial-auth.mjs";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const reply=(data,status=200)=>NextResponse.json(data,{status,headers:{"Cache-Control":"no-store","Referrer-Policy":"no-referrer"}});
const fields="id,title,idea,created_at";
async function session(req){
 const cfg=config(), token=req.cookies.get(COOKIE)?.value;
 if(!cfg.enabled||req.headers.get("host")!=="viral.valdyweb.com"||!token||token.length>12000||req.cookies.get(RECOVERY)?.value==="1")return null;
 const r=await authRequest(cfg,"user",{token});
 return r.ok&&verifiedUser(cfg,r.data)?{key:cfg.key,token}:null;
}
async function storage(s,query,options={}){
 const r=await fetch(PROJECT_URL+"/rest/v1/vmv_customer_drafts?"+query,{...options,headers:{apikey:s.key,Authorization:"Bearer "+s.token,Accept:"application/json","Content-Type":"application/json",Prefer:"return=representation"},cache:"no-store",redirect:"error",signal:AbortSignal.timeout(10000)});
 if(!r.ok)throw Error("draft_request_failed");
 return r.json();
}
export async function GET(req){
 try{const s=await session(req);if(!s)return reply({error:"Inicia sesión para continuar."},401);
 const drafts=await storage(s,"select="+fields+"&order=created_at.desc&limit=100");return reply({drafts});
 }catch{return reply({error:"No pudimos cargar tus borradores. Inténtalo nuevamente."},503);}
}
async function readBody(req){
 const reader=req.body?.getReader();if(!reader)throw Error("invalid");
 let size=0;const parts=[];while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>8192){await reader.cancel();throw Error("too_large");}parts.push(Buffer.from(value));}
 return JSON.parse(Buffer.concat(parts).toString("utf8"));
}
export async function POST(req){
 if(!trustedOrigin(req)||!req.headers.get("content-type")?.startsWith("application/json"))return reply({error:"Solicitud no permitida."},403);
 try{const s=await session(req);if(!s)return reply({error:"Inicia sesión para continuar."},401);
 let a;try{a=await readBody(req);}catch{return reply({error:"Solicitud inválida."},400);}
 if(a?.action==="create"){
 const title=typeof a.title==="string"?a.title.trim():"",idea=typeof a.idea==="string"?a.idea.trim():"";
 if(!title||title.length>100||!idea||idea.length>1000)return reply({error:"Escribe un título y una idea válida (máximo 100 y 1000 caracteres)."},400);
 const rows=await storage(s,"select="+fields,{method:"POST",body:JSON.stringify({title,idea})});if(!rows?.[0])throw Error("missing_row");return reply({draft:rows[0]},201);
 }
 if(a?.action==="delete"&&typeof a.id==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(a.id)){
 const rows=await storage(s,"id=eq."+a.id+"&select=id",{method:"DELETE"});return rows.length?reply({ok:true}):reply({error:"Borrador no encontrado."},404);
 }
 return reply({error:"Solicitud inválida."},400);
 }catch{return reply({error:"No pudimos completar la acción. Inténtalo nuevamente."},503);}
}
