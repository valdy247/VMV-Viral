import {checkAccessToken} from "../../../lib/library-session.mjs";
export const dynamic="force-dynamic";
export const maxDuration=60;
const reply=(data,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"no-store"}});
async function relay(req,method){
 if(!checkAccessToken(req))return reply({error:"Acceso privado requerido"},401);
 if(method==="POST"&&(req.headers.get("sec-fetch-site")==="cross-site"||req.headers.get("origin")!==new URL(req.url).origin))return reply({error:"Solicitud no autorizada"},403);
 const base=String(process.env.VMV_RENDER_URL||"").replace(/\/$/,""),secret=process.env.VMV_VIRAL_SECRET;
 if(!base||!secret)return reply({error:"Servidor pendiente de configuración"},503);
 let body;
 if(method==="POST"){
  try{const reader=req.body?.getReader();if(!reader)throw Error("empty");let n=0,parts=[];while(true){const {done,value}=await reader.read();if(done)break;n+=value.length;if(n>2800000){await reader.cancel();return reply({error:"Imagen demasiado grande"},413);}parts.push(value);}body=Buffer.concat(parts).toString("utf8");JSON.parse(body);}
  catch{return reply({error:"Datos inválidos"},400);}
 }
 try{const res=await fetch(base+"/viral/world-ai",{method,headers:{"x-vmv-viral-secret":secret,"Content-Type":"application/json"},body,redirect:"error",cache:"no-store",signal:AbortSignal.timeout(50000)});return reply(await res.json(),res.status);}
 catch{return reply({error:"No se pudo contactar el generador"},502);}
}
export const GET=req=>relay(req,"GET");
export const POST=req=>relay(req,"POST");
