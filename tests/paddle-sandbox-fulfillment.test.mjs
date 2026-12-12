import {test} from "node:test";
import assert from "node:assert/strict";
import {fulfillSandboxOrder} from "../lib/paddle-sandbox-fulfillment.mjs";
const original={id:"11111111-1111-4111-8111-111111111111",transaction_id:"txn_"+"a".repeat(26),price_id:"pri_"+"b".repeat(26),price_cents:999,test_credits:100,state:"created"};
const event={event_type:"transaction.completed",event_id:"evt_"+"c".repeat(26),data:{id:original.transaction_id,status:"completed",currency_code:"USD",discount_id:null,custom_data:{vmv_sandbox_order:original.id},details:{line_items:[{price_id:original.price_id,quantity:1}]},items:[{price:{unit_price:{amount:"999",currency_code:"USD"}}}]}};
function database(initial=original,{failAfterWrite=false}={}){
 let row=initial?structuredClone(initial):null,updates=0,fail=failAfterWrite;
 const calls=[];
 async function db(path,options){
  calls.push({path,method:options?.method||"GET"});
  assert.ok(path.startsWith("vmv_paddle_sandbox_orders?"));
  if(!row||!path.includes("id=eq."+row.id)||!path.includes("transaction_id=eq."+row.transaction_id))return [];
  if(options?.method==="PATCH"){
   assert.ok(path.includes("&state=eq.created"));
   if(row.state!=="created")return [];
   assert.deepEqual(Object.keys(options.body).sort(),["completed_at","completed_event","state"]);
   row={...row,...options.body};updates++;
   if(fail){fail=false;throw Error("response lost");}
   return [structuredClone(row)];
  }
  return [structuredClone(row)];
 }
 return {db,calls,get row(){return row},get updates(){return updates}};
}
test("concurrent delivery and later replay complete one order exactly once",async()=>{
 const store=database();
 const results=await Promise.all(Array.from({length:20},()=>fulfillSandboxOrder(event,store.db)));
 assert.ok(results.every(x=>x.status===200));
 assert.equal(results.filter(x=>x.data.mode==="sandbox").length,1);
 assert.equal(results.filter(x=>x.data.duplicate).length,19);
 assert.equal(store.updates,1);
 assert.equal(store.row.state,"completed");
 assert.equal(store.row.test_credits,100);
 assert.equal((await fulfillSandboxOrder(event,store.db)).data.duplicate,true);
 assert.equal(store.updates,1);
});
test("lost response after committed update is safely retried",async()=>{
 const store=database(original,{failAfterWrite:true});
 assert.equal((await fulfillSandboxOrder(event,store.db)).status,503);
 assert.equal((await fulfillSandboxOrder(event,store.db)).data.duplicate,true);
 assert.equal(store.updates,1);
});
test("mismatched price, transaction, state and unrelated event cannot fulfill",async()=>{
 for(const modify of [e=>e.data.items[0].price.unit_price.amount="1",e=>e.data.details.line_items[0].quantity=2]){
  const changed=structuredClone(event);modify(changed);
  const store=database();assert.equal((await fulfillSandboxOrder(changed,store.db)).status,422);assert.equal(store.updates,0);
 }
 const other=structuredClone(event);other.data.id="txn_"+"d".repeat(26);
 const a=database();assert.equal((await fulfillSandboxOrder(other,a.db)).status,409);assert.equal(a.updates,0);
 const b=database({...original,state:"canceled"});assert.equal((await fulfillSandboxOrder(event,b.db)).status,409);assert.equal(b.updates,0);
 const c=database();assert.equal((await fulfillSandboxOrder({...event,event_type:"transaction.paid"},c.db)).data.ignored,true);assert.equal(c.calls.length,0);
});
