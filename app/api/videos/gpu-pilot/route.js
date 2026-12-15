import {validLibrarySession} from "../../../../lib/library-session.mjs";
export const dynamic="force-dynamic";
export const maxDuration=30;
const headers={"Cache-Control":"no-store"};
const json=(data,status=200)=>Response.json(data,{status,headers});
const validId=id=>typeof id==="string"&&/^[a-zA-Z0-9_-]{1,150}$/.test(id);
function configuration(){
 const endpoint=process.env.VMV_RUNPOD_ENDPOINT_ID;
 const key=process.env.VMV_RUNPOD_API_KEY;
 return validId(endpoint)&&key?{base:"https://api.runpod.ai/v2/"+endpoint,key}:null;
}
async function call(cfg,path,method="GET",body){
 const r=await fetch(cfg.base+path,{method,headers:{authorization:"Bearer "+cfg.key,"content-type":"application/json"},body:body?JSON.stringify(body):undefined,cache:"no-store",redirect:"error",signal:AbortSignal.timeout(20000)});
 if(!r.ok)throw Error("RunPod HTTP "+r.status);
 return await r.json();
}
export async function POST(req){
 if(!validLibrarySession(req))return json({error:"Sesión privada requerida."},401);
 if(req.headers.get("origin")!==new URL(req.url).origin||req.headers.get("sec-fetch-site")==="cross-site")return json({error:"Origen inválido."},403);
 const cfg=configuration();if(!cfg)return json({error:"El endpoint GPU aún no está configurado."},503);
 let body;try{body=await req.json()}catch{return json({error:"Solicitud inválida."},400)}
 if(body?.confirm!==true||body?.preset!=="toilet")return json({error:"Confirma una sola prueba de GPU."},400);
 try{
  const d=await call(cfg,"/run","POST",{input:{preset:"toilet"},policy:{executionTimeout:120000,ttl:600000}});
  if(!validId(d.id))throw Error("Respuesta de RunPod inválida");
  return json({id:d.id,status:d.status||"IN_QUEUE"});
 }catch{return json({error:"No se pudo confirmar el envío. Revisa Jobs en RunPod antes de repetir; no se reintentó automáticamente."},502)}
}
export async function GET(req){
 if(!validLibrarySession(req))return json({error:"Sesión privada requerida."},401);
 const cfg=configuration(),p=new URL(req.url).searchParams,id=p.get("id");
 if(!id)return json({configured:Boolean(cfg)});
 if(!cfg)return json({error:"El endpoint GPU aún no está configurado."},503);
 if(!validId(id))return json({error:"ID inválido."},400);
 try{
  const d=await call(cfg,"/status/"+encodeURIComponent(id));
  const out=d.output;
  if(p.get("download")==="1"){
   if(d.status!=="COMPLETED"||typeof out?.videoBase64!=="string"||out.mime!=="video/mp4"||out.videoBase64.length>4300000)return json({error:"El video no está disponible."},409);
   const bytes=Buffer.from(out.videoBase64,"base64");
   if(bytes.length<10000||bytes.length>3200000||bytes.subarray(4,8).toString()!=="ftyp")return json({error:"MP4 inválido."},502);
   return new Response(bytes,{headers:{...headers,"Content-Type":"video/mp4","Content-Length":String(bytes.length),"Content-Disposition":'inline; filename="VMV-3D-GPU-Inodoro.mp4"'}});
  }
  return json({id,status:d.status,delayTime:d.delayTime??null,executionTime:d.executionTime??null,metrics:out?.metrics??null,videoReady:d.status==="COMPLETED"&&typeof out?.videoBase64==="string",error:out?.error||(["FAILED","TIMED_OUT","CANCELLED"].includes(d.status)?"RunPod no completó la prueba. Consulta sus logs.":null)});
 }catch{return json({error:"No se pudo consultar RunPod. No se inició otro trabajo."},502)}
}
