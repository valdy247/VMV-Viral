import {createHash} from "node:crypto";
import {createDialogueService} from "./dialogue-audio.mjs";
import {audioContext} from "./dialogue-gateway.mjs";
import {VIDEO_MODEL,validateProject,projectHash,estimate,videoPayload,plain,srt,muteMp4,ID} from "./studio-media.mjs";
import {access,driveFolder,driveFile,driveConfigured} from "./studio-drive.mjs";
import {resumePlan,resumeData} from "./studio-resume.mjs";
import {generateStudioImage,STUDIO_IMAGE_MODEL} from "./studio-image.mjs";
const DB="https://sxwxxnkjvtrscslcpudy.supabase.co/functions/v1/vmv-studio-gateway";
export const gateway=async p=>{const k=process.env.VMV_DIALOGUE_GATEWAY_KEY;if(!k)throw Error("Estudio no configurado.");const r=await fetch(DB,{method:"POST",headers:{"x-vmv-dialogue-key":k,"content-type":"application/json"},body:JSON.stringify(p),signal:AbortSignal.timeout(25000)});if(!r.ok)throw Error("Almacenamiento no disponible ("+r.status+").");return r.json();};
export const get=(kind,id)=>gateway({action:"get",kind,id}), list=kind=>gateway({action:"list",kind});
export const create=(kind,id,data)=>gateway({action:"create",kind,id,data}),cas=(row,data)=>gateway({action:"cas",kind:row.kind,id:row.id,version:row.version,data});
export async function storeGrant(grant){const r=await get("drive","drive-grant");if(r)await cas(r,{grant});else await create("drive","drive-grant",{grant});}
export async function sign(path,download=false){return (await gateway({action:"sign",path,download})).signedUrl;}
export async function upload(path,bytes,mime){const u=await gateway({action:"upload",path});const r=await fetch(u.signedUrl,{method:"PUT",headers:{"content-type":mime,"x-upsert":"true"},body:bytes,signal:AbortSignal.timeout(90000)});if(!r.ok)throw Error("No se pudo guardar el material.");return path;}
const slot=(id,name)=>"projects/"+id+"/"+name;
const audioId=id=>{const s=createHash("sha256").update("studio-audio:"+id).digest("hex").slice(0,32);return s.replace(/^(........)(....)(....)(....)(............)$/,"$1-$2-$3-$4-$5");};
function trusted(url){const u=new URL(url);if(u.protocol!=="https:"||u.username||u.password||!/(^|\.)(modelslab\.ai|modelslab\.com|modelslab\.sh|modelslab\.co|supabase\.co)$/.test(u.hostname))throw Error("URL del proveedor no reconocida.");return u;}
export async function bytes(url,max=100*1024*1024){const r=await fetch(trusted(url),{redirect:"error",signal:AbortSignal.timeout(90000)});if(!r.ok||Number(r.headers.get("content-length"))>max)throw Error("Material no disponible.");const reader=r.body.getReader();let n=0;const chunks=[];try{for(;;){const {value,done}=await reader.read();if(done)break;n+=value.length;if(n>max)throw Error("Material demasiado grande.");chunks.push(value);}}finally{await reader.cancel().catch(()=>{});}return Buffer.concat(chunks);}
async function model(path,payload){const key=process.env.MODELSLAB_API_KEY;if(!key)throw Error("Configura MODELSLAB_API_KEY.");const legacy=path.startsWith("v6/");const r=await fetch("https://modelslab.com/api/"+(legacy?path:"v7/"+path),{method:"POST",headers:{key,"content-type":"application/json"},body:JSON.stringify(legacy?{...payload,key}:payload),signal:AbortSignal.timeout(45000)});if(!r.ok)throw Error("ModelsLab HTTP "+r.status);const d=await r.json();if(["error","failed"].includes(d.status))throw Error("ModelsLab rechazó la operación.");return d;}
function result(d){const u=d.output?.[0];if(d.status==="success"&&typeof u==="string")return {url:u};if(d.id!==undefined&&/^[a-zA-Z0-9_-]{1,100}$/.test(String(d.id)))return {providerId:String(d.id)};throw Error("Respuesta de generación sin ID ni archivo.");}
const imageMime=b=>b[0]===137&&b.subarray(1,4).toString()==="PNG"?"image/png":b[0]===255&&b[1]===216?"image/jpeg":b.subarray(0,4).toString()==="RIFF"&&b.subarray(8,12).toString()==="WEBP"?"image/webp":null;
const ext=m=>({"image/png":"png","image/jpeg":"jpg","image/webp":"webp"})[m];
export async function addCharacter(id,name,raw){if(!ID.test(id)||typeof name!=="string"||!name.trim()||name.length>80||!/^data:image\/(png|jpeg|webp);base64,/.test(raw??"")||raw.length>4_000_000)throw Error("Referencia inválida (máximo 3 MB).");const b=Buffer.from(raw.split(",")[1],"base64"),mime=imageMime(b);if(!mime)throw Error("Formato inválido.");const path="characters/"+id+"/reference."+ext(mime);await upload(path,b,mime);const old=await get("character",id),data={name,path};return old?cas(old,data):create("character",id,data);}
export async function start(raw){const p=validateProject(raw);if(raw.confirmed!==true)throw Error("Confirma la producción de pago.");const h=projectHash(p),old=await get("project",p.id);if(old){if(old.data.hash!==h)throw Error("El ID ya pertenece a otra historia.");return old;}
 if(!process.env.MODELSLAB_API_KEY||process.env.VMV_STUDIO_ENABLE_PAID!=="true")throw Error("Producción desactivada hasta configurar y validar ModelsLab.");
 const refs=await Promise.all((p.referenceIds??[p.referenceId]).map(id=>get("character",id)));if(refs.some(r=>!r))throw Error("Guarda primero las referencias de personajes.");
 if(p.drive&&(!driveConfigured()||!(await get("drive","drive-grant"))?.data?.grant))throw Error("Conecta Google Drive primero o desactiva la sincronización.");
 return create("project",p.id,{p,hash:h,phase:"audio",files:[],imageIndex:0,estimate:estimate(p),audioId:audioId(p.id),references:refs.map(r=>({id:r.id,name:r.data.name,path:r.data.path}))});}
