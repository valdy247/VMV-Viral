import {createHmac,timingSafeEqual} from "node:crypto";
import {PROJECT_URL,SITE} from "./commercial-auth.mjs";
export const products=Object.freeze({membership:{cents:499,credits:0,recurring:true},starter:{cents:999,credits:100},creator:{cents:2499,credits:250},studio:{cents:4999,credits:500}});
export const priceId=v=>typeof v==="string"&&/^pri_[a-z0-9]{26}$/.test(v);
export const txnId=v=>typeof v==="string"&&/^txn_[a-z0-9]{26}$/.test(v);
export const uuid=v=>typeof v==="string"&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(v);
export function paddleConfig(env=process.env){
 const prices=Object.fromEntries(Object.keys(products).map(k=>[k,env["VMV_PADDLE_PRICE_"+k.toUpperCase()]]));
 const key=env.VMV_PADDLE_SANDBOX_API_KEY||"",db=env.VMV_PADDLE_SANDBOX_DB_KEY||"",secret=env.VMV_PADDLE_SANDBOX_WEBHOOK_SECRET||"",client=env.VMV_PADDLE_SANDBOX_CLIENT_TOKEN||"";
 return {enabled:env.VMV_PADDLE_SANDBOX_ENABLED==="true"&&key.startsWith("pdl_sdbx_apikey_")&&db.startsWith("sb_secret_")&&secret.length>=24&&client.startsWith("test_")&&Object.values(prices).every(priceId)&&new Set(Object.values(prices)).size===4,prices,key,db,secret,client};
}
export function verifySignature(raw,header,secret,now=Date.now()){
 if(typeof header!=="string"||header.length>4096||!secret)return false;
 const parts=header.split(";").map(p=>p.trim().split("=")),ts=parts.filter(p=>p[0]==="ts");
 if(ts.length!==1||!/^\d{10}$/.test(ts[0][1])||Math.abs(Math.floor(now/1000)-Number(ts[0][1]))>5)return false;
 const expected=createHmac("sha256",secret).update(ts[0][1]+":").update(raw).digest();
 return parts.some(([k,v])=>k==="h1"&&/^[a-f0-9]{64}$/i.test(v||"")&&timingSafeEqual(expected,Buffer.from(v,"hex")));
}
export function validCompleted(event,order){
 const d=event?.data,l=d?.details?.line_items;
 return !!(event?.event_type==="transaction.completed"&&/^evt_[a-z0-9]{26}$/.test(event.event_id||"")&&d?.status==="completed"&&d.id===order.transaction_id&&(!order.expected_customer_id||d.customer_id===order.expected_customer_id)&&d.custom_data?.vmv_sandbox_order===order.id&&d.currency_code==="USD"&&Array.isArray(l)&&l.length===1&&l[0].price_id===order.price_id&&l[0].quantity===1&&d.discount_id==null&&Array.isArray(d.items)&&d.items.length===1&&d.items[0].price?.unit_price?.amount===String(order.price_cents)&&d.items[0].price?.unit_price?.currency_code==="USD");
}
export async function readRaw(req,max=262144){
 const reader=req.body?.getReader();if(!reader)throw Error("missing_body");
 let size=0;const chunks=[];while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>max){await reader.cancel();throw Error("body_too_large");}chunks.push(Buffer.from(value));}
 return Buffer.concat(chunks);
}
export async function adminDb(c,path,{method="GET",body}={}){
 const r=await fetch(PROJECT_URL+"/rest/v1/"+path,{method,headers:{apikey:c.db,Accept:"application/json","Content-Type":"application/json",Prefer:"return=representation"},...(body?{body:JSON.stringify(body)}:{}),cache:"no-store",redirect:"error",signal:AbortSignal.timeout(4000)});
 if(!r.ok)throw Error("database_request_failed");return r.json();
}
export async function paddleApi(c,path,{method="GET",body}={}){
 const r=await fetch("https://sandbox-api.paddle.com/"+path,{method,headers:{Authorization:"Bearer "+c.key,Accept:"application/json","Content-Type":"application/json"},...(body?{body:JSON.stringify(body)}:{}),cache:"no-store",redirect:"error",signal:AbortSignal.timeout(8000)});
 if(!r.ok)throw Error("paddle_request_failed");return (await r.json()).data;
}
export const checkoutPage=SITE+"/account/paddle-checkout";
