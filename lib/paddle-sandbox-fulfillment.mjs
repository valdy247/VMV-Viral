import {validCompleted,txnId,uuid} from "./paddle-sandbox.mjs";

// Only call after signature validation. This module can update test orders,
// never real credit balances or membership entitlements.
export async function fulfillSandboxOrder(event,db){
 if(event?.event_type!=="transaction.completed")return {status:200,data:{received:true,ignored:true}};
 const orderId=event.data?.custom_data?.vmv_sandbox_order,transactionId=event.data?.id;
 if(!uuid(orderId)||!txnId(transactionId))return {status:200,data:{received:true,ignored:true}};
 const filter="vmv_paddle_sandbox_orders?id=eq."+orderId+"&transaction_id=eq."+transactionId;
 try{
  const rows=await db(filter+"&limit=1");
  const order=rows[0];if(!order)return {status:409,data:{error:"order_not_found"}};
  if(!validCompleted(event,order))return {status:422,data:{error:"order_mismatch"}};
  if(order.state==="completed")return {status:200,data:{received:true,duplicate:true}};
  if(order.state!=="created")return {status:409,data:{error:"order_not_pending"}};
  const updated=await db(filter+"&state=eq.created",{method:"PATCH",body:{state:"completed",completed_event:event.event_id,completed_at:new Date().toISOString()}});
  if(updated.length!==1){
   const existing=await db(filter+"&limit=1");
   if(existing[0]?.state!=="completed")return {status:409,data:{error:"update_conflict"}};
   return {status:200,data:{received:true,duplicate:true}};
  }
  return {status:200,data:{received:true,mode:"sandbox"}};
 }catch{return {status:503,data:{error:"temporary_failure"}};}
}
