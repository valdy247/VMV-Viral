import {ID,VOICES,VIDEO_MODEL,projectHash,muteMp4} from "./studio-media.mjs";
import {validateDurations,validateProductionPlan} from "./studio-production-plan.mjs";
export const DIRECT_QUEUE="gpt-direct-queue-v1";
export const DIRECT_TERMINAL=new Set(["ready","failed","uncertain","cancelled","direct-paused"]);
export const DIRECT_DRAFT="direct-draft";
export const stagePath=(id,i)=>"projects/"+id+"/direct-upload-"+String(i+1).padStart(2,"0")+".png";
export function validateDirect(a){
 if(!ID.test(a.id??"")||typeof a.title!=="string"||!a.title.trim()||a.title.length>100)throw Error("Título o ID inválido.");
 if(!Array.isArray(a.images)||a.images.length>4||a.images.some(x=>typeof x!=="object"||typeof x.label!=="string"||!x.label.trim()||x.label.length>3500||!/^[a-f0-9]{64}$/.test(x.sha256??"")))throw Error("Indica hasta cuatro imágenes PNG aprobadas con SHA-256.");
 const audioMode=a.audioMode??"generate";
 if(!["generate","none","reuse"].includes(audioMode)||audioMode==="reuse"&&(!ID.test(a.audioSourceId??"")||a.audioSourceId===a.id))throw Error("Modo de audio inválido.");
 if(!Array.isArray(a.dialogue)||a.dialogue.length>20||audioMode!=="none"&&!a.dialogue.length)throw Error("Diálogo inválido.");
 const dialogue=a.dialogue.map(x=>{
  const voice=VOICES[x.voice]??x.voice??"";
  if(typeof x.text!=="string"||!x.text.trim()||audioMode==="generate"&&!/^[a-zA-Z0-9]{15,32}$/.test(voice))throw Error("Texto o voz no válida.");
  return {voice,text:x.text,speaker:String(x.speaker??x.voice??"").slice(0,80)};
 });
 if(dialogue.reduce((n,x)=>n+x.text.length,0)>1600)throw Error("Guion demasiado largo.");
 const clips=a.clips??[];
 if(!Array.isArray(clips)||clips.length>4||(!clips.length&&!a.images.length&&audioMode==="none"))throw Error("Selecciona material para producir.");
 const images=a.images.map(x=>x.label);
 if(clips.length)validateDurations(clips.map(c=>c.duration));
 const productionPlan=clips.length?validateProductionPlan({images},clips):[];
 const p={id:a.id,title:a.title.trim(),images,dialogue,productionPlan,prompt:productionPlan.map(c=>c.prompt).join("\n\n"),audioMode,...(audioMode==="reuse"?{audioSourceId:a.audioSourceId}:{}),resolution:a.resolution==="480p"?"480p":"768p",drive:a.drive!==false,direct:true,autoEdit:false};
 return {p,assets:a.images.map(x=>({label:x.label,sha256:x.sha256})),hash:projectHash({p,assets:a.images})};
}
export function directPayload(p,clip,urls){
 if(!clip||urls.length!==clip.references.length)throw Error("Faltan referencias aprobadas.");
 // Send the exact master prompt, not a rewritten assistant prompt.
 return {model_id:VIDEO_MODEL,prompt:clip.prompt,enhance_prompt:"no",init_image:urls,duration:clip.duration,aspect_ratio:"9:16",resolution:p.resolution};
}
export async function queueAdd(id,{get,create,cas}){
 for(let i=0;i<12;i++){
  let q=await get("drive",DIRECT_QUEUE);
  if(!q){try{await create("drive",DIRECT_QUEUE,{ids:[id]});return;}catch(e){q=await get("drive",DIRECT_QUEUE);if(!q)throw e;}}
  if(q.data.ids.includes(id))return;
  if(await cas(q,{ids:[...q.data.ids,id]}))return;
 }
 throw Error("Cola ocupada; vuelve a confirmar el mismo ID.");
}
export async function queueHead({get,cas}){
 for(let i=0;i<30;i++){
  const q=await get("drive",DIRECT_QUEUE);if(!q?.data.ids.length)return null;
  const id=q.data.ids[0],job=await get("project",id);
  if(job&&!DIRECT_TERMINAL.has(job.data.phase))return id;
  if(!await cas(q,{ids:q.data.ids.slice(1)}))continue;
 }
 return null;
}

// A local remux is the fallback for fragmented MP4. No generative provider is called.
export async function muteDirectVideo(b){
 try{return muteMp4(b).bytes;}catch{
  const {mkdtemp,writeFile,readFile,rm}=await import("node:fs/promises");
  const {tmpdir}=await import("node:os"),{join}=await import("node:path"),{execFile}=await import("node:child_process"),{promisify}=await import("node:util");
  const dir=await mkdtemp(join(tmpdir(),"vmv-direct-"));
  try{const input=join(dir,"in.mp4"),out=join(dir,"out.mp4");await writeFile(input,b);
   await promisify(execFile)(process.env.VMV_FFMPEG_PATH||join(process.cwd(),"node_modules/@ffmpeg-installer/linux-x64/ffmpeg"),["-hide_banner","-loglevel","error","-i",input,"-map","0:v:0","-an","-c:v","copy","-movflags","+faststart",out],{timeout:60000});
   return await readFile(out);
  }finally{await rm(dir,{recursive:true,force:true});}
 }
}
