import {after} from "next/server";
import {checkAccessToken} from "../../../../lib/library-session.mjs";
import {get,create,cas,list,start,advance,publicProject,prepareProductionPlan,approveImages,completeImages,reviseImage,courtTemplates,sign,supplementAssets,prepareSupplement,startSupplement,approveSupplement,generateCharacterReference,publishCharacterReference} from "../../../../lib/studio-service.mjs";
import {createChatService} from "../../../../lib/studio-chat.mjs";
import {createDirectorIndex,validDirectorScope} from "../../../../lib/studio-director-index.mjs";
import {searchStudioVoices} from "../../../../lib/studio-voices.mjs";
export const runtime="nodejs",dynamic="force-dynamic",maxDuration=300;
const reply=(x,status=200)=>Response.json(x,{status,headers:{"Cache-Control":"no-store"}});
const owner=req=>checkAccessToken(req)&&req.headers.get("sec-fetch-site")!=="cross-site";
const validScope=validDirectorScope;
const index=createDirectorIndex({get,create,cas});
const service=scope=>{if(!validScope(scope))throw Error("Selecciona un proyecto.");return createChatService({get,create,cas,list,start,generateCharacterReference,publishCharacterReference,scope:scope==="legacy"?null:scope});};
async function withCandidate(view){if(view.characterCandidate)try{return {...view,characterCandidate:{...view.characterCandidate,url:await sign(view.characterCandidate.path)}};}catch{}return view;}
const stopped=p=>["ready","failed","uncertain","images-review","supplement-draft"].includes(p);
async function run(id){const until=Date.now()+170000;while(Date.now()<until){let r;try{r=await advance(id);}catch{return;}if(stopped(r.data.phase))return;await new Promise(r=>setTimeout(r,4000));}}
async function preview(id){const row=await get("project",id);if(!row)throw Error("Proyecto no encontrado.");return {...publicProject(row),cast:row.data.p.cast,totalImages:row.data.p.images.length,files:await Promise.all(row.data.files.filter(f=>f.name.startsWith("Imagen_")).sort((a,b)=>a.name.localeCompare(b.name)).map(async f=>({...f,prompt:row.data.imagePrompts?.[f.name]??row.data.p.images[Number(f.name.match(/Imagen_(\d+)/)?.[1])-1],promptRecorded:Boolean(row.data.imagePrompts?.[f.name]),url:await sign(f.path)})))};}
export async function GET(req){if(!owner(req))return reply({error:"Acceso privado requerido."},401);try{const p=new URL(req.url).searchParams;if(p.get("supplements"))return reply(await supplementAssets(p.get("supplements")));if(p.get("templates")==="1")return reply(await courtTemplates());if(p.get("preview"))return reply(await preview(p.get("preview")));const scope=p.get("scope");if(scope){const view=await service(scope).load();await index.register(scope,view);return reply(await withCandidate(view));}return reply({projects:await index.projects()});}catch(e){return reply({error:e.message.slice(0,250)},503);}}
export async function POST(req){if(!owner(req))return reply({error:"Acceso privado requerido."},401);try{
 const a=await req.json();
 if(a.action==="supplement-plan")return reply(await prepareSupplement(a));
 if(a.action==="supplement-start"){const r=await startSupplement(a);if(!stopped(r.data.phase))after(()=>run(r.id));return reply(publicProject(r));}
 if(a.action==="supplement-approve"){const r=await approveSupplement(a.id,a.prompt,a.confirmed);if(!stopped(r.data.phase))after(()=>run(r.id));return reply(publicProject(r));}
 if(a.action==="voices")return reply({voices:await searchStudioVoices(a.filters)});
 if(a.action==="court-templates")return reply(await courtTemplates({generate:true,confirmed:a.confirmed}));
 if(a.action==="production-plan")return reply(await prepareProductionPlan(a.id,a.durations));
 if(a.action==="complete-images"){const r=await completeImages(a.id,a.confirmed);if(!stopped(r.data.phase))after(()=>run(r.id));return reply(publicProject(r));}
 if(a.action==="approve-images"){const r=await approveImages(a.id,a.confirmed,{audioMode:a.audioMode,audioSourceId:a.audioSourceId,productionPlan:a.productionPlan});if(!stopped(r.data.phase))after(()=>run(r.id));return reply(publicProject(r));}
 if(a.action==="revise-image"){await reviseImage(a.id,a.index,a.prompt,a.confirmed);return reply(await preview(a.id));}
 const scope=a.scope??"legacy",chat=service(scope);
 if(["message","edit","voice","retryVoices","remember","generateCharacter","attachCharacter"].includes(a.action)){const view=await chat[a.action](a);await index.register(scope,view);return reply(await withCandidate(view));}
 if(a.action==="approve"){const r=await chat.approve(a);if(r.project&&!stopped(r.project.data.phase))after(()=>run(r.project.id));await index.register(scope,r.chat);return reply({...r,project:r.project?publicProject(r.project):null});}
 return reply({error:"Operación inválida."},400);
 }catch(e){return reply({error:e.message.slice(0,250)},400);}
}
