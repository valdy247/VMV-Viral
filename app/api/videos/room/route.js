import {validLibrarySession,checkAccessToken} from "../../../../lib/library-session.mjs";
export const dynamic="force-dynamic";
export const runtime="nodejs";
export const maxDuration=30;
async function relay(req){
 if(!validLibrarySession(req)&&!checkAccessToken(req))return Response.json({error:"Acceso privado requerido"},{status:401});
 if(req.method==="POST"){const origin=req.headers.get("origin");if(req.headers.get("sec-fetch-site")==="cross-site"||(origin&&origin!==new URL(req.url).origin))return Response.json({error:"Solicitud no autorizada"},{status:403});}
 const base=String(process.env.VMV_RENDER_URL||"").replace(/\/$/,"");
 if(!base||!process.env.VMV_VIRAL_SECRET)return Response.json({error:"Servidor no configurado"},{status:503});
 try{
  const body=req.method==="POST"?await req.text():undefined;
  if(body&&body.length>10000)return Response.json({error:"Mensaje demasiado grande"},{status:400});
  const r=await fetch(base+"/viral/creative-room",{method:req.method,headers:{"x-vmv-viral-secret":process.env.VMV_VIRAL_SECRET,"content-type":"application/json"},body,cache:"no-store",redirect:"error",signal:AbortSignal.timeout(25000)});
  return Response.json(await r.json(),{status:r.status,headers:{"Cache-Control":"private, no-store"}});
 }catch{return Response.json({error:"Sala no disponible. Consulta el estado antes de reintentar."},{status:502});}
}
export const GET=relay;export const POST=relay;
