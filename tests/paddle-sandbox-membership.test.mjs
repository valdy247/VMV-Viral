import {test} from "node:test";
import assert from "node:assert/strict";
import {resolveSandboxMembership,publicMembership,createSandboxPortal,portalUrl} from "../lib/paddle-sandbox-membership.mjs";
const userId="11111111-1111-4111-8111-111111111111",id="22222222-2222-4222-8222-222222222222",tid="txn_"+"a".repeat(26),pid="pri_"+"b".repeat(26),cid="ctm_"+"c".repeat(26),sid="sub_"+"d".repeat(26);
const order={id,user_id:userId,sku:"membership",price_id:pid,price_cents:499,transaction_id:tid,state:"completed"};
const price={id:pid,unit_price:{amount:"499",currency_code:"USD"}};
const transaction={id:tid,status:"completed",customer_id:cid,subscription_id:sid,currency_code:"USD",collection_mode:"automatic",custom_data:{vmv_sandbox_order:id},items:[{price,quantity:1}]};
const sub={id:sid,customer_id:cid,currency_code:"USD",billing_cycle:{interval:"month",frequency:1},items:[{price,quantity:1}],status:"active",next_billed_at:"2027-01-12T22:00:00Z"};
function fixture(o=order,t=transaction,s=sub){
 const patches=[];const calls=[];
 async function db(path,opts){assert.ok(path.includes("user_id=eq."+userId));assert.ok(path.startsWith("vmv_paddle_sandbox_orders?"));if(opts){patches.push(opts.body);return [o];}return o?[o]:[];}
 async function api(path){calls.push(path);if(path==="transactions/"+tid)return t;if(path==="subscriptions/"+sid)return s;throw Error("unexpected");}
 return {db,api,userId,patches,calls};
}
test("active membership prevents duplicate purchase; no provider identity exposed to UI",async()=>{
 const f=fixture();const m=await resolveSandboxMembership(f);assert.equal(m.state,"active");assert.equal(m.canStart,false);assert.equal(m.canManage,true);assert.equal(publicMembership(m).customerId,undefined);assert.equal(publicMembership(m).subscriptionId,undefined);assert.equal(f.patches.length,0);
});
test("pending transaction can resume; ambiguous payment never creates another",async()=>{
 const f=fixture({...order,state:"created"},{...transaction,status:"ready"});const m=await resolveSandboxMembership(f);assert.equal(m.canResume,true);assert.equal(m.transactionId,tid);assert.equal(m.canStart,false);
 const g=fixture({...order,state:"created",transaction_id:null});assert.equal((await resolveSandboxMembership(g)).canStart,false);assert.equal(g.calls.length,0);
 const h=fixture({...order,state:"created"},{...transaction,status:"completed"});assert.equal((await resolveSandboxMembership(h)).canResume,false);
});
test("only verified provider cancellation unlocks membership, preserving paid order",async()=>{
 const f=fixture(order,transaction,{...sub,status:"canceled",canceled_at:"2027-01-12T22:00:00Z"});
 assert.equal((await resolveSandboxMembership(f)).canStart,true);assert.equal(f.patches.length,0);
 assert.equal((await resolveSandboxMembership({...f,reconcile:true})).canStart,true);assert.deepEqual(f.patches,[{membership_closed_at:"2027-01-12T22:00:00Z"}]);
 const g=fixture(order,transaction,{...sub,scheduled_change:{action:"cancel",effective_at:"2027-01-12T22:00:00Z"}});assert.equal((await resolveSandboxMembership({...g,reconcile:true})).canStart,false);assert.equal(g.patches.length,0);
 const h=fixture({...order,state:"created"},{...transaction,status:"canceled"});assert.equal((await resolveSandboxMembership({...h,reconcile:true})).canStart,true);assert.deepEqual(h.patches,[{state:"canceled"}]);
});
test("wrong order or provider identity fails closed",async()=>{
 await assert.rejects(resolveSandboxMembership(fixture({...order,user_id:id})));
 await assert.rejects(resolveSandboxMembership(fixture(order,{...transaction,custom_data:{vmv_sandbox_order:userId}})));
 await assert.rejects(resolveSandboxMembership(fixture(order,transaction,{...sub,customer_id:"ctm_"+"e".repeat(26)})));
});
test("portal requires the verified email and exact sandbox host",async()=>{
 const membership={canManage:true,customerId:cid,subscriptionId:sid};
 const url="https://sandbox-customer-portal.paddle.com/cpl_test?token=test";
 let created=0;
 const api=async(path,opts)=>{if(!opts)return {id:cid,email:"owner@example.test"};created++;assert.deepEqual(opts.body.subscription_ids,[sid]);return {customer_id:cid,urls:{general:{overview:url}}};};
 await assert.rejects(createSandboxPortal({api,membership,verifiedEmail:"other@example.test"}));assert.equal(created,0);
 assert.equal(await createSandboxPortal({api,membership,verifiedEmail:"OWNER@example.test"}),url);assert.equal(created,1);
 for(const invalid of ["https://customer-portal.paddle.com/?token=x","https://sandbox-customer-portal.paddle.com.evil.test/?token=x","http://sandbox-customer-portal.paddle.com/?token=x","https://evil.test/?token=x"])assert.equal(portalUrl(invalid),null);
});