const add=(d,path,mime)=>({...d,files:[...d.files.filter(f=>f.path!==path),{path,mime,name:path.split("/").at(-1)}]});
export function publicProject(row){const {p,phase,files,estimate,error,audioDuration,driveFolderId,warning}=row.data;return {id:row.id,title:p.title,phase,files,estimate,error,audioDuration,driveFolderId,warning,resume:resumePlan(row.data)};}
export async function resume(id,confirmed){
 if(confirmed!==true)throw Error("Confirma la reanudación y el costo pendiente.");
 const row=await get("project",id);if(!row)throw Error("Proyecto no encontrado.");
 const plan=resumePlan(row.data);if(!plan?.allowed)throw Error(plan?.reason||"Este proyecto no puede reanudarse.");
 if(plan.remainingUsd>0&&process.env.VMV_STUDIO_ENABLE_PAID!=="true")throw Error("Producción de pago desactivada.");
 // Verify the previously stored MP3 before reactivation; no ElevenLabs call.
 const audio=row.data.files.find(f=>f.name==="Dialogo_ElevenLabs.mp3");
 if(!(await bytes(await sign(audio.path),5e6)).length)throw Error("MP3 no disponible.");
 const r=await cas(row,resumeData(row.data,plan));if(!r)throw Error("El proyecto cambió. Actualiza antes de reanudar.");
 return r;
}
export async function advance(id,{schedule=fn=>setImmediate(fn)}={}){
 let row=await get("project",id);if(!row)throw Error("Historia no encontrada.");let d=row.data,p=d.p;
 if(["ready","failed","uncertain"].includes(d.phase))return row;
 if(d.busyUntil>Date.now())return row;
 if(d.submitting){return await cas(row,{...d,phase:"uncertain",error:"Envío anterior sin confirmación; no se repite automáticamente.",busyUntil:0})||row;}
 // Compare-and-swap prevents simultaneous spend, including calls from separate clients.
 const paid=d.phase==="image-start"||d.phase==="video-start";
 let submitted=false;
 row=await cas(row,{...d,busyUntil:Date.now()+180000,submitting:paid});if(!row)return get("project",id);d=row.data;
 const done=async(next)=>await cas(row,{...next,busyUntil:0,submitting:false})||get("project",id);
 try{
  if(d.phase==="audio"){
   let renderTask;const service=createDialogueService({schedule:fn=>{renderTask=fn();}}),a=await service("vmv_get_audio",{id:d.audioId},audioContext);
   if(a.error){const r=await service("vmv_generate_dialogue",{confirmed:true,title:p.title,requestId:d.audioId,language:"es",dialogue:p.dialogue},audioContext);if(r.error)throw Error(r.error);if(renderTask)await renderTask;return done(d);}
   if(a.state==="working")return done(d);if(a.state!=="ready")throw Error("Audio "+a.state+"; no se vuelve a generar.");
   const path=slot(id,"Dialogo_ElevenLabs.mp3");await upload(path,await bytes(a.audioUrl,5e6),"audio/mpeg");d=add(d,path,"audio/mpeg");
   const texts=[["Guion.txt",p.dialogue.map(x=>plain(x.text)).join("\n")],["Prompt_video.txt",p.prompt],["Prompts_imagenes.txt",p.images.join("\n\n")]];
   const captions=srt(p.dialogue,a.segments,a.durationSeconds);if(captions)texts.push(["Subtitulos.srt",captions]);
   for(const [name,content] of texts){const path=slot(id,name);await upload(path,Buffer.from(content),"text/plain");d=add(d,path,"text/plain");}
   return done({...d,audioDuration:a.durationSeconds,phase:"image-start"});
  }
  if(d.phase==="image-start"){
   if(!process.env.VERCEL_OIDC_TOKEN&&!process.env.AI_GATEWAY_API_KEY)throw Error("AI Gateway no configurado.");
   const refs=d.references??[(await get("character",p.referenceId)).data];
   const sources=refs.map(r=>({path:r.path,label:"Character reference: "+r.name}));
   if(d.imageIndex>0)sources.push({path:d.files.find(f=>f.name.startsWith("Imagen_01.")).path,label:"Scene reference: preserve established location and visual continuity."});
   const references=await Promise.all(sources.map(async r=>({label:r.label,bytes:await bytes(await sign(r.path),10*1024*1024)})));
   submitted=true;
   const b=await generateStudioImage({references,prompt:p.images[d.imageIndex]});
   const mime=imageMime(b);if(mime!=="image/png")throw Error("Nano Banana 3 devolvió un archivo inválido.");
   const path=slot(id,"Imagen_"+String(d.imageIndex+1).padStart(2,"0")+".png");await upload(path,b,mime);d=add(d,path,mime);
   return done({...d,imageEngine:STUDIO_IMAGE_MODEL,url:null,providerId:null,imageIndex:d.imageIndex+1,phase:d.imageIndex+1===p.images.length?"video-start":"image-start"});
  }
  if(d.phase==="image-wait"){
   // Only fetch existing legacy jobs; never send another image request to ModelsLab.
   const r=d.url?{url:d.url}:result(await model("v6/images/fetch/"+d.providerId,{}));if(!r.url)return done(d);
   const b=await bytes(r.url,10*1024*1024),mime=imageMime(b);if(!mime)throw Error("ModelsLab no devolvió una imagen válida.");
   const path=slot(id,"Imagen_"+String(d.imageIndex+1).padStart(2,"0")+"."+ext(mime));await upload(path,b,mime);d=add(d,path,mime);
   return done({...d,url:null,providerId:null,imageIndex:d.imageIndex+1,phase:d.imageIndex+1===p.images.length?"video-start":"image-start"});
  }
  if(d.phase==="video-start"){
   const images=d.files.filter(f=>f.name.startsWith("Imagen_")).sort((a,b)=>a.name.localeCompare(b.name));const urls=await Promise.all(images.map(f=>sign(f.path)));
   submitted=true;const r=await model("video-fusion/image-to-video",videoPayload(p,urls));return done({...d,...result(r),phase:"video-wait"});
  }
  if(d.phase==="video-wait"){
   const r=d.url?{url:d.url}:result(await model("video-fusion/fetch/"+d.providerId,{}));if(!r.url)return done(d);
   const b=await bytes(r.url),path=slot(id,"Video_original.mp4");if(b.subarray(4,8).toString()!=="ftyp")throw Error("Video no válido.");await upload(path,b,"video/mp4");d=add(d,path,"video/mp4");
   try{const muted=muteMp4(b),m=slot(id,"Video_sin_audio.mp4");await upload(m,muted.bytes,"video/mp4");d=add(d,m,"video/mp4");}catch{d.warning="No se pudo retirar la pista de audio de este MP4; siléncialo en CapCut.";}
   return done({...d,url:null,providerId:null,phase:p.drive?"drive":"ready"});
  }
  if(d.phase==="drive"){
   const grant=(await get("drive","drive-grant"))?.data?.grant,token=await access(grant);
   const root=await driveFolder(token,"vmv-studio-root","VMV Viral");
   const folder=await driveFolder(token,"project-"+id,p.title,root.id);
   const i=d.driveIndex||0;if(i>=d.files.length)return done({...d,phase:"ready",driveFolderId:folder.id});
   const f=d.files[i];await driveFile(token,id+"-"+i,f.name,f.mime,await bytes(await sign(f.path)),folder.id);
   return done({...d,driveIndex:i+1,driveFolderId:folder.id});
  }
  throw Error("Etapa desconocida.");
 }catch(e){return done({...d,phase:submitted?"uncertain":"failed",failedStage:d.phase,error:String(e.message).slice(0,180)});}
}
