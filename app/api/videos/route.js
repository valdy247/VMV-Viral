import {validLibrarySession} from "../../../lib/library-session.mjs";
export const dynamic="force-dynamic";
export const maxDuration=30;
const authorize=req=>Boolean(process.env.VMV_ACCESS_TOKEN)&&req.headers.get("authorization")==="Bearer "+process.env.VMV_ACCESS_TOKEN;
const base=()=>String(process.env.VMV_RENDER_URL||"").replace(/\/$/,"");
const headers=()=>({"x-vmv-viral-secret":process.env.VMV_VIRAL_SECRET||""});
async function relay(url,options){if(!base()||!process.env.VMV_VIRAL_SECRET)return Response.json({error:"El servidor de video no está configurado"},{status:503});try{const r=await fetch(url,{...options,headers:{...headers(),...(options?.headers||{})},cache:"no-store",signal:AbortSignal.timeout(25000)});const type=r.headers.get("content-type")||"";if(!type.includes("application/json"))return Response.json({error:"Respuesta no válida del servidor de video"},{status:502});const data=await r.json();return Response.json(data,{status:r.status,headers:{"Cache-Control":"no-store"}});}catch(e){return Response.json({error:"No se pudo contactar el servidor de video"},{status:502});}}
export async function POST(req){if(!authorize(req))return Response.json({error:"Acceso privado requerido"},{status:401});let body;try{body=await req.json();}catch{return Response.json({error:"Datos inválidos"},{status:400});}return relay(base()+"/viral/generate",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({voiceId:body.voiceId,topic:body.topic,audience:body.audience,format:body.format,requestId:body.requestId})});}
export async function GET(req){const p=new URL(req.url).searchParams;const libraryOnly=(p.get("library")==="1"||p.get("production")==="1")&&p.get("facebook")!=="1";if(!authorize(req)&&!(libraryOnly&&validLibrarySession(req)))return Response.json({error:"Acceso privado requerido"},{status:401});if(new URL(req.url).searchParams.get("facebook")==="1")return relay(base()+"/viral/facebook");const params=new URL(req.url).searchParams;for(const view of ["production","library","autopilot","database"])if(params.get(view)==="1")return relay(base()+"/viral/"+view);const id=params.get("id")||"";if(!/^[a-z0-9-]{36}$/i.test(id))return Response.json({error:"ID inválido"},{status:400});return relay(base()+"/viral/jobs/"+id);}

export async function DELETE(req){
 if(!validLibrarySession(req)&&!authorize(req))return Response.json({error:"Acceso privado requerido"},{status:401});
 const origin=req.headers.get("origin");if(req.headers.get("sec-fetch-site")==="cross-site"||origin!==new URL(req.url).origin)return Response.json({error:"Solicitud no autorizada"},{status:403});
 let a;try{a=await req.json()}catch{return Response.json({error:"Datos inválidos"},{status:400})}
 if(a?.confirmed!==true||typeof a.id!=="string"||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(a.id))return Response.json({error:"Confirma la eliminación del video."},{status:400});
 return relay(base()+"/viral/library",{method:"DELETE",headers:{"content-type":"application/json"},body:JSON.stringify({id:a.id,confirmed:true}),redirect:"error"});
}
