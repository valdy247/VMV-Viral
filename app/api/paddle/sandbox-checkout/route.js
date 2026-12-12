import {NextResponse} from "next/server";
import {config,authRequest,verifiedUser,trustedOrigin,COOKIE,RECOVERY,SITE} from "../../../../lib/commercial-auth.mjs";
import {products,paddleConfig,paddleApi,adminDb,readRaw,txnId,checkoutPage} from "../../../../lib/paddle-sandbox.mjs";
import {resolveSandboxMembership} from "../../../../lib/paddle-sandbox-membership.mjs";
import {resolveCheckoutCustomer} from "../../../../lib/paddle-sandbox-customer.mjs";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const reply=(data,status=200)=>NextResponse.json(data,{status,headers:{"Cache-Control":"no-store","Referrer-Policy":"no-referrer"}});
export async function POST(req){
 if(!trustedOrigin(req)||!req.headers.get("content-type")?.startsWith("application/json"))return reply({error:"Solicitud no permitida."},403);
 const p=paddleConfig(),cfg=config(),token=req.cookies.get(COOKIE)?.value;
 if(!p.enabled)return reply({error:"Paddle Sandbox todavía no está configurado."},503);
 if(!cfg.enabled||!token||token.length>12000||req.cookies.get(RECOVERY)?.value==="1")return reply({error:"Inicia sesión."},401);
 try{
 const u=await authRequest(cfg,"user",{token});
 if(!u.ok||!verifiedUser(cfg,u.data))return reply({error:"Inicia sesión."},401);
 let input;try{input=JSON.parse((await readRaw(req,2048)).toString("utf8"));}catch{return reply({error:"Solicitud inválida."},400);}
 const sku=input?.sku;if(typeof sku!=="string"||!Object.hasOwn(products,sku))return reply({error:"Producto inválido."},400);
 const product=products[sku],pid=p.prices[sku];
 const wallets=await adminDb(p,"vmv_customer_wallets?select=user_id&user_id=eq."+encodeURIComponent(u.data.id)+"&limit=1");
 if(wallets.length!==1)return reply({error:"Cuenta comercial no habilitada."},403);
 if(sku==="membership"){
  const membership=await resolveSandboxMembership({db:(path,options)=>adminDb(p,path,options),api:(path,options)=>paddleApi(p,path,options),userId:u.data.id,reconcile:true});
  if(membership.canResume)return reply({checkout:checkoutPage+"?_ptxn="+encodeURIComponent(membership.transactionId),mode:"sandbox"});
  if(!membership.canStart)return reply({error:"Ya existe una membresía o una compra pendiente. Consulta su estado en Mi cuenta antes de continuar."},409);
 }
 const price=await paddleApi(p,"prices/"+pid);
 if(price.id!==pid||price.status!=="active"||price.unit_price?.amount!==String(product.cents)||price.unit_price?.currency_code!=="USD"||(product.recurring?(price.billing_cycle?.interval!=="month"||price.billing_cycle?.frequency!==1):price.billing_cycle!==null))return reply({error:"El precio de Paddle no coincide con el catálogo."},503);
 const customerId=await resolveCheckoutCustomer((path,options)=>paddleApi(p,path,options),u.data.email);
 const rows=await adminDb(p,"vmv_paddle_sandbox_orders",{method:"POST",body:{user_id:u.data.id,sku,price_id:pid,price_cents:product.cents,test_credits:product.credits,expected_customer_id:customerId}});
 const order=rows[0];if(!order?.id)throw Error("order_missing");
 const txn=await paddleApi(p,"transactions",{method:"POST",body:{items:[{price_id:pid,quantity:1}],collection_mode:"automatic",currency_code:"USD",customer_id:customerId,custom_data:{vmv_sandbox_order:order.id},checkout:{url:checkoutPage}}});
 if(!txnId(txn.id)||txn.customer_id!==customerId)throw Error("invalid_transaction");
 const updated=await adminDb(p,"vmv_paddle_sandbox_orders?id=eq."+order.id+"&state=eq.created&transaction_id=is.null",{method:"PATCH",body:{transaction_id:txn.id}});
 if(updated.length!==1)throw Error("order_update_failed");
 return reply({checkout:checkoutPage+"?_ptxn="+encodeURIComponent(txn.id),mode:"sandbox"});
 }catch{return reply({error:"No se pudo preparar la compra de prueba. No se ha confirmado ningún pago."},503);}
}
