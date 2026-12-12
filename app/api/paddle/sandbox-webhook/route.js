import {NextResponse} from "next/server";
import {paddleConfig,verifySignature,readRaw,adminDb} from "../../../../lib/paddle-sandbox.mjs";
import {isLifecycleEvent,recordLifecycle,isSimulationEvent,recordSimulation} from "../../../../lib/paddle-sandbox-lifecycle.mjs";
import {isAdjustmentEvent,recordAdjustment} from "../../../../lib/paddle-sandbox-adjustments.mjs";
import {fulfillSandboxOrder} from "../../../../lib/paddle-sandbox-fulfillment.mjs";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const reply=(data,status=200)=>NextResponse.json(data,{status,headers:{"Cache-Control":"no-store"}});
export async function POST(req){
 const p=paddleConfig();if(!p.enabled)return reply({error:"sandbox_disabled"},503);
 let raw,event;
 try{raw=await readRaw(req);if(!verifySignature(raw,req.headers.get("paddle-signature"),p.secret))return reply({error:"invalid_signature"},401);event=JSON.parse(raw.toString("utf8"));}catch{return reply({error:"invalid_request"},400);}
 const db=(path,options)=>adminDb(p,path,options);
 const result=isSimulationEvent(event)?await recordSimulation(event,db):isAdjustmentEvent(event)?await recordAdjustment(event,db):isLifecycleEvent(event)?await recordLifecycle(event,db):await fulfillSandboxOrder(event,db);
 return reply(result.data,result.status);
}
