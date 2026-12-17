import {experimental_startVideo as startVideo,experimental_getVideoStatus as getVideoStatus} from "ai";
import {MODEL,PRICE,UUID,authorized,allowedOrigin,configured,db,COLUMN_LIST,getJob,patchJob,present,validated,signedReference,gatewayOptions,json,safeResult,hasTicket,ticketAuthorized} from "../../../../lib/seedance-pilot.mjs";
export const dynamic="force-dynamic";
export const runtime="nodejs";
export const maxDuration=60;
const unavailable=()=>json({error:"Seedance no está configurado."},503);
function auth(req){return authorized(req)&&allowedOrigin(req)}
export async function GET(req){
 const params=new URL(req.url).searchParams,id=params.get("id");
 if(!allowedOrigin(req)||(!auth(req)&&!await ticketAuthorized(req,id)))return json({error:"Acceso privado requerido."},401);
 if(!configured())return unavailable();
 try{
  if(!id){
   const rows=await db("/vmv_seedance_jobs?select="+COLUMN_LIST+"&state=neq.deleted&order=created_at.desc&limit=30");
   return json({enabled:true,model:MODEL,estimate:PRICE,jobs:rows.map(present)});
  }
  if(!UUID.test(id))return json({error:"ID inválido."},400);
  if(params.get("media")==="1"){
   const j=await getJob(id,"id,state,video_url,video_b64");
   if(j?.state!=="ready")return json({error:"Video no disponible."},404);
   if(j.video_url){const u=new URL(j.video_url);if(u.protocol!=="https:")return json({error:"URL inválida."},502);return Response.redirect(u,302)}
   if(j.video_b64){const bytes=Buffer.from(j.video_b64,"base64");return new Response(bytes,{headers:{"content-type":"video/mp4","cache-control":"private, no-store","content-length":String(bytes.length),"content-disposition":'inline; filename="VMV-Seedance-'+id+'.mp4"'}})}
   return json({error:"Resultado no disponible."},404);
  }
  let j=await getJob(id,COLUMN_LIST+",operation");
  if(!j)return json({error:"Trabajo no encontrado."},404);
  if(j.state==="pending"&&j.operation){
   const status=await getVideoStatus(MODEL,{operation:j.operation,maxRetries:0,abortSignal:AbortSignal.timeout(25000)});
   if(status.status==="completed"){
    let result;try{result=safeResult(status.videos?.[0]);}catch{j=await patchJob(id,{state:"failed",reference_b64:null,error:"El proveedor terminó pero devolvió un resultado no compatible. Consulta AI Gateway."});return json({job:present(j)})}
    j=await patchJob(id,{...result,state:"ready",reference_b64:null,error:null});
   }else if(status.status==="error")j=await patchJob(id,{state:"failed",reference_b64:null,error:"Seedance no completó el video. Consulta AI Gateway. No se repetirá automáticamente."});
  }
  return json({job:present(j)});
 }catch(e){console.error("seedance_status",e?.name);return json({error:"No se pudo consultar. No se inició otro trabajo."},502)}
}
export async function POST(req){
 const owner=auth(req);
 if(!allowedOrigin(req)||(!owner&&!hasTicket(req)))return json({error:"Acceso privado requerido."},401);
 if(!configured())return unavailable();
 let args;try{args=validated(await req.json())}catch(e){return json({error:e.message},400)}
 if(!owner&&!await ticketAuthorized(req,args.id,args))return json({error:"Acceso privado requerido."},401);
 let claim;try{claim=await db("/rpc/vmv_seedance_claim",{method:"POST",body:JSON.stringify({p_id:args.id,p_prompt:args.prompt})})}catch(e){console.error("seedance_claim",e?.name);return json({error:"No se pudo reservar. No se envió a Seedance."},503)}
 if(!claim.claimed){if(claim.job)return json({job:present(claim.job)});return json({error:claim.reason==="daily_limit"?"Límite de cinco pruebas al día alcanzado.":"Ya hay un trabajo activo o sin confirmar. Consulta el historial."},409)}
 try{await patchJob(args.id,{reference_b64:args.reference})}catch(e){await patchJob(args.id,{state:"failed",error:"No se pudo guardar la referencia; no se envió a Seedance.",reference_b64:null}).catch(()=>{});return json({error:"No se pudo preparar la referencia."},503)}
 const sourceUrl=signedReference(args.id);
 try{
  const ref=await fetch(sourceUrl,{cache:"no-store",redirect:"error",signal:AbortSignal.timeout(12000)});
  if(!ref.ok||ref.headers.get("content-type")!=="image/jpeg"||!Buffer.from(await ref.arrayBuffer()).equals(Buffer.from(args.reference,"base64")))throw Error("reference_mismatch");
  console.info("seedance_reference_verified",args.id);
 }catch{
  const message="No se pudo verificar el fotograma inicial. No se envió a Seedance ni se inició una generación.";
  const j=await patchJob(args.id,{state:"failed",reference_b64:null,error:message}).catch(()=>null);
  return j?json({job:present(j)},422):json({error:message},502);
 }
 try{
  const result=await startVideo({...gatewayOptions(args.prompt,sourceUrl,args.id),abortSignal:AbortSignal.timeout(25000)});
  if(!result.operation)throw Error("missing_operation");
  const j=await patchJob(args.id,{operation:result.operation,state:"pending"});
  return json({job:present(j)},202);
 }catch(e){
  console.error("seedance_start",e?.name,e?.statusCode||e?.status||"");
  const code=Number(e?.statusCode||e?.status);
  const definite=[400,401,402,403,404,422].includes(code);
  const message=definite?"AI Gateway rechazó la solicitud (HTTP "+code+").":"No se confirmó el envío. Revisa AI Gateway antes de intentar otra generación.";
  const j=await patchJob(args.id,{state:definite?"failed":"uncertain",error:message,...(definite?{reference_b64:null}:{})}).catch(()=>null);
  return j?json({job:present(j)},202):json({error:message},502);
 }
}
