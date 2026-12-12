import {txnId,uuid} from "./paddle-sandbox.mjs";
import {emailOf} from "./commercial-auth.mjs";
const customerId=v=>typeof v==="string"&&/^ctm_[a-z0-9]{26}$/.test(v);
const subscriptionId=v=>typeof v==="string"&&/^sub_[a-z0-9]{26}$/.test(v);
const subscriptionStates=new Set(["active","trialing","past_due","paused","canceled"]);
const validDate=v=>typeof v==="string"&&Number.isFinite(Date.parse(v))?v:null;
export function portalUrl(v){
 try{const u=new URL(v);return u.protocol==="https:"&&u.hostname==="sandbox-customer-portal.paddle.com"&&!u.port&&!u.username&&!u.password&&!!u.searchParams.get("token")?u.href:null;}catch{return null;}
}
function matchesTransaction(tx,order){
 const items=tx?.items;
 return !!(tx?.id===order.transaction_id&&(!order.expected_customer_id||tx.customer_id===order.expected_customer_id)&&tx?.custom_data?.vmv_sandbox_order===order.id&&tx?.currency_code==="USD"&&tx?.collection_mode==="automatic"&&Array.isArray(items)&&items.length===1&&items[0].quantity===1&&items[0].price?.id===order.price_id&&items[0].price?.unit_price?.amount===String(order.price_cents)&&items[0].price?.unit_price?.currency_code==="USD");
}
function matchesSubscription(sub,tx,order){
 return !!(sub?.id===tx.subscription_id&&sub.customer_id===tx.customer_id&&sub.currency_code==="USD"&&sub.billing_cycle?.interval==="month"&&sub.billing_cycle?.frequency===1&&Array.isArray(sub.items)&&sub.items.length===1&&sub.items[0].quantity===1&&sub.items[0].price?.id===order.price_id&&subscriptionStates.has(sub.status));
}
export async function resolveSandboxMembership({db,api,userId,reconcile=false}){
 if(!uuid(userId))throw Error("invalid_user");
 const rows=await db("vmv_paddle_sandbox_orders?select=id,user_id,sku,price_id,price_cents,transaction_id,state,expected_customer_id&user_id=eq."+userId+"&sku=eq.membership&state=in.(created,completed)&membership_closed_at=is.null&limit=2");
 if(rows.length===0)return {state:"none",canStart:true};
 if(rows.length!==1)throw Error("membership_conflict");
 const order=rows[0];
 if(order.user_id!==userId||order.sku!=="membership"||!uuid(order.id))throw Error("invalid_order");
 const filter="vmv_paddle_sandbox_orders?id=eq."+order.id+"&user_id=eq."+userId+"&sku=eq.membership&membership_closed_at=is.null";
 if(order.state==="created"&&!order.transaction_id)return {state:"pending",canStart:false,canResume:false};
 if(!txnId(order.transaction_id))throw Error("invalid_transaction");
 const tx=await api("transactions/"+order.transaction_id);
 if(!matchesTransaction(tx,order))throw Error("transaction_mismatch");
 if(order.state==="created"){
  if(tx.status==="canceled"){
   if(reconcile)await db(filter+"&state=eq.created",{method:"PATCH",body:{state:"canceled"}});
   return {state:"canceled",canStart:true};
  }
  if(!["draft","ready","billed","paid","completed","past_due"].includes(tx.status))throw Error("unknown_transaction_state");
  const canResume=["draft","ready"].includes(tx.status);
  return {state:"pending",canStart:false,canResume,transactionId:canResume?tx.id:null};
 }
 if(order.state!=="completed"||tx.status!=="completed"||!customerId(tx.customer_id)||!subscriptionId(tx.subscription_id))throw Error("subscription_not_verified");
 const sub=await api("subscriptions/"+tx.subscription_id);
 if(!matchesSubscription(sub,tx,order))throw Error("subscription_mismatch");
 if(sub.status==="canceled"){
  if(reconcile)await db(filter+"&state=eq.completed",{method:"PATCH",body:{membership_closed_at:validDate(sub.canceled_at)||new Date().toISOString()}});
  return {state:"canceled",canStart:true};
 }
 return {state:sub.status,canStart:false,canManage:true,nextBilling:validDate(sub.next_billed_at),scheduledChange:["cancel","pause","resume"].includes(sub.scheduled_change?.action)?sub.scheduled_change.action:null,changeEffectiveAt:validDate(sub.scheduled_change?.effective_at),customerId:tx.customer_id,subscriptionId:sub.id};
}
export function publicMembership(m){
 return {state:m.state,canStart:m.canStart===true,canResume:m.canResume===true,canManage:m.canManage===true,nextBilling:m.nextBilling||null,scheduledChange:m.scheduledChange||null,changeEffectiveAt:m.changeEffectiveAt||null};
}
export async function createSandboxPortal({api,membership,verifiedEmail}){
 if(!membership?.canManage||!customerId(membership.customerId)||!subscriptionId(membership.subscriptionId)||!emailOf(verifiedEmail))throw Error("portal_not_available");
 const customer=await api("customers/"+membership.customerId);
 if(customer?.id!==membership.customerId||emailOf(customer.email)!==emailOf(verifiedEmail))throw Error("customer_identity_mismatch");
 const session=await api("customers/"+membership.customerId+"/portal-sessions",{method:"POST",body:{subscription_ids:[membership.subscriptionId]}});
 if(session?.customer_id!==membership.customerId)throw Error("portal_identity_mismatch");
 const link=session.urls?.subscriptions?.find(s=>s.id===membership.subscriptionId)?.view_subscription||session.urls?.general?.overview;
 const url=portalUrl(link);
 if(!url)throw Error("portal_url_invalid");
 return url;
}
