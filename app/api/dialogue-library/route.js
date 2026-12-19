import {after} from "next/server";
import {verifyOwner} from "../../../lib/dialogue-mcp.mjs";
import {audioContext,gateway} from "../../../lib/dialogue-gateway.mjs";
import {createDialogueService} from "../../../lib/dialogue-audio.mjs";
export const dynamic="force-dynamic";
export const maxDuration=300;
const service=createDialogueService({schedule:fn=>after(fn)});
export async function POST(req){
 const token=req.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
 if(!verifyOwner(token))return Response.json({error:"Acceso privado requerido."},{status:401});
 try{
 const a=await req.json();
 if(!["vmv_list_audios","vmv_get_audio","vmv_list_voices","vmv_estimate_audio_cost","vmv_generate_dialogue"].includes(a.name))return Response.json({error:"Operación inválida."},{status:400});
 const data=await service(a.name,a.arguments??{},audioContext);
 return Response.json(data,{status:data.error?400:200,headers:{"Cache-Control":"no-store"}});
 }catch{return Response.json({error:"No se pudo completar la operación."},{status:503});}
}
// Read-only readiness probe exposes only whether the scoped gateway is reachable.
export async function GET(){try{const x=await gateway({action:"health"});return Response.json({ready:x.ok===true,service:"VMV Audio"},{status:x.ok?200:503,headers:{"Cache-Control":"no-store"}});}catch{return Response.json({ready:false},{status:503});}}
