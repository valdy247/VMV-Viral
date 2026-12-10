export const dynamic="force-dynamic";
export const maxDuration=60;
const allowed=req=>Boolean(process.env.VMV_ACCESS_TOKEN)&&req.headers.get("authorization")==="Bearer "+process.env.VMV_ACCESS_TOKEN;
async function relay(req){
 if(!allowed(req))return Response.json({error:"Acceso privado requerido"},{status:401});
 const base=String(process.env.VMV_RENDER_URL||"").replace(/\/$/,"");
 if(!base||!process.env.VMV_VIRAL_SECRET)return Response.json({error:"Servidor no configurado"},{status:503});
 try{
  let body;
  if(req.method==="POST"){body=await req.text();if(body.length>36000)return Response.json({error:"Solicitud demasiado grande"},{status:400});}
  const r=await fetch(base+"/viral/gpt-plan",{method:req.method,headers:{"x-vmv-viral-secret":process.env.VMV_VIRAL_SECRET,"content-type":"application/json"},body,cache:"no-store",signal:AbortSignal.timeout(50000),redirect:"error"});
  const d=await r.json();return Response.json(d,{status:r.status,headers:{"Cache-Control":"no-store"}});
 }catch{return Response.json({error:"No se pudo confirmar la operación. Actualiza el estado antes de volver a intentar."},{status:502});}
}
export const GET=relay;
export const POST=relay;
