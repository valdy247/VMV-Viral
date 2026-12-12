import {uuid,txnId} from "./paddle-sandbox.mjs";
const subEvents=new Set(["subscription.created","subscription.updated","subscription.canceled","subscription.paused","subscription.resumed","subscription.past_due","subscription.activated"]);
const subStates=new Set(["active","trialing","past_due","paused","canceled"]);
const id=(v,prefix)=>typeof v==="string"&&v.startsWith(prefix)&&/^[a-z0-9]{26}$/.test(v.slice(prefix.length));
const date=v=>typeof v==="string"&&Number.isFinite(Date.parse(v))?new Date(v).toISOString():null;
export function isLifecycleEvent(e){
 return subEvents.has(e?.event_type)||(["transaction.completed","transaction.payment_failed"].includes(e?.event_type)&&e?.data?.origin==="subscription_recurring");
}
export function lifecycleRecord(e){
 if(!isLifecycleEvent(e))return null;
 const d=e.data,sub=subEvents.has(e.event_type),order=d?.custom_data?.vmv_sandbox_order;
 if(!uuid(order)||!id(e.event_id,"evt_")||!id(d?.customer_id,"ctm_")||!date(e.occurred_at))return null;
 const subscriptionId=sub?d.id:d.subscription_id;
 if(!id(subscriptionId,"sub_")||(!sub&&!txnId(d.id))||d.currency_code!=="USD")return null;
 if(sub?!subStates.has(d.status):!["completed","past_due","billed","ready","paid"].includes(d.status))return null;
 if(e.event_type==="subscription.canceled"&&d.status!=="canceled")return null;
 if(e.event_type==="transaction.completed"&&d.status!=="completed")return null;
 const action=["cancel","pause","resume"].includes(d.scheduled_change?.action)?d.scheduled_change.action:null;
 return {event_id:e.event_id,order_id:order,event_type:e.event_type,customer_id:d.customer_id,subscription_id:subscriptionId,transaction_id:sub?null:d.id,provider_status:d.status,scheduled_action:sub?action:null,effective_at:sub&&action?date(d.scheduled_change?.effective_at):null,occurred_at:date(e.occurred_at)};
}
// Audit only. Never grant credits, activate a membership or replace canonical Paddle status from an event.
export async function recordLifecycle(e,db){
 const record=lifecycleRecord(e);
 if(!record)return {status:200,data:{received:true,ignored:true}};
 try{
  const result=await db("rpc/vmv_record_sandbox_lifecycle",{method:"POST",body:{p_event:record}});
  if(!["recorded","duplicate","unmatched"].includes(result))throw Error("unexpected_result");
  return {status:200,data:{received:true,lifecycle:result}};
 }catch{return {status:503,data:{error:"temporary_failure"}};}
}
