import {validLibrarySession,checkAccessToken} from "../../../../lib/library-session.mjs";
export const dynamic="force-dynamic";
export const maxDuration=30;
async function relay(req){
 if(!validLibrarySession(req)&&!checkAccessToken(req))return Response.json({error:"Acceso privado requerido"},{status:401});
 const base=String(process.env.VMV_RENDER_URL||"").replace(/\/$/,"");
 if(!base||!process.env.VMV_VIRAL_SECRET)return Response.json({error:"Servidor no configurado"},{status:503});
 const p=new URL(req.url).searchParams,id=p.get("id"),offset=p.get("offset")||"0";
 const dest=req.method==="POST"?"/viral/reuse":id?"/viral/reuse?id="+encodeURIComponent(id):"/viral/feed?offset="+encodeURIComponent(offset);
 try{let body;if(req.method==="POST"){body=await req.text();if(body.length>18000)return Response.json({error:"Solicitud demasiado grande"},{status:400});}
 const r=await fetch(base+dest,{method:req.method,headers:{"x-vmv-viral-secret":process.env.VMV_VIRAL_SECRET,"content-type":"application/json"},body,cache:"no-store",redirect:"error",signal:AbortSignal.timeout(25000)});
 const data=await r.json();return Response.json(data,{status:r.status,headers:{"Cache-Control":"no-store"}});
 }catch{return Response.json({error:"No se pudo confirmar la operación. Consulta el estado antes de reintentar."},{status:502});}
}
export const GET=relay;
export const POST=relay;
