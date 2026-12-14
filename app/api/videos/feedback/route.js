import {createHmac,randomBytes,timingSafeEqual} from "node:crypto";
import {validLibrarySession} from "../../../../lib/library-session.mjs";
import {createInfluencerStore} from "../../../../lib/influencer-store.mjs";
export const dynamic="force-dynamic";
const cookie="__Secure-vmv_reviewer";
const sign=(id,secret)=>createHmac("sha256",secret).update("vmv-reviewer-v1:"+id).digest("hex");
function reviewer(req,secret){
 const raw=(req.headers.get("cookie")||"").split(";").map(v=>v.trim()).find(v=>v.startsWith(cookie+"="))?.slice(cookie.length+1);
 if(!raw||!/^[a-f0-9]{32}\.[a-f0-9]{64}$/.test(raw))return null;
 const [id,mac]=raw.split(".");
 return timingSafeEqual(Buffer.from(mac,"hex"),Buffer.from(sign(id,secret),"hex"))?id:null;
}
const reply=(data,status=200,headers={})=>Response.json(data,{status,headers:{"Cache-Control":"no-store",...headers}});
const validId=id=>typeof id==="string"&&/^[a-zA-Z0-9_-]{1,200}$/.test(id);
export async function GET(req){
 const secret=process.env.VMV_ACCESS_TOKEN;
 if(!validLibrarySession(req,secret))return reply({error:"Acceso privado requerido"},401);
 const videoId=new URL(req.url).searchParams.get("id");
 if(!validId(videoId))return reply({error:"Video inválido"},400);
 try{
  const existing=reviewer(req,secret), id=existing||randomBytes(16).toString("hex");
  const data=await createInfluencerStore().feedbackForVideo({videoId,reviewerId:id});
  return reply(data,200,!existing&&data.eligible?{"Set-Cookie":cookie+"="+id+"."+sign(id,secret)+"; Path=/api/videos/feedback; Max-Age=15552000; HttpOnly; Secure; SameSite=Strict"}:{});
 }catch{return reply({error:"Valoraciones no disponibles"},503)}
}
export async function POST(req){
 const secret=process.env.VMV_ACCESS_TOKEN;
 if(!validLibrarySession(req,secret))return reply({error:"Acceso privado requerido"},401);
 if(req.headers.get("origin")!==new URL(req.url).origin||!req.headers.get("content-type")?.startsWith("application/json"))return reply({error:"Origen inválido"},403);
 const id=reviewer(req,secret);
 if(!id)return reply({error:"Abre nuevamente la valoración"},409);
 try{
  const raw=await req.text();if(raw.length>10000)return reply({error:"Solicitud demasiado grande"},400);
  const data=JSON.parse(raw);
  if(!data||!validId(data.videoId)||![-1,0,1].includes(data.rating)||typeof data.comment!=="string"||data.comment.length>2000)return reply({error:"Valoración inválida"},400);
  const store=createInfluencerStore();
  const current=await store.feedbackForVideo({videoId:data.videoId,reviewerId:id});
  if(!current.eligible)return reply({error:"Video no disponible para valorar"},404);
  await store.saveFeedback({videoId:data.videoId,reviewerId:id,rating:data.rating,comment:data.comment,aspects:data.aspects??{}});
  return reply({saved:true});
 }catch{return reply({error:"No se pudo guardar la valoración"},503)}
}
