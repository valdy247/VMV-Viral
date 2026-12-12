import {test} from "node:test";
import assert from "node:assert/strict";
import {createHmac} from "node:crypto";
import {products,paddleConfig,verifySignature,validCompleted} from "../lib/paddle-sandbox.mjs";
const secret="unit-test-not-a-real-webhook-secret",now=1797090000000,ts=String(now/1000);
const order={id:"11111111-1111-4111-8111-111111111111",transaction_id:"txn_"+"a".repeat(26),price_id:"pri_"+"b".repeat(26),price_cents:999};
const evt={event_type:"transaction.completed",event_id:"evt_"+"c".repeat(26),data:{id:order.transaction_id,status:"completed",currency_code:"USD",discount_id:null,custom_data:{vmv_sandbox_order:order.id},details:{line_items:[{price_id:order.price_id,quantity:1}]},items:[{price:{unit_price:{amount:"999",currency_code:"USD"}}}]}};
test("billing disabled by default and live keys refused",()=>{
 const env={VMV_PADDLE_SANDBOX_ENABLED:"true",VMV_PADDLE_SANDBOX_API_KEY:"pdl_sdbx_apikey_test",VMV_PADDLE_SANDBOX_DB_KEY:"sb_secret_test",VMV_PADDLE_SANDBOX_WEBHOOK_SECRET:secret,VMV_PADDLE_SANDBOX_CLIENT_TOKEN:"test_token"};
 Object.keys(products).forEach((k,i)=>env["VMV_PADDLE_PRICE_"+k.toUpperCase()]="pri_"+String(i).repeat(26));
 assert.equal(paddleConfig({}).enabled,false);
 assert.equal(paddleConfig(env).enabled,true);
 assert.equal(paddleConfig({...env,VMV_PADDLE_SANDBOX_API_KEY:"pdl_live_apikey_test"}).enabled,false);
 assert.equal(paddleConfig({...env,VMV_PADDLE_SANDBOX_CLIENT_TOKEN:"live_token"}).enabled,false);
});
test("signature requires original payload and recent timestamp",()=>{
 const raw=Buffer.from(JSON.stringify(evt)),sig=createHmac("sha256",secret).update(ts+":").update(raw).digest("hex"),header="ts="+ts+";h1="+sig;
 assert.equal(verifySignature(raw,header,secret,now),true);
 assert.equal(verifySignature(Buffer.concat([raw,Buffer.from(" ")]),header,secret,now),false);
 assert.equal(verifySignature(raw,header,secret,now+6000),false);
 assert.equal(verifySignature(raw,header,"wrong",now),false);
 assert.equal(verifySignature(raw,header+";ts="+ts,secret,now),false);
});
test("only completed matching transaction may fulfill a test order",()=>{
 assert.equal(validCompleted(evt,order),true);
 for(const edit of [d=>d.status="paid",d=>d.currency_code="EUR",d=>d.custom_data.vmv_sandbox_order="wrong",d=>d.details.line_items[0].quantity=2,d=>d.items[0].price.unit_price.amount="1",d=>d.discount_id="discount",d=>d.id="other"]){
 const changed=structuredClone(evt);edit(changed.data);assert.equal(validCompleted(changed,order),false);
 }
 assert.equal(validCompleted({...evt,event_type:"transaction.paid"},order),false);
});

test("bound customer must match signed completed event",()=>{const customer="ctm_"+"e".repeat(26);const bound={...order,expected_customer_id:customer};assert.equal(validCompleted(evt,bound),false);const good=structuredClone(evt);good.data.customer_id=customer;assert.equal(validCompleted(good,bound),true);good.data.customer_id="ctm_"+"f".repeat(26);assert.equal(validCompleted(good,bound),false);});
