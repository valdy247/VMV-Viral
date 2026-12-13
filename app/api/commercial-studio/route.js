import {NextResponse} from "next/server";
import {PROJECT_URL} from "../../../lib/commercial-auth.mjs";
import {cinemaAvailableFor,commercialVideoSession,isCommercialAdmin} from "../../../lib/commercial-video.mjs";
import {workerConfig} from "../../../lib/commercial-worker.mjs";
import {paddleConfig,adminDb} from "../../../lib/paddle-sandbox.mjs";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const reply=(data,status=200)=>NextResponse.json(data,{status,headers:{"Cache-Control":"no-store","Referrer-Policy":"no-referrer"}});
export async function GET(req){
 try{
 const session=await commercialVideoSession(req);
 if(!session)return reply({error:"Inicia sesión para continuar."},401);
 async function read(path){const r=await fetch(PROJECT_URL+"/rest/v1/"+path,{headers:{apikey:session.key,Authorization:"Bearer "+session.token,Accept:"application/json"},cache:"no-store",redirect:"error",signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error("catalog_unavailable");return r.json();}
 const [wallets,packages,catalog,jobs]=await Promise.all([
 read("vmv_customer_wallets?select=available,reserved&limit=1"),
 read("vmv_credit_packages?select=code,credits,price_cents,purchase_enabled&order=credits.asc"),
 read("vmv_video_catalog?select=code,label,duration_seconds,credit_cost,generation_enabled&order=credit_cost.asc"),
 read("vmv_customer_video_jobs?select=id,title,style,credit_cost,state,created_at&order=created_at.desc&limit=100")
 ]);
 if(!wallets.length)return reply({error:"Tu cuenta comercial todavía no está habilitada."},403);
 const paddle=paddleConfig(),sandboxEnabled=paddle.enabled;
 let sandboxOrders=sandboxEnabled?await read("vmv_paddle_sandbox_orders?select=id,sku,price_cents,test_credits,state,created_at&order=created_at.desc&limit=50"):[];
 if(sandboxEnabled){
 const statuses=await adminDb(paddle,"rpc/vmv_sandbox_order_refund_status",{method:"POST",body:{p_user_id:session.userId}});
 if(!Array.isArray(statuses))throw Error("refund_status_unavailable");
 const byOrder=new Map(statuses.map(s=>[s.order_id,s.refund_status]));
 sandboxOrders=sandboxOrders.map(o=>({...o,refund_status:byOrder.get(o.id)||"none"}));
 }
 return reply({wallet:wallets[0],packages,catalog,jobs,sandboxEnabled,sandboxOrders,cinemaAvailable:cinemaAvailableFor(workerConfig(),session.userId),storyboardEnabled:process.env.VMV_COMMERCIAL_CINEMA_STORY_ENABLED==="true",isAdmin:isCommercialAdmin(session.userId)});
 }catch{return reply({error:"No pudimos cargar el saldo y el catálogo. Inténtalo nuevamente."},503);}
}
