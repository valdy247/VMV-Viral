import {after} from "next/server";
import {checkAccessToken} from "../../../../lib/library-session.mjs";
import {get,create,cas,list,start,advance,publicProject} from "../../../../lib/studio-service.mjs";
import {createChatService} from "../../../../lib/studio-chat.mjs";
export const runtime="nodejs",dynamic="force-dynamic",maxDuration=300;
const reply=(x,status=200)=>Response.json(x,{status,headers:{"Cache-Control":"no-store"}});
const owner=req=>checkAccessToken(req)&&req.headers.get("sec-fetch-site")!=="cross-site";
const chat=createChatService({get,create,cas,list,start});
async function run(id){const until=Date.now()+170000;while(Date.now()<until){let r;try{r=await advance(id);}catch{return;}if(["ready","failed","uncertain"].includes(r.data.phase))return;await new Promise(r=>setTimeout(r,4000));}}
export async function GET(req){if(!owner(req))return reply({error:"Acceso privado requerido."},401);try{return reply(await chat.load());}catch{return reply({error:"No se pudo cargar el chat."},503);}}
export async function POST(req){if(!owner(req))return reply({error:"Acceso privado requerido."},401);try{
 const a=await req.json();
 if(a.action==="message")return reply(await chat.message(a));
 if(a.action==="edit")return reply(await chat.edit(a));
 if(a.action==="remember")return reply(await chat.remember(a));
 if(a.action==="approve"){const r=await chat.approve(a);if(r.project&&!["ready","failed","uncertain"].includes(r.project.data.phase))after(()=>run(r.project.id));return reply({...r,project:r.project?publicProject(r.project):null});}
 return reply({error:"Operación inválida."},400);
 }catch(e){return reply({error:e.message.slice(0,250)},400);}
}
