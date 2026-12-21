import {stagePath} from "../../../lib/studio-direct.mjs";
import {createHash} from "node:crypto";
import {after} from "next/server";
import {checkAccessToken} from "../../../lib/library-session.mjs";
import {gateway,get,list,start,advance,resume,startAudioTrial,startEdit,publicProject,addCharacter,sign,prepareDirect,approveDirect,controlDirect,upload} from "../../../lib/studio-service.mjs";
import {driveConfigured} from "../../../lib/studio-drive.mjs";
export const runtime="nodejs",dynamic="force-dynamic",maxDuration=300;
const reply=(x,status=200)=>Response.json(x,{status,headers:{"Cache-Control":"no-store"}});
const owner=req=>checkAccessToken(req)&&req.headers.get("sec-fetch-site")!=="cross-site";
const pause=ms=>new Promise(r=>setTimeout(r,ms));
async function run(id){const until=Date.now()+170000;while(Date.now()<until){let r;try{r=await advance(id);}catch{return;}if(["ready","failed","uncertain","images-review","supplement-draft","direct-draft","cancelled","direct-paused"].includes(r.data.phase))return;await pause(4000);}}
export async function GET(req){
 if(!owner(req))return reply({error:"Acceso privado requerido."},401);
 try{const p=new URL(req.url).searchParams,id=p.get("id");if(id){const r=await get("project",id);if(!r)return reply({error:"Proyecto no encontrado."},404);const d=publicProject(r);return reply({...d,files:await Promise.all(d.files.map(async f=>({...f,url:await sign(f.path,true)})))});}
 const [projects,characters,drive]=await Promise.all([list("project"),list("character"),get("drive","drive-grant")]);return reply({projects:projects.map(publicProject),characters:await Promise.all(characters.map(async c=>({id:c.id,name:c.data.name,imageUrl:await sign(c.data.path).catch(()=>null)}))),configured:Boolean(process.env.MODELSLAB_API_KEY),paidEnabled:process.env.VMV_STUDIO_ENABLE_PAID==="true",driveConfigured:driveConfigured(),driveConnected:Boolean(drive?.data?.grant)});
 }catch(e){return reply({error:e.message},503);}
}
export async function POST(req){
 if(!owner(req))return reply({error:"Acceso privado requerido."},401);
 try{
 if(req.headers.get("content-type")?.startsWith("multipart/form-data")){
  const form=await req.formData(),id=form.get("id"),i=Number(form.get("index")),f=form.get("image"),row=await get("project",id);
  if(!row?.data.p.direct||row.data.phase!=="direct-draft"||!Number.isInteger(i)||!row.data.assets[i]||!f||typeof f.arrayBuffer!=="function"||f.size>4*1024*1024)throw Error("Carga PNG inválida (máx. 4 MB por archivo desde el navegador).");
  const b=Buffer.from(await f.arrayBuffer());if(createHash("sha256").update(b).digest("hex")!==row.data.assets[i].sha256)throw Error("Imagen no coincide.");
  await upload(stagePath(id,i),b,"image/png");return reply({ok:true});
 }
 const a=await req.json();
 if(a.action==="direct-prepare")return reply(await prepareDirect(a.project));
 if(a.action==="direct-enqueue"){const r=await approveDirect(a.id,a.confirmed);after(()=>run(r.id));return reply(publicProject(r),202);}
 if(a.action==="direct-control"){const r=await controlDirect(a.id,a.operation,a.confirmed);if(a.operation==="resume")after(()=>run(r.id));return reply(publicProject(r));}
 if(a.action==="character"){const r=await addCharacter(a.id,a.name,a.image);return reply({id:r.id,name:r.data.name});}
 if(a.action==="start"){const r=await start(a.project);after(()=>run(r.id));return reply(publicProject(r),202);}
 if(a.action==="edit"){const r=await startEdit(a.id,a.confirmed);after(()=>run(r.id));return reply(publicProject(r),202);}
 if(a.action==="audio-trial"){const r=await startAudioTrial(a.id,a.confirmed);after(()=>run(r.id));return reply(publicProject(r),202);}
 if(a.action==="resume"){const r=await resume(a.id,a.confirmed);if(!["ready","failed","uncertain","images-review","supplement-draft","direct-draft","cancelled","direct-paused"].includes(r.data.phase))after(()=>run(r.id));return reply(publicProject(r),202);}
 if(a.action==="advance"){const r=await get("project",a.id);if(!r)return reply({error:"Proyecto no encontrado."},404);if(!r.data.busyUntil||r.data.busyUntil<Date.now())after(()=>run(r.id));return reply(publicProject(r),202);}
 return reply({error:"Operación inválida."},400);
 }catch(e){return reply({error:e.message},400);}
}
