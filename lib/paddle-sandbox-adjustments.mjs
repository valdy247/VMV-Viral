const events=new Set(["adjustment.created","adjustment.updated"]);
const actions=new Set(["refund","credit","chargeback","chargeback_reverse","chargeback_warning","chargeback_warning_reverse","credit_reverse"]);
const statuses=new Set(["pending_approval","approved","rejected","reversed"]);
const id=(v,prefix)=>typeof v==="string"&&v.startsWith(prefix)&&/^[a-z0-9]{26}$/.test(v.slice(prefix.length));
export const isAdjustmentEvent=e=>events.has(e?.event_type);
export function adjustmentRecord(e){
 if(!isAdjustmentEvent(e))return null;
 const d=e.data;
 if(!id(e.event_id,"evt_")||!id(d?.id,"adj_")||!id(d?.transaction_id,"txn_")||!id(d?.customer_id,"ctm_"))return null;
 if(d.subscription_id!=null&&!id(d.subscription_id,"sub_"))return null;
 if(!actions.has(d.action)||!statuses.has(d.status)||d.currency_code!=="USD"||d.totals?.currency_code!=="USD")return null;
 if(d.type!=null&&!["full","partial"].includes(d.type))return null;
 if(typeof d.totals?.total!=="string"||! /^-?\d{1,13}$/.test(d.totals.total))return null;
 const total=Number(d.totals.total);
 if(!Number.isSafeInteger(total)||Math.abs(total)>1000000000000||typeof e.occurred_at!=="string"||!Number.isFinite(Date.parse(e.occurred_at)))return null;
 return {event_id:e.event_id,adjustment_id:d.id,event_type:e.event_type,transaction_id:d.transaction_id,customer_id:d.customer_id,subscription_id:d.subscription_id??null,action:d.action,adjustment_type:d.type??null,provider_status:d.status,total_cents:total,occurred_at:new Date(e.occurred_at).toISOString()};
}
// Signed sandbox event journal only. Never mutate balances, orders or access.
export async function recordAdjustment(e,db){
 const record=adjustmentRecord(e);
 if(!record)return {status:200,data:{received:true,ignored:true}};
 try{
  const result=await db("rpc/vmv_record_sandbox_adjustment",{method:"POST",body:{p_event:record}});
  if(!["recorded","duplicate","unlinked"].includes(result))throw Error("unexpected_result");
  return {status:200,data:{received:true,adjustment:result}};
 }catch{return {status:503,data:{error:"temporary_failure"}};}
}
