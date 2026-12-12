import {NextResponse} from "next/server";
import {paddleConfig,verifySignature,readRaw,validCompleted,adminDb,txnId,uuid} from "../../../../lib/paddle-sandbox.mjs";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const reply=(data,status=200)=>NextResponse.json(data,{status,headers:{"Cache-Control":"no-store"}});
export async function POST(req){
 const p=paddleConfig();if(!p.enabled)return reply({error:"sandbox_disabled"},503);
 let raw,event;
 try{raw=await readRaw(req);if(!verifySignature(raw,req.headers.get("paddle-signature"),p.secret))return reply({error:"invalid_signature"},401);event=JSON.parse(raw.toString("utf8"));}catch{return reply({error:"invalid_request"},400);}
 if(event?.event_type!=="transaction.completed")return reply({received:true,ignored:true});
 const orderId=event.data?.custom_data?.vmv_sandbox_order,transactionId=event.data?.id;
 if(!uuid(orderId)||!txnId(transactionId))return reply({received:true,ignored:true});
 try{
 const rows=await adminDb(p,"vmv_paddle_sandbox_orders?id=eq."+orderId+"&transaction_id=eq."+transactionId+"&limit=1");
 const order=rows[0];if(!order)return reply({error:"order_not_found"},409);
 if(!validCompleted(event,order))return reply({error:"order_mismatch"},422);
 if(order.state==="completed")return reply({received:true,duplicate:true});
 if(order.state!=="created")return reply({error:"order_not_pending"},409);
 const updated=await adminDb(p,"vmv_paddle_sandbox_orders?id=eq."+orderId+"&transaction_id=eq."+transactionId+"&state=eq.created",{method:"PATCH",body:{state:"completed",completed_event:event.event_id,completed_at:new Date().toISOString()}});
 if(updated.length!==1){const existing=await adminDb(p,"vmv_paddle_sandbox_orders?id=eq."+orderId+"&limit=1");if(existing[0]?.state!=="completed")return reply({error:"update_conflict"},409);}
 // Test credits are recorded only in sandbox orders. Never mutate actual wallets or memberships.
 return reply({received:true,mode:"sandbox"});
 }catch{return reply({error:"temporary_failure"},503);}
}
