import {cookies} from "next/headers";
import SiteShell from "../../SiteShell";
import {config,authRequest,verifiedUser,PROJECT_URL,COOKIE,RECOVERY} from "../../../lib/commercial-auth.mjs";
import {paddleConfig,txnId} from "../../../lib/paddle-sandbox.mjs";
import PaddleCheckout from "./PaddleCheckout";
export const dynamic="force-dynamic";
export const metadata={title:"Pago de prueba | VMV Viral",robots:{index:false,follow:false},referrer:"no-referrer"};
export default async function Page({searchParams}){
 const p=paddleConfig(),cfg=config(),q=await searchParams,c=await cookies(),token=c.get(COOKIE)?.value;
 let authorized=false;
 if(p.enabled&&cfg.enabled&&txnId(q?._ptxn)&&token&&token.length<=12000&&c.get(RECOVERY)?.value!=="1"){
 try{const u=await authRequest(cfg,"user",{token});if(u.ok&&verifiedUser(cfg,u.data)){
 const r=await fetch(PROJECT_URL+"/rest/v1/vmv_paddle_sandbox_orders?select=id&transaction_id=eq."+q._ptxn+"&state=eq.created&limit=1",{headers:{apikey:cfg.key,Authorization:"Bearer "+token},cache:"no-store",redirect:"error",signal:AbortSignal.timeout(5000)});
 if(r.ok)authorized=(await r.json()).length===1;
 }}catch{}
 }
 return <SiteShell><article className="doc"><h1>Checkout Sandbox</h1>{authorized?<PaddleCheckout token={p.client}/>:<div className="panel"><p>El pago de prueba no está disponible o la sesión no coincide.</p><a href="/account">Volver a mi cuenta</a></div>}</article></SiteShell>;
}
