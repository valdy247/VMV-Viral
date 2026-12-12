import {cookies} from "next/headers";
import SiteShell from "../../SiteShell";
import {config,authRequest,verifiedUser,PROJECT_URL,COOKIE,RECOVERY} from "../../../lib/commercial-auth.mjs";
import {paddleConfig,txnId} from "../../../lib/paddle-sandbox.mjs";
import PaddleCheckout,{PaymentReceipt} from "./PaddleCheckout";
export const dynamic="force-dynamic";
export const metadata={title:"Pago de prueba | VMV Viral",robots:{index:false,follow:false},referrer:"no-referrer"};
export default async function Page({searchParams}){
 const p=paddleConfig(),cfg=config(),q=await searchParams,c=await cookies(),token=c.get(COOKIE)?.value;
 const receipt=txnId(q?.receipt)&&!q?._ptxn;
 const transaction=receipt?q.receipt:q?._ptxn;
 let order=null;
 if(p.enabled&&cfg.enabled&&txnId(transaction)&&token&&token.length<=12000&&c.get(RECOVERY)?.value!=="1"){
 try{const u=await authRequest(cfg,"user",{token});if(u.ok&&verifiedUser(cfg,u.data)){
 const r=await fetch(PROJECT_URL+"/rest/v1/vmv_paddle_sandbox_orders?select=sku,price_cents,test_credits,state&transaction_id=eq."+transaction+"&limit=1",{headers:{apikey:cfg.key,Authorization:"Bearer "+token},cache:"no-store",redirect:"error",signal:AbortSignal.timeout(5000)});
 if(r.ok){const rows=await r.json();if(rows.length===1)order=rows[0];}
 }}catch{}
 }
 return <SiteShell><article className="doc vmv-checkout-page"><div className="eyebrow">Compra de prueba</div><h1>{receipt||order?.state==="completed"?"Tu compra":"Finaliza tu compra."}</h1>{order&&(receipt||order.state==="completed")?<PaymentReceipt order={order}/>:order?.state==="created"?<PaddleCheckout token={p.client} transaction={transaction} order={order}/>:<div className="panel"><p>El pago de prueba no está disponible o la sesión no coincide.</p><a className="cta" href="/account?tab=account">Volver a mi cuenta</a></div>}</article></SiteShell>;
}
