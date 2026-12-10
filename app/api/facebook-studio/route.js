export const dynamic="force-dynamic";
export const runtime="nodejs";
export const maxDuration=60;
const CHUNK=2*1024*1024;
const authorized=req=>Boolean(process.env.VMV_ACCESS_TOKEN)&&req.headers.get("authorization")==="Bearer "+process.env.VMV_ACCESS_TOKEN;
const out=(data,status)=>Response.json(data,{status,headers:{"Cache-Control":"no-store"}});
async function relay(req,method){
 if(!authorized(req))return out({error:"Acceso privado requerido"},401);
 const base=String(process.env.VMV_RENDER_URL||"").replace(/\/$/,"");
 if(!base||!process.env.VMV_VIRAL_SECRET)return out({error:"El servidor de video no está configurado"},503);
 const p=new URL(req.url).searchParams;
 const action=p.get("action")||"schedule";
 if(!(method==="GET"?["schedule","status"]:["start","chunk","finish"]).includes(action))return out({error:"Operación inválida"},400);
 const target=new URL(base+"/viral/facebook-studio/"+action);
 if(["chunk","status","finish"].includes(action)){
   const id=p.get("id")||"";if(!/^[0-9a-f-]{36}$/i.test(id))return out({error:"Sesión inválida"},400);target.searchParams.set("id",id);
 }
 if(action==="chunk"){
   const offset=p.get("offset")||"";if(!/^\d{1,10}$/.test(offset))return out({error:"Offset inválido"},400);target.searchParams.set("offset",offset);
 }
 try{
   const headers={"x-vmv-viral-secret":process.env.VMV_VIRAL_SECRET};
   const opts={method,headers,cache:"no-store",signal:AbortSignal.timeout(50000),redirect:"error"};
   if(method==="POST"&&action!=="finish"){
     const limit=action==="chunk"?CHUNK:24000;const size=Number(req.headers.get("content-length")||0);
     if(size>limit)return out({error:"Bloque demasiado grande"},413);
     const body=await req.arrayBuffer();if(body.byteLength>limit)return out({error:"Bloque demasiado grande"},413);
     headers["Content-Type"]=action==="chunk"?"application/octet-stream":"application/json";opts.body=body;
   }
   const r=await fetch(target,opts);
   if(!(r.headers.get("content-type")||"").includes("application/json"))return out({error:"Respuesta inválida del servidor"},502);
   return out(await r.json(),r.status);
 }catch{return out({error:"No se pudo contactar el servidor. Si ya enviaste el Reel, consulta su estado antes de repetir."},502);}
}
export const GET=req=>relay(req,"GET");
export const POST=req=>relay(req,"POST");
