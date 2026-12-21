import {validateDirect,directPayload,stagePath,queueAdd,queueHead,DIRECT_DRAFT,DIRECT_TERMINAL,muteDirectVideo} from "./studio-direct.mjs";
import {assertReferences} from "./studio-cast-readiness.mjs";
import {revisionSources,revisionStatus} from "./studio-image-revision.mjs";
import {voiceProblems} from "./studio-voices.mjs";
import {planProduction,validateProductionPlan} from "./studio-production-plan.mjs";
import {validateSupplement,supplementPayload,supplementEstimate,planSupplement} from "./studio-supplements.mjs";
import {COURT_TEMPLATE_ID,COURT_VIEWS} from "./studio-court.mjs";
import {captionFiles} from "./studio-captions.mjs";
import {planScenes,sceneVideoPayload,reviewSceneClip,normalizeSceneTiming,renderScenes,silentScene} from "./studio-scenes.mjs";
import {AUTO_EDIT_FILE,AUTO_SOURCE,REGEN_FILE,repairEligible,beginRepair,finishRepair,planAutonomousRepair,autonomousPayload,combineRepairSources} from "./studio-autonomy.mjs";
import {createHash} from "node:crypto";
import {createDialogueService} from "./dialogue-audio.mjs";
import {audioContext} from "./dialogue-gateway.mjs";
import {VIDEO_MODEL,validateProject,projectHash,estimate,videoPayload,plain,srt,muteMp4,ID,reusableAudio} from "./studio-media.mjs";
import {access,driveFolder,driveFile,driveConfigured} from "./studio-drive.mjs";
import {resumePlan,resumeData} from "./studio-resume.mjs";
import {generateStudioImage,STUDIO_IMAGE_MODEL,imagePrompt} from "./studio-image.mjs";
import {trustedMediaURL,providerResult} from "./studio-provider.mjs";
import {trialEligibility,trialFiles,audioTrialPayload} from "./studio-audio-trial.mjs";
import {audioTurns,renderEdit,EDIT_FILE,REPORT_FILE} from "./studio-editor.mjs";
import {planSmartEdit,diagnoseSmartPlan,repairSmartTurn,MAX_EDIT_REPAIRS,reviewSmartEdit} from "./studio-smart-editor.mjs";
import {loadOutro,appendOutro,OUTRO_FILE} from "./studio-outro.mjs";
const DB="https://vmv-storage.vmv-valdy.workers.dev/studio";
export const gateway=async p=>{const k=process.env.VMV_DIALOGUE_GATEWAY_KEY;if(!k)throw Error("Estudio no configurado.");const r=await fetch(DB,{method:"POST",headers:{"x-vmv-dialogue-key":k,"content-type":"application/json"},body:JSON.stringify(p),signal:AbortSignal.timeout(25000)});if(!r.ok)throw Error("Almacenamiento no disponible ("+r.status+").");return r.json();};
export const get=(kind,id)=>gateway({action:"get",kind,id}), list=kind=>gateway({action:"list",kind});
export const create=(kind,id,data)=>gateway({action:"create",kind,id,data}),cas=(row,data)=>gateway({action:"cas",kind:row.kind,id:row.id,version:row.version,data});
export async function storeGrant(grant){const r=await get("drive","drive-grant");if(r)await cas(r,{grant});else await create("drive","drive-grant",{grant});}
export async function sign(path,download=false){return (await gateway({action:"sign",path,download})).signedUrl;}
export async function upload(path,bytes,mime){const u=await gateway({action:"upload",path});const r=await fetch(u.signedUrl,{method:"PUT",headers:{"content-type":mime,"x-upsert":"true"},body:bytes,signal:AbortSignal.timeout(90000)});if(!r.ok)throw Error("No se pudo guardar el material.");return path;}
const slot=(id,name)=>"projects/"+id+"/"+name;
const audioId=id=>{const s=createHash("sha256").update("studio-audio:"+id).digest("hex").slice(0,32);return s.replace(/^(........)(....)(....)(....)(............)$/,"$1-$2-$3-$4-$5");};
export async function bytes(url,max=100*1024*1024){const r=await fetch(trustedMediaURL(url),{redirect:"error",signal:AbortSignal.timeout(90000)});if(!r.ok||Number(r.headers.get("content-length"))>max)throw Error("Material no disponible.");const reader=r.body.getReader();let n=0;const chunks=[];try{for(;;){const {value,done}=await reader.read();if(done)break;n+=value.length;if(n>max)throw Error("Material demasiado grande.");chunks.push(value);}}finally{await reader.cancel().catch(()=>{});}return Buffer.concat(chunks);}
async function model(path,payload){const key=process.env.MODELSLAB_API_KEY;if(!key)throw Error("Configura MODELSLAB_API_KEY.");const legacy=path.startsWith("v6/");const r=await fetch("https://modelslab.com/api/"+(legacy?path:"v7/"+path),{method:"POST",headers:{key,"content-type":"application/json"},body:JSON.stringify(legacy?{...payload,key}:payload),signal:AbortSignal.timeout(45000)});if(!r.ok)throw Error("ModelsLab HTTP "+r.status);const d=await r.json();if(["error","failed"].includes(d.status))throw Error("ModelsLab rechazó la operación.");return d;}
const bytesForFile=async(d,name)=>{const f=d.files.find(x=>x.name===name);if(!f)throw Error("Falta "+name);return bytes(await sign(f.path));};
const imageMime=b=>b[0]===137&&b.subarray(1,4).toString()==="PNG"?"image/png":b[0]===255&&b[1]===216?"image/jpeg":b.subarray(0,4).toString()==="RIFF"&&b.subarray(8,12).toString()==="WEBP"?"image/webp":null;
const ext=m=>({"image/png":"png","image/jpeg":"jpg","image/webp":"webp"})[m];
export async function addCharacter(id,name,raw){if(!ID.test(id)||typeof name!=="string"||!name.trim()||name.length>80||!/^data:image\/(png|jpeg|webp);base64,/.test(raw??"")||raw.length>4_000_000)throw Error("Referencia inválida (máximo 3 MB).");const b=Buffer.from(raw.split(",")[1],"base64"),mime=imageMime(b);if(!mime)throw Error("Formato inválido.");const path="characters/"+id+"/reference."+ext(mime);await upload(path,b,mime);const old=await get("character",id),data={name,path};return old?cas(old,data):create("character",id,data);}
export async function generateCharacterReference({id,name,description,styleIds}){
 if(process.env.VMV_STUDIO_ENABLE_PAID!=="true")throw Error("Generación de pago desactivada.");
 if(!ID.test(id)||typeof description!=="string"||!description.trim()||description.length>450||!Array.isArray(styleIds)||styleIds.length<1||styleIds.length>3||new Set(styleIds).size!==styleIds.length||styleIds.some(v=>!ID.test(v)))throw Error("Selecciona entre una y tres referencias de estilo y describe al personaje.");
 const rows=await Promise.all(styleIds.map(v=>get("character",v)));if(rows.some(r=>!r))throw Error("Una referencia de estilo ya no existe.");
 if(await get("character",id))throw Error("El personaje ya existe; no se sobrescribirá.");
 const references=await Promise.all(rows.map(async r=>({label:"STYLE ONLY, do not reproduce identity: "+r.data.name,bytes:await bytes(await sign(r.data.path),10*1024*1024)})));
 const b=await generateStudioImage({references,characterMode:true,prompt:"Design an original character named "+name+". Approved design: "+description+". Make the face, hair, wardrobe and identifying details visibly distinct from every supplied style reference. Match their 2D cartoon style and anatomy."});
 if(imageMime(b)!=="image/png")throw Error("No se recibió una imagen PNG válida.");
 const path="characters/"+id+"/reference.png";await upload(path,b,"image/png");return {id,name,description,path};
}
export async function publishCharacterReference(candidate){
 const {id,name,description,path}=candidate;
 if(!ID.test(id)||path!=="characters/"+id+"/reference.png")throw Error("Referencia no válida.");
 const old=await get("character",id);
 if(old){if(old.data.path!==path||old.data.name!==name)throw Error("El identificador ya pertenece a otro personaje.");return old;}
 return create("character",id,{name,path,description});
}
export async function start(raw){const p=validateProject({...raw,sceneMode:raw.holdImages!==true&&raw.format!=="court"&&raw.sceneMode===true});if(raw.confirmed!==true)throw Error("Confirma la producción de pago.");const h=projectHash(p),old=await get("project",p.id);if(old){if(old.data.hash!==h&&old.data.hash!==projectHash(validateProject({...raw,sceneMode:false}))&&old.data.hash!==projectHash(validateProject({...raw,sceneMode:true})))throw Error("El ID ya pertenece a otra historia.");return old;}
 if(p.sceneMode&&p.dialogue.length>12)throw Error("El motor por escenas admite hasta 12 intervenciones por historia.");
 if(!process.env.MODELSLAB_API_KEY||process.env.VMV_STUDIO_ENABLE_PAID!=="true")throw Error("Producción desactivada hasta configurar y validar ModelsLab.");
 const refs=await Promise.all((p.referenceIds??[p.referenceId]).map(id=>get("character",id)));if(refs.some(r=>!r))throw Error("Guarda primero las referencias de personajes.");
 assertReferences(p.cast,p.referenceIds??[p.referenceId],refs);
 if(p.drive&&(!driveConfigured()||!(await get("drive","drive-grant"))?.data?.grant))throw Error("Conecta Google Drive primero o desactiva la sincronización.");
 if(p.audioMode==="reuse"){const source=await get("project",p.audioSourceId);reusableAudio(p,source?.data);}
 if(p.format==="court"&&(await get("drive",COURT_TEMPLATE_ID))?.data?.files?.length!==4)throw Error("Crea primero las cuatro vistas base del juzgado.");
 return create("project",p.id,{p,hash:h,phase:p.holdImages?"image-start":"audio",autonomy:null,...(p.sceneMode?{scenePilot:{status:"planning",index:0,step:"plan",videoRetries:0}}:{}),files:[],imageIndex:0,estimate:estimate(p),audioId:audioId(p.id),references:refs.map(r=>({id:r.id,name:r.data.name,path:r.data.path}))});}
// GPT Directo: staged assets are copied into approved immutable project files before spending.
const directDeps={get,create,cas};
export const directQueueHead=()=>queueHead(directDeps);
export async function prepareDirect(raw){
 const spec=validateDirect(raw);let row=await get("project",spec.p.id);
 if(row&&(!row.data.p.direct||row.data.hash!==spec.hash))throw Error("El ID corresponde a otra producción.");
 if(!row)row=await create("project",spec.p.id,{...spec,phase:DIRECT_DRAFT,files:[],imagesApproved:true,autoEditSuppressed:true,audioId:audioId(spec.p.id),estimate:{estimateOnly:true,imagesUsd:0,videoUsd:spec.p.productionPlan.reduce((n,c)=>n+c.duration,0)/15*(spec.p.resolution==="480p"?.9:1.44),audioReserveUsd:spec.p.audioMode==="generate"?.6:0}});
 const uploads=row.data.phase===DIRECT_DRAFT?await Promise.all(spec.assets.map(async (x,i)=>({index:i,label:x.label,url:(await gateway({action:"upload",path:stagePath(row.id,i)})).signedUrl}))):[];
 return {...publicProject(row),uploads};
}
export async function approveDirect(id,confirmed){
 if(confirmed!==true)throw Error("Confirma los costos de producción.");
 let row=await get("project",id);if(!row?.data.p.direct)throw Error("Proyecto GPT Directo no encontrado.");
 let d=row.data,p=d.p;if(DIRECT_TERMINAL.has(d.phase))return row;
 if(d.phase===DIRECT_DRAFT){
  if((p.productionPlan.length||p.audioMode==="generate")&&process.env.VMV_STUDIO_ENABLE_PAID!=="true")throw Error("Producción de pago desactivada.");
  if(p.productionPlan.length&&!process.env.MODELSLAB_API_KEY)throw Error("ModelsLab no configurado.");
  if(p.drive&&(!driveConfigured()||!(await get("drive","drive-grant"))?.data?.grant))throw Error("Conecta Google Drive.");
  if(p.audioMode==="reuse")reusableAudio(p,(await get("project",p.audioSourceId))?.data);
  for(let i=0;i<d.assets.length;i++){
   const b=await bytes(await sign(stagePath(id,i)),10*1024*1024);
   if(imageMime(b)!=="image/png"||createHash("sha256").update(b).digest("hex")!==d.assets[i].sha256)throw Error("La imagen "+(i+1)+" no coincide con el PNG aprobado.");
   const path=slot(id,"Imagen_"+String(i+1).padStart(2,"0")+".png");await upload(path,b,"image/png");d=add(d,path,"image/png");
  }
  row=await cas(row,{...d,phase:"audio",directStarted:false})||await get("project",id);
 }
 await queueAdd(id,directDeps);
 return row;
}
export async function controlDirect(id,action,confirmed){
 if(confirmed!==true)throw Error("Confirma la operación.");
 const row=await get("project",id),d=row?.data;
 if(!d?.p.direct)throw Error("Proyecto GPT Directo no encontrado.");
 if(action==="cancel"||action==="pause"){
  if(d.directStarted||d.phase!=="audio"&&d.phase!==DIRECT_DRAFT)throw Error("Solo se cancela antes de comenzar; no se interrumpe una solicitud pagada.");
  return await cas(row,{...d,phase:action==="pause"?"direct-paused":"cancelled",error:null})||await get("project",id);
 }
 if(action==="resume"){
  if(d.phase==="direct-paused"){const r=await cas(row,{...d,phase:"audio",directStarted:false});if(!r)throw Error("El proyecto cambió.");await queueAdd(id,directDeps);return r;}
  if(d.phase!=="failed"||!["drive","video-wait","video-start","audio"].includes(d.failedStage)||d.failedStage==="video-wait"&&!d.providerId&&!d.url)throw Error("No se puede reanudar con seguridad; revisa el envío anterior.");
  if(d.failedStage==="audio")throw Error("Comprueba el audio existente antes de reintentar; no se repetirá automáticamente.");
  const r=await cas(row,{...d,phase:d.failedStage,error:null,directStarted:false,busyUntil:0,submitting:false});if(!r)throw Error("El proyecto cambió.");
  await queueAdd(id,directDeps);return r;
 }
 throw Error("Operación inválida.");
}
const add=(d,path,mime)=>({...d,files:[...d.files.filter(f=>f.path!==path),{path,mime,name:path.split("/").at(-1)}]});
const autonomyReport=d=>d.autonomy?{status:d.autonomy.status,decision:d.autonomy.decision,attempts:d.autonomy.attempts?.map(({index,type,state})=>({index,type,state})),error:d.autonomy.error,selected:d.autonomy.selected,candidateReview:d.autonomy.candidateReview}:null;
export function canRetryEdit(edit){
 return Boolean(edit?.status==="needs-review"&&!edit.plan&&!edit.engine&&(edit.attempts??1)<2&&/JSON|Análisis estructurado inválido|Toma no fiable|ajuste de velocidad|Turno inválido|Duración incoherente|toma hablada/i.test(edit.error??""));
}
export function publicProject(row){const {p,phase,files,estimate,error,audioDuration,driveFolderId,warning}=row.data;return {id:row.id,title:p.title,phase:p.direct&&phase==="audio"&&!row.data.directStarted?"queued":phase,direct:!!p.direct,directStarted:!!row.data.directStarted,files,estimate,error,audioDuration,imageRevision:revisionStatus(row.data),format:p.format,productionPlan:p.productionPlan,parentProjectId:p.parentProjectId,clipDuration:p.duration,supplement:p.format==="supplement",audioMode:p.audioMode??"generate",audioSourceId:p.audioSourceId,driveFolderId,warning,autonomy:row.data.autonomy?{status:row.data.autonomy.status,mode:row.data.autonomy.decision?.mode,reason:row.data.autonomy.decision?.reason,error:row.data.autonomy.error,attempts:row.data.autonomy.attempts?.length??0,selected:row.data.autonomy.selected}:null,resume:p.direct||row.data.scenePilot?null:resumePlan(row.data),scenePilot:row.data.scenePilot?{status:row.data.scenePilot.status,index:row.data.scenePilot.index,step:row.data.scenePilot.step,scenes:row.data.scenePilot.scenes?.length??0}:null,trial:row.data.trial?{status:row.data.trial.status,error:row.data.trial.error}:null,trialOption:trialEligibility(row.data),edit:row.data.edit?{status:row.data.edit.status,error:row.data.edit.error,review:row.data.edit.review,coverage:row.data.edit.plan?.speakingCoverage,outro:row.data.edit.outro,outroError:row.data.edit.outroError,repairs:row.data.edit.repairs??0,issue:row.data.edit.issue}:null,editAvailable:!p.direct&&!row.data.scenePilot&&row.data.phase==="ready"&&(!row.data.edit||canRetryEdit(row.data.edit)||(row.data.files.some(f=>f.name===EDIT_FILE)&&!row.data.files.some(f=>f.name===OUTRO_FILE)))&&row.data.files.some(f=>f.name==="Subtitulos.srt")&&row.data.files.some(f=>f.name==="Video_original.mp4")};}
export async function resume(id,confirmed){
 if(confirmed!==true)throw Error("Confirma la reanudación y el costo pendiente.");
 const row=await get("project",id);if(!row)throw Error("Proyecto no encontrado.");
 if(row.data.p.direct)throw Error("Usa Reanudar GPT Directo.");const plan=resumePlan(row.data);if(!plan?.allowed)throw Error(plan?.reason||"Este proyecto no puede reanudarse.");
 if(plan.remainingUsd>0&&process.env.VMV_STUDIO_ENABLE_PAID!=="true")throw Error("Producción de pago desactivada.");
 // Verify the previously stored MP3 before reactivation; no ElevenLabs call.
 const audio=row.data.files.find(f=>f.name==="Dialogo_ElevenLabs.mp3");
 if(!(await bytes(await sign(audio.path),5e6)).length)throw Error("MP3 no disponible.");
 const r=await cas(row,resumeData(row.data,plan));if(!r)throw Error("El proyecto cambió. Actualiza antes de reanudar.");
 return r;
}
export async function startAudioTrial(id,confirmed){
 if(confirmed!==true)throw Error("Confirma la prueba de video.");
 const row=await get("project",id);if(!row)throw Error("Proyecto no encontrado.");
 if(row.data.p.direct)throw Error("GPT Directo no utiliza audio de referencia.");const option=trialEligibility(row.data);if(!option?.allowed)throw Error("No hay una prueba disponible para este proyecto.");
 if(option.cost>0&&(!process.env.MODELSLAB_API_KEY||process.env.VMV_STUDIO_ENABLE_PAID!=="true"))throw Error("Producción de pago desactivada.");
 const trial=option.continue?{...row.data.trial,status:"running",error:null}:{status:"running",startedAt:new Date().toISOString(),driveIndex:0};
 const next=await cas(row,{...row.data,phase:option.continue?trial.resumePhase:"trial-start",trial,busyUntil:0,submitting:false});if(!next)throw Error("El proyecto cambió. Actualízalo.");
 return next;
}
export async function startEdit(id,confirmed){
 if(confirmed!==true)throw Error("Confirma el análisis experimental.");
 const row=await get("project",id);if(!row)throw Error("Proyecto no encontrado.");
 if(!publicProject(row).editAvailable)throw Error("No hay una edición disponible para este proyecto.");
 if(row.data.files.some(f=>f.name===EDIT_FILE)&&!row.data.files.some(f=>f.name===OUTRO_FILE)){
  const next=await cas(row,{...row.data,phase:"edit-outro",edit:{...row.data.edit,status:"appending",outroOnly:true,outroError:null,driveIndex:0},busyUntil:0,submitting:false});
  if(!next)throw Error("El proyecto cambió. Actualiza.");return next;
 }
 if(process.env.VMV_STUDIO_ENABLE_PAID!=="true")throw Error("Análisis de pago desactivado.");
 const next=await cas(row,{...row.data,phase:"edit-analyze",activeSource:null,sourceDuration:row.data.sourceDuration??15,autonomy:row.data.autonomy?.status==="idle"?{...row.data.autonomy,status:"disabled"}:row.data.autonomy,edit:{status:"analyzing",engine:"smart-frames-v2",repairs:0,attempts:row.data.edit?(row.data.edit.attempts??1)+1:1},busyUntil:0,submitting:false});
 if(!next)throw Error("El proyecto cambió. Actualiza.");return next;
}
async function supplementParent(id){
 if(!ID.test(id??""))throw Error("Proyecto inválido.");
 const row=await get("project",id);if(!row||row.data.p.parentProjectId||row.data.phase!=="ready")throw Error("Selecciona un proyecto original terminado.");
 return row;
}
async function supplementReferences(parent,selected){
 const result=[];
 for(const ref of selected){
  const row=ref.projectId===parent.id?parent:await get("project",ref.projectId);
  if(!row||(row.id!==parent.id&&row.data.p.parentProjectId!==parent.id))throw Error("La imagen no pertenece al proyecto.");
  const file=row.data.files.find(f=>f.name===ref.name&&f.mime?.startsWith("image/"));
  if(!file)throw Error("La imagen seleccionada no existe.");
  result.push({...file,projectId:row.id});
 }
 return result;
}
export async function supplementAssets(id){
 const parent=await supplementParent(id),children=(await Promise.all((parent.data.supplementIds??[]).map(i=>get("project",i)))).filter(Boolean);
 const rows=[parent,...children.filter(r=>["ready","images-review"].includes(r.data.phase))];
 const images=[];
 for(const row of rows)for(const f of row.data.files.filter(f=>f.mime?.startsWith("image/")))images.push({projectId:row.id,name:f.name,url:await sign(f.path),label:row.id===id?f.name:row.data.p.title+" · "+f.name});
 const jobs=await Promise.all(children.map(async r=>({...publicProject(r),prompt:r.data.p.prompt,files:await Promise.all(r.data.files.filter(f=>f.mime?.startsWith("image/")||f.name==="Video_sin_audio.mp4"||f.name==="Video_original.mp4").map(async f=>({...f,url:await sign(f.path,f.mime==="video/mp4")})))})));
 return {id,parentTitle:parent.data.p.title,images,jobs};
}
export async function prepareSupplement(a){
 const parent=await supplementParent(a.parentId);
 if(!Array.isArray(a.selected)||a.selected.length<1||a.selected.length>4)throw Error("Selecciona 1–4 imágenes.");
 const refs=await supplementReferences(parent,a.selected);
 return planSupplement({parent:parent.data.p,request:a.request,duration:a.duration,imageMode:a.imageMode,selected:refs.map(f=>f.name),references:await Promise.all(refs.map(async f=>({name:f.name,bytes:await bytes(await sign(f.path),10*1024*1024)})))});
}
async function registerSupplement(parentId,id){
 for(let i=0;i<6;i++){
  const row=await supplementParent(parentId),ids=row.data.supplementIds??[];
  if(ids.includes(id))return;
  if(await cas(row,{...row.data,supplementIds:[...ids,id]}))return;
 }
 throw Error("No se pudo asociar la toma al proyecto.");
}
export async function startSupplement(a){
 if(a.confirmed!==true||process.env.VMV_STUDIO_ENABLE_PAID!=="true"||!process.env.MODELSLAB_API_KEY)throw Error("Confirma la generación de pago.");
 const spec=validateSupplement(a),parent=await supplementParent(spec.parentId),refs=await supplementReferences(parent,spec.selected);
 const hash=projectHash(spec),existing=await get("project",spec.id);
 const activate=async row=>{await registerSupplement(parent.id,spec.id);if(row.data.phase!=="supplement-draft")return row;return await cas(row,{...row.data,phase:row.data.p.holdImages?"image-start":"video-start"})||await get("project",row.id);};
 if(existing){if(existing.data.hash!==hash)throw Error("El ID ya se está usando en otra toma.");return activate(existing);}
 const newImage=spec.imageMode!=="existing",p={id:spec.id,title:spec.title,parentProjectId:parent.id,parentTitle:parent.data.p.title,format:"supplement",duration:spec.duration,images:newImage?[spec.imagePrompt]:refs.map(r=>r.name),prompt:spec.prompt,dialogue:[],resolution:parent.data.p.resolution??"768p",drive:parent.data.p.drive===true,audioMode:"none",holdImages:newImage,cast:parent.data.p.cast??[]};
 const files=newImage?[]:refs.map((r,i)=>({path:r.path,mime:r.mime,name:"Imagen_"+String(i+1).padStart(2,"0")+"."+ext(r.mime)}));
 const row=await create("project",spec.id,{p,hash,phase:"supplement-draft",files,imageIndex:0,references:refs.map(r=>({path:r.path,name:r.name})),estimate:supplementEstimate(p),sourceDuration:p.duration,autoEditSuppressed:true});
 return activate(row);
}
export async function approveSupplement(id,prompt,confirmed){
 if(confirmed!==true||process.env.VMV_STUDIO_ENABLE_PAID!=="true"||typeof prompt!=="string"||!prompt.trim()||prompt.length>6500)throw Error("Confirma el prompt y la generación.");
 const row=await get("project",id);if(!row||row.data.p.format!=="supplement")throw Error("Toma no encontrada.");
 if(row.data.imagesApproved)return row;
 if(row.data.phase!=="images-review"||row.data.submitting||row.data.busyUntil>Date.now()||!row.data.files.some(f=>f.name==="Imagen_01.png"))throw Error("La imagen no está lista.");
 const next=await cas(row,{...row.data,p:{...row.data.p,prompt:prompt.trim()},imagesApproved:true,phase:"video-start",busyUntil:0,submitting:false});if(!next)throw Error("La toma cambió; actualiza.");return next;
}
export async function prepareProductionPlan(id,durations){
 const row=await get("project",id);if(!row||row.data.phase!=="images-review"||row.data.p.format==="supplement")throw Error("El proyecto debe estar en revisión de imágenes.");
 return {plan:planProduction(row.data.p,durations)};
}
export async function completeImages(id,confirmed){
 if(confirmed!==true)throw Error("Confirma la generación de imágenes pendientes.");
 const row=await get("project",id),d=row?.data;
 if(!d||d.phase!=="images-review"||d.busyUntil>Date.now()||d.submitting||d.imagesApproved||d.p.format==="supplement")throw Error("No hay imágenes pendientes disponibles.");
 if(process.env.VMV_STUDIO_ENABLE_PAID!=="true")throw Error("Producción de pago desactivada.");
 assertReferences(d.p.cast,d.p.referenceIds??[d.p.referenceId],d.references??[]);
 const order=d.p.format==="court"?[3,0,1,2]:d.p.images.map((_,i)=>i);
 const index=order.findIndex(i=>!d.files.some(f=>f.name==="Imagen_"+String(i+1).padStart(2,"0")+".png"));
 if(index<0)return row;
 if(order.slice(index+1).some(i=>d.files.some(f=>f.name==="Imagen_"+String(i+1).padStart(2,"0")+".png")))throw Error("Las imágenes no son consecutivas; no se repetirá material guardado.");
 return await cas(row,{...d,phase:"image-start",imageIndex:index,error:null})||await get("project",id);
}
export async function approveImages(id,confirmed,{audioMode,audioSourceId,productionPlan}={}){
 if(confirmed!==true)throw Error("Confirma la producción de audio y video.");
 const row=await get("project",id);if(!row)throw Error("Proyecto no encontrado.");
 if(row.data.p.format==="supplement")throw Error("Usa la aprobación de toma adicional.");
 if(row.data.imagesApproved)return row;
 if(process.env.VMV_STUDIO_ENABLE_PAID!=="true")throw Error("Producción de pago desactivada.");
 if(row.data.phase!=="images-review"||row.data.busyUntil>Date.now()||row.data.files.filter(f=>f.name.startsWith("Imagen_")).length!==row.data.p.images.length)throw Error("Las imágenes todavía no están listas.");
 let p=row.data.p;
 assertReferences(p.cast,p.referenceIds??[p.referenceId],row.data.references??[]);
 if(audioMode!==undefined){
  const options={...p,audioMode,autoEdit:audioMode!=="none"};delete options.audioSourceId;if(audioMode==="reuse")options.audioSourceId=audioSourceId;
  if(audioMode==="generate"&&voiceProblems(p.cast,p.dialogue).length)throw Error("Asigna las voces de: "+voiceProblems(p.cast,p.dialogue).map(v=>v.name).join(", "));
  p=validateProject(options);
  if(p.audioMode==="reuse")reusableAudio(p,(await get("project",p.audioSourceId))?.data);
 }
 if(productionPlan!==undefined)p={...p,productionPlan:validateProductionPlan(p,productionPlan)};
 const result=await cas(row,{...row.data,p,hash:projectHash(p),estimate:estimate(p),imagesApproved:true,phase:"audio",busyUntil:0,submitting:false});if(!result)throw Error("El proyecto cambió; actualiza.");return result;
}
export async function reviseImage(id,index,prompt,confirmed){
 if(confirmed!==true||!Number.isInteger(index)||index<0||typeof prompt!=="string"||!prompt.trim()||prompt.length>2000)throw Error("Confirma una corrección de imagen válida.");
 let row=await get("project",id);if(!row||row.data.phase!=="images-review"||row.data.busyUntil>Date.now())throw Error("Hay una corrección en curso o la revisión no está disponible.");
 if(process.env.VMV_STUDIO_ENABLE_PAID!=="true")throw Error("Producción de pago desactivada.");
 const d=row.data,n="Imagen_"+String(index+1).padStart(2,"0")+".png",f=d.files.find(x=>x.name===n);if(!f)throw Error("Imagen no encontrada.");
 const plate=d.p.format==="court"?(await get("drive",COURT_TEMPLATE_ID))?.data?.files?.[index]:null;
 assertReferences(d.p.cast,d.p.referenceIds??[d.p.referenceId],d.references??[]);
 const spec=revisionSources(d,index,plate,prompt);
 const revision={index,name:n,status:"generating",startedAt:Date.now(),previousPath:f.path};
 row=await cas(row,{...d,imageRevision:revision,busyUntil:Date.now()+330000,submitting:true,error:null});if(!row)throw Error("El proyecto cambió.");
 try{
  const refs=await Promise.all(spec.sources.map(async r=>({label:r.label,bytes:await bytes(await sign(r.path),10*1024*1024)})));
  const oldImage=await bytes(await sign(f.path),10*1024*1024);
  const b=await generateStudioImage({references:refs,prompt:spec.prompt});
  if(b.equals(oldImage))throw Error("El modelo devolvió exactamente el mismo archivo. No se guardó como una corrección.");
  if(imageMime(b)!=="image/png")throw Error("La corrección no devolvió un PNG válido.");
  const path=slot(id,"revision-"+row.version+"-"+n);await upload(path,b,"image/png");
  const saved=await cas(row,{...d,imageRevision:{...revision,status:"ready",path,completedAt:Date.now()},imagePrompts:{...d.imagePrompts,[n]:imagePrompt(spec.prompt)},busyUntil:0,submitting:false,files:d.files.map(x=>x.name===n?{...x,path}:x),error:null});
  if(!saved)throw Error("El proyecto cambió; actualiza para comprobar la versión guardada.");
  return saved;
 }catch(e){await cas(row,{...d,imageRevision:{...revision,status:"failed",error:(e.message==="El modelo devolvió exactamente el mismo archivo. No se guardó como una corrección."?e.message:"No se confirmó una nueva imagen.")+" Se conserva la anterior; no se repetirá automáticamente."},busyUntil:0,submitting:false,error:"No se confirmó la corrección; no se repetirá automáticamente."});throw e;}
}
export async function courtTemplates({generate=false,confirmed=false}={}){
 let row=await get("drive",COURT_TEMPLATE_ID);
 if(!row&&generate){if(confirmed!==true||process.env.VMV_STUDIO_ENABLE_PAID!=="true")throw Error("Confirma la creación de las cuatro imágenes base.");row=await create("drive",COURT_TEMPLATE_ID,{files:[],busyUntil:0});}
 if(!row)return {files:[],ready:false};
 const d=row.data;
 if(generate&&d.files.length<4){
  if(confirmed!==true||process.env.VMV_STUDIO_ENABLE_PAID!=="true")throw Error("Confirma la creación de imágenes base.");
  if(d.busyUntil>Date.now()||d.submitting)throw Error("Hay una generación de plantilla en curso o sin confirmar. No se repite.");
  const judge=await get("character","jueza-ana");if(!judge)throw Error("Guarda la referencia de Jueza Ana primero.");
  row=await cas(row,{...d,busyUntil:Date.now()+180000,submitting:true});if(!row)throw Error("Plantilla ocupada.");
  try{
   const index=d.files.length,view=COURT_VIEWS[index],refs=[{label:"Architecture and style only. Remove all people from this reusable empty set.",bytes:await bytes(await sign(judge.data.path))}];
   if(index)refs.push({label:"Exact empty courtroom master, physical geography.",bytes:await bytes(await sign(d.files[0].path))});
   const b=await generateStudioImage({references:refs,prompt:"Reusable EMPTY courtroom set. Warm wood domestic cartoon court style. "+view.prompt+" No humans, no judge, no audience, no silhouettes. Keep camera geography identical to master. All podiums and bench empty."});
   const path="characters/court-template-"+(index+1)+"/reference.png";await upload(path,b,"image/png");
   row=await cas(row,{...d,busyUntil:0,submitting:false,files:[...d.files,{path,name:view.name}]});
  }catch(e){await cas(row,{...d,busyUntil:0,submitting:true,error:"Generación sin confirmar; no repetir automáticamente."});throw e;}
 }
 return {ready:row.data.files.length===4,busy:row.data.busyUntil>Date.now(),error:row.data.error,files:await Promise.all(row.data.files.map(async f=>({...f,url:await sign(f.path)})))};
}
export async function advance(id,{schedule=fn=>setImmediate(fn)}={}){
 let row=await get("project",id);if(!row)throw Error("Historia no encontrada.");let d=row.data,p=d.p;
 if(["ready","failed","uncertain","images-review","supplement-draft",DIRECT_DRAFT,"cancelled","direct-paused"].includes(d.phase))return row;
 if(p.direct&&await queueHead(directDeps)!==id)return row;
 if(p.direct&&process.env.VMV_STUDIO_ENABLE_PAID!=="true"&&(d.phase==="video-start"||d.phase==="audio"&&p.audioMode==="generate"))return row;
 if(d.busyUntil>Date.now())return row;
 if(!d.submitting&&["image-start","video-start","audio"].includes(d.phase)&&p.cast?.length){try{assertReferences(p.cast,p.referenceIds??[p.referenceId],d.references??[]);}catch(e){return await cas(row,{...d,phase:p.holdImages?"images-review":"failed",error:e.message,busyUntil:0})||row;}}
 if(d.submitting){if(d.scenePilot&&d.phase==="video-start"&&d.scenePilot.step==="review-video"){
  const pilot=d.scenePilot,i=pilot.index??0,shot=pilot.scenes?.[i];if(shot?.clip){const scenes=pilot.scenes.map((s,j)=>i===j?{...s,clipReview:normalizeSceneTiming(s)}:s),next=i+1;return await cas(row,{...d,phase:next===scenes.length?"edit-render":"video-start",submitting:false,busyUntil:0,scenePilot:{...pilot,scenes,index:next,step:"generate-video",status:next===scenes.length?"editing":"videos"}})||row;}
 }if(d.scenePilot)return await cas(row,{...d,phase:"uncertain",error:"Etapa de escenas sin confirmar; no se repite automáticamente.",submitting:false,busyUntil:0})||row;if(d.phase.startsWith("auto-")||d.autonomy?.status==="reediting")return await cas(row,{...finishRepair(d,"uncertain","Envío no confirmado: no se repite."),submitting:false,busyUntil:0})||row;if(d.phase==="edit-repair")return await cas(row,{...d,phase:"edit-failure-report",edit:{...d.edit,status:"needs-review",error:"Corrección sin confirmar; no se repite automáticamente."},submitting:false,busyUntil:0})||row;if(d.phase==="edit-review")return await cas(row,{...d,phase:"edit-outro",edit:{...d.edit,review:{passed:false,summary:"Revisión sin confirmar; no se repite automáticamente.",issues:[]}},submitting:false,busyUntil:0})||row;if(d.phase==="edit-analyze")return await cas(row,{...d,phase:"ready",edit:{...d.edit,status:"needs-review",error:"Análisis sin confirmar; no se repite automáticamente."},submitting:false,busyUntil:0})||row;if(d.phase==="trial-start")return await cas(row,{...d,phase:"ready",trial:{...d.trial,status:"uncertain",error:"Envío de prueba sin confirmar. No se repite."},submitting:false,busyUntil:0})||row;return await cas(row,{...d,phase:"uncertain",error:"Envío anterior sin confirmación; no se repite automáticamente.",busyUntil:0})||row;}
 // Compare-and-swap prevents simultaneous spend, including calls from separate clients.
 const paid=["auto-plan","auto-image","auto-video-start"].includes(d.phase)||d.phase==="image-start"||d.phase==="video-start"||d.phase==="trial-start"||d.phase==="edit-analyze"||d.phase==="edit-repair"||d.phase==="edit-review";
 let submitted=false;
 row=await cas(row,{...d,...(p.direct?{directStarted:true}:{}),busyUntil:Date.now()+180000,submitting:paid});if(!row)return get("project",id);d=row.data;
 const done=async(next)=>await cas(row,{...next,busyUntil:0,submitting:false})||get("project",id);
 try{
  if(d.phase==="audio"){
   if(p.audioMode==="none"||p.audioMode==="reuse"){
    // Deliberately never instantiate or call ElevenLabs in either mode.
    const texts=[["Guion.txt",p.dialogue.map(x=>[(p.cast??[]).find(c=>c.key===x.speaker)?.name??x.speaker??x.voice, x.text].filter(Boolean).join(": ")).join("\n")],["Prompt_video.txt",p.productionPlan?p.productionPlan.map((c,i)=>"Video "+(i+1)+" · "+c.duration+" s · imágenes "+c.references.map(n=>n+1).join(", ")+"\n"+c.prompt).join("\n\n"):p.prompt],["Prompts_imagenes.txt",p.images.join("\n\n")]];
    let audioDuration,autoEdit=false;
    if(p.audioMode==="reuse"){
     const source=(await get("project",p.audioSourceId))?.data,info=reusableAudio(p,source);audioDuration=info.duration;autoEdit=p.autoEdit&&info.timed;
     for(const name of ["Dialogo_ElevenLabs.mp3","Subtitulos.srt"]){const f=source.files.find(x=>x.name===name);if(!f)continue;const path=slot(id,name);await upload(path,await bytes(await sign(f.path),5e6),f.mime);d=add(d,path,f.mime);}
    }
    for(const [name,content] of texts){const path=slot(id,name);await upload(path,Buffer.from(content),"text/plain");d=add(d,path,"text/plain");}
    return done({...d,autoEditSuppressed:!autoEdit,audioDuration,phase:p.direct&&!p.productionPlan.length?(p.drive?"drive":"ready"):d.imagesApproved?"video-start":"image-start"});
   }
   let renderTask;const service=createDialogueService({schedule:fn=>{renderTask=fn();}}),a=await service("vmv_get_audio",{id:d.audioId},audioContext);
   if(a.error){const r=await service("vmv_generate_dialogue",{confirmed:true,title:p.title,requestId:d.audioId,language:"es",dialogue:p.dialogue},audioContext);if(r.error)throw Error(r.error);if(renderTask)await renderTask;return done(d);}
   if(a.state==="working")return done(d);if(a.state!=="ready")throw Error("Audio "+a.state+"; no se vuelve a generar.");
   const path=slot(id,"Dialogo_ElevenLabs.mp3");await upload(path,await bytes(a.audioUrl,5e6),"audio/mpeg");d=add(d,path,"audio/mpeg");
   const texts=[["Guion.txt",p.dialogue.map(x=>p.direct?((x.speaker||x.voice)+": "+x.text):plain(x.text)).join("\n")],["Prompt_video.txt",p.productionPlan?p.productionPlan.map((c,i)=>"Video "+(i+1)+" · "+c.duration+" s · imágenes "+c.references.map(n=>n+1).join(", ")+"\n"+c.prompt).join("\n\n"):p.prompt],["Prompts_imagenes.txt",p.images.join("\n\n")]];
   const captions=srt(p.dialogue,a.segments,a.durationSeconds);if(captions)texts.push(["Subtitulos.srt",captions]);
   for(const [name,content] of texts){const path=slot(id,name);await upload(path,Buffer.from(content),"text/plain");d=add(d,path,"text/plain");}
   return done({...d,audioDuration:a.durationSeconds,phase:p.direct&&!p.productionPlan.length?(p.drive?"drive":"ready"):d.imagesApproved?"video-start":"image-start"});
  }
  if(d.scenePilot&&["image-start","video-start","video-wait","edit-render","edit-review","edit-report"].includes(d.phase)){
   const pilot=d.scenePilot,pidx=pilot.index??0,scenes=pilot.scenes??[],shot=scenes[pidx],name=(i,v)=>"Escena_"+String(i+1).padStart(2,"0")+"_ref_"+v+".png";
   const update=(next)=>({...d,scenePilot:{...pilot,...next}});
   const putScene=(patch)=>scenes.map((x,i)=>i===pidx?{...x,...patch}:x);
   const save=async(n,b,mime)=>{const path=slot(id,n);await upload(path,b,mime);d=add(d,path,mime);return n;};
   const refs=async()=>Promise.all(d.references.map(r=>({label:"Exact character master: "+r.name,bytes:null,path:r.path})).map(async r=>({...r,bytes:await bytes(await sign(r.path),10*1024*1024)})));
   const sceneRefs=async()=>{const r=await refs();const same=shot?.setId?scenes.slice(0,pidx).filter(x=>x.setId===shot.setId&&x.imageApproved):scenes.slice(0,pidx).filter(x=>x.imageApproved);const anchor=shot?.setId?same[0]?.imageApproved:pilot.layoutAnchor??same[0]?.imageApproved;if(anchor)r.push({label:"Wide geography reference. Keep bed, actors, and camera-side continuity; not an identity or expression reference.",bytes:await bytesForFile(d,anchor)});const prev=same.at(-1)?.imageApproved;if(prev&&prev!==anchor)r.push({label:"Approved preceding same-set shot: preserve room geography and appearance, not pose.",bytes:await bytesForFile(d,prev)});return r;};
   const reject=reason=>done({...update({status:"needs-review",error:reason}),phase:"edit-report",edit:{status:"needs-review",engine:"scene-directed-v1",error:reason,review:{passed:false,summary:reason,issues:[]}}});
   if(d.phase==="image-start"){
    if(!scenes.length){
     const turns=audioTurns(p.dialogue,String(await bytesForFile(d,"Subtitulos.srt")),d.audioDuration);
     submitted=true;return done(update({scenes:await planScenes(p,turns,await refs()),index:0,status:"images",step:"generate"}));
    }
    if(shot.imageApproved){const next=pidx+1===scenes.length;return done({...update({index:next?0:pidx+1,step:next?"generate-video":"generate",status:next?"videos":"images"}),phase:next?"video-start":"image-start"});}
    const revision=shot.imageRevision??1,candidate=name(pidx,revision);
    // Use the generated reference as-is. No paid image review/regeneration.
    // The scene plan supplies the motion prompt; the video model sees the real image.
    if(!d.files.some(f=>f.name===candidate)){
     const r=await sceneRefs();
     submitted=true;const b=await generateStudioImage({references:r,prompt:shot.imagePrompt+"\nSet continuity (NOT an inventory of visible objects): "+(shot.layout??"")+"\nCamera and visible background only: "+(shot.camera??"")+"\nAll visible mouths naturally closed. Preserve exact anatomy."});
     if(imageMime(b)!=="image/png")throw Error("Imagen de escena inválida");
     await save(candidate,b,"image/png");
    }
    const next=pidx+1===scenes.length;
    return done({...update({scenes:putScene({imageApproved:candidate,motionPrompt:shot.action}),index:next?0:pidx+1,step:next?"generate-video":"generate",status:next?"videos":"images"}),phase:next?"video-start":"image-start"});
   }
   if(d.phase==="video-start"){
    if(!scenes.every(s=>s.imageApproved))throw Error("No se puede animar sin aprobar todas las imágenes.");
    if(pilot.step==="review-video"){
     // One timing analysis per existing source clip. An uncertain result is not
     // a reason to regenerate or stop the job.
     let q;try{
      const r=[{label:"Initial reference for speaker identity",bytes:await bytesForFile(d,shot.imageApproved)}];
      submitted=true;q=await reviewSceneClip(shot,r,await bytesForFile(d,shot.clip));
     }catch{q=normalizeSceneTiming(shot);}
     return done({...update({scenes:putScene({clipReview:q}),index:pidx+1,step:"generate-video",status:pidx+1===scenes.length?"editing":"videos"}),phase:pidx+1===scenes.length?"edit-render":"video-start"});
    }
    const f=d.files.find(f=>f.name===shot.imageApproved);
    submitted=true;const job=providerResult(await model("video-fusion/image-to-video",sceneVideoPayload(shot,await sign(f.path),p.resolution)));
    return done({...update({job}),phase:"video-wait"});
   }
   if(d.phase==="video-wait"){
    const j=pilot.job,r=j.url?{url:j.url}:providerResult(await model("video-fusion/fetch/"+j.providerId,{}),j.providerId);
    if(!r.url)return done(d);
    const v=await bytes(r.url);if(v.subarray(4,8).toString()!=="ftyp")throw Error("Video de escena inválido");
    const original=await save("Escena_"+String(pidx+1).padStart(2,"0")+"_original_"+(shot.videoRevision??1)+".mp4",v,"video/mp4");
    let clip=original;try{clip=await save("Escena_"+String(pidx+1).padStart(2,"0")+"_video_"+(shot.videoRevision??1)+".mp4",silentScene(v),"video/mp4");}catch{/* final render maps video only, even for fragmented originals */}
    return done({...update({scenes:putScene({clip,original}),job:null,step:"review-video"}),phase:"video-start"});
   }
   if(d.phase==="edit-render"){
    const clips=await Promise.all(scenes.map(s=>bytesForFile(d,s.clip))),a=await bytesForFile(d,"Dialogo_ElevenLabs.mp3");
    const result=await renderScenes(clips,scenes,a,d.audioDuration,{resolution:p.resolution,images:await Promise.all(scenes.map(s=>bytesForFile(d,s.imageApproved)))});
    await save("Video_edicion_escenas.mp4",result.bytes,"video/mp4");
    if(result.pauses?.length){const captions=srt(p.dialogue,result.turns,result.duration);if(captions)await save("Subtitulos_final.srt",Buffer.from(captions),"text/plain");}
    return done({...update({status:"saving",duration:result.duration,editTurns:result.turns,pauses:result.pauses}),phase:"edit-report",edit:{status:"saving",engine:"scene-directed-v1",renderCompleted:true,review:null}});
   }
   if(d.phase==="edit-review"){
    // Older in-progress jobs also skip the redundant final AI review.
    return done({...update({status:"saving"}),phase:"edit-report",edit:{status:"saving",engine:"scene-directed-v1",renderCompleted:true,review:null}});
   }
   if(d.phase==="edit-report"){
    // Gate final publishing on all per-shot checks and final review; save previews even if rejected.
    const completed=d.edit?.renderCompleted===true||d.edit?.review?.passed===true;
    const outputName=completed?OUTRO_FILE:"Video_previsualizacion_con_risa.mp4";
    // Always deliver an explicitly labeled preview IF a complete edited movie
    // exists, even if final QA flags an issue. Never call it a passed final.
    if(d.files.some(f=>f.name==="Video_edicion_escenas.mp4")&&!d.files.some(f=>f.name===outputName)){
     const captions=captionFiles(pilot.editTurns??scenes.map(s=>s.turn));
     const out=await appendOutro(await bytesForFile(d,"Video_edicion_escenas.mp4"),await loadOutro(get),{captionAss:captions.ass});
     await save("Subtitulos_final.srt",Buffer.from(captions.srt),"text/plain");
     await save(outputName,out,"video/mp4");
    }
    await save(d.files.some(f=>f.name==="Informe_escenas.json")?"Informe_escenas_"+String(row.version)+".json":"Informe_escenas.json",Buffer.from(JSON.stringify({status:pilot.status,scenes,pauses:pilot.pauses??[],editTurns:pilot.editTurns??scenes.map(s=>s.turn),review:d.edit?.review,error:pilot.error},null,2)),"application/json");
    return done({...d,phase:p.drive?"drive":"ready",driveIndex:0,edit:{...d.edit,status:completed?"completed":"needs-review"},scenePilot:{...d.scenePilot,status:completed?"completed":pilot.status}});
   }
  }
  if(d.phase==="image-start"){
   if(!process.env.VERCEL_OIDC_TOKEN&&!process.env.AI_GATEWAY_API_KEY)throw Error("AI Gateway no configurado.");
   const refs=d.references??[(await get("character",p.referenceId)).data];
   const shotIndex=p.format==="court"?[3,0,1,2][d.imageIndex]:d.imageIndex;
   const sources=refs.map(r=>({path:r.path,label:"Character reference: "+r.name}));
   if(p.format==="court"){
    const plate=(await get("drive",COURT_TEMPLATE_ID))?.data?.files?.[shotIndex];
    if(!plate)throw Error("Falta la vista base del juzgado.");
    sources.push({path:plate.path,label:"Exact empty courtroom camera plate. Preserve composition and architecture; populate only specified people."});
   }
   if(d.imageIndex>0&&p.format==="court"){
    sources.push({path:d.files.find(f=>f.name.startsWith(p.format==="court"?"Imagen_04.":"Imagen_01.")).path,label:"Scene anchor: exact faces, clothing, positions and visual continuity. Preserve the camera of the requested plate."});
    if(p.format==="court")for(const f of d.files.filter(f=>/^Imagen_0[23]\.png$/.test(f.name)))sources.push({path:f.path,label:"Earlier approved character close-up; exact face, clothing and podium identity, not camera framing."});
   }
   const references=await Promise.all(sources.map(async r=>({label:r.label,bytes:await bytes(await sign(r.path),10*1024*1024)})));
   submitted=true;
   const b=await generateStudioImage({references,prompt:p.images[shotIndex],allowNoReferences:false});
   const mime=imageMime(b);if(mime!=="image/png")throw Error("Nano Banana 3 devolvió un archivo inválido.");
   const path=slot(id,"Imagen_"+String(shotIndex+1).padStart(2,"0")+".png");await upload(path,b,mime);d=add(d,path,mime);
   return done({...d,imagePrompts:{...d.imagePrompts,["Imagen_"+String(shotIndex+1).padStart(2,"0")+".png"]:imagePrompt(p.images[shotIndex])},imageEngine:STUDIO_IMAGE_MODEL,url:null,providerId:null,imageIndex:d.imageIndex+1,phase:d.imageIndex+1===p.images.length?(p.holdImages&&!d.imagesApproved?"images-review":"video-start"):"image-start"});
  }
  if(d.phase==="image-wait"){
   // Only fetch existing legacy jobs; never send another image request to ModelsLab.
   const r=d.url?{url:d.url}:providerResult(await model("v6/images/fetch/"+d.providerId,{}),d.providerId);if(!r.url)return done(d);
   const b=await bytes(r.url,10*1024*1024),mime=imageMime(b);if(!mime)throw Error("ModelsLab no devolvió una imagen válida.");
   const path=slot(id,"Imagen_"+String(d.imageIndex+1).padStart(2,"0")+"."+ext(mime));await upload(path,b,mime);d=add(d,path,mime);
   return done({...d,url:null,providerId:null,imageIndex:d.imageIndex+1,phase:d.imageIndex+1===p.images.length?(p.holdImages&&!d.imagesApproved?"images-review":"video-start"):"image-start"});
  }
  if(d.phase==="video-start"){
   const images=d.files.filter(f=>f.name.startsWith("Imagen_")).sort((a,b)=>a.name.localeCompare(b.name));const clip=p.productionPlan?.[d.productionIndex??0];const urls=await Promise.all((clip?clip.references.map(i=>images[i]):images).map(f=>sign(f.path)));
   submitted=true;const r=await model("video-fusion/image-to-video",p.direct?directPayload(p,clip,urls):clip?supplementPayload({...p,images:clip.references,prompt:clip.prompt,duration:clip.duration},urls):p.format==="supplement"?supplementPayload(p,urls):videoPayload(p.format==="court"?{...p,prompt:p.videoPrompts[d.courtVideoIndex??0]}:p,urls));return done({...d,...providerResult(r),phase:"video-wait"});
  }
  if(d.phase==="video-wait"){
   let b;
   if(p.productionPlan){
    const idx=d.productionIndex??0,clips=p.productionPlan;
    if(!d.productionComplete){
     const r=d.url?{url:d.url}:providerResult(await model("video-fusion/fetch/"+d.providerId,{}),d.providerId);if(!r.url)return done(d);
     b=await bytes(r.url);if(b.subarray(4,8).toString()!=="ftyp")throw Error("Video no válido.");
     const prefix="Fuente_"+String(idx+1).padStart(2,"0"),path=slot(id,prefix+"_original.mp4");
     await upload(path,b,"video/mp4");d=add(d,path,"video/mp4");
     try{const m=slot(id,prefix+"_sin_audio.mp4");await upload(m,p.direct?await muteDirectVideo(b):muteMp4(b).bytes,"video/mp4");d=add(d,m,"video/mp4");}catch(e){if(p.direct)throw Error("Fuente original guardada; no se pudo silenciar. Reanuda la descarga, sin generar otra fuente.");d.warning="Una fuente conserva audio nativo; silénciala en CapCut.";}
     return done({...d,productionIndex:idx+1,productionComplete:idx+1===clips.length,url:null,providerId:null,phase:idx+1===clips.length?(p.direct?(p.drive?"drive":"ready"):"video-wait"):"video-start"});
    }
    d={...d,sourceDuration:clips.reduce((sum,v)=>sum+v.duration,0)};
    try{const sources=await Promise.all(clips.map((_,i)=>bytesForFile(d,"Fuente_"+String(i+1).padStart(2,"0")+"_original.mp4")));b=sources.length===1?sources[0]:await combineRepairSources(sources,{resolution:p.resolution,durations:clips.map(v=>v.duration)});}
    catch{ return done({...d,autoEditSuppressed:true,warning:"Las fuentes individuales están guardadas. No se pudo unir automáticamente; utiliza los MP4 en CapCut.",phase:p.drive?"drive":"ready"});}
   }else{
    const r=d.url?{url:d.url}:providerResult(await model("video-fusion/fetch/"+d.providerId,{}),d.providerId);if(!r.url)return done(d);
    b=await bytes(r.url);
   }
   if(p.format==="court"&&!p.productionPlan){
    const idx=d.courtVideoIndex??0,name="Juicio_fuente_"+(idx+1)+".mp4",source=slot(id,name);
    if(b.subarray(4,8).toString()!=="ftyp")throw Error("Video no válido.");
    await upload(source,b,"video/mp4");d=add(d,source,"video/mp4");
    if(idx===0)return done({...d,courtVideoIndex:1,url:null,providerId:null,phase:"video-start"});
    b=await combineRepairSources([await bytesForFile(d,"Juicio_fuente_1.mp4"),b],{resolution:p.resolution,durations:[15,15]});
    d={...d,sourceDuration:30};
   }
   const path=slot(id,"Video_original.mp4");if(b.subarray(4,8).toString()!=="ftyp")throw Error("Video no válido.");await upload(path,b,"video/mp4");d=add(d,path,"video/mp4");
   try{const muted=muteMp4(b),m=slot(id,"Video_sin_audio.mp4");await upload(m,muted.bytes,"video/mp4");d=add(d,m,"video/mp4");}catch{d.warning="No se pudo retirar la pista de audio de este MP4; siléncialo en CapCut.";}
   return done({...d,url:null,providerId:null,phase:p.drive?"drive":p.autoEdit&&!d.autoEditSuppressed?"edit-analyze":"ready",...(p.autoEdit&&!d.autoEditSuppressed?{edit:{status:"analyzing",engine:"smart-frames-v2",repairs:0}}:{})});
  }
  if(d.phase==="auto-plan"){
   if(process.env.VMV_STUDIO_ENABLE_PAID!=="true"||!process.env.MODELSLAB_API_KEY)throw Error("Reparación de pago desactivada.");
   const source=d.files.find(f=>f.name===(d.autonomy.baseSource===REGEN_FILE?REGEN_FILE:"Video_original.mp4")),v=await bytes(await sign(source.path));
   submitted=true;const decision=await planAutonomousRepair(v,p,d.edit);
   const next={...d,autonomy:{...d.autonomy,decision,index:0,status:"generating"}};
   if(decision.mode==="none")return done(finishRepair(next,"skipped"));
   return done({...next,phase:decision.shots[0].imagePrompt?"auto-image":"auto-video-start"});
  }
  if(d.phase==="auto-image"||d.phase==="auto-video-start"||d.phase==="auto-video-wait"){
   const a=d.autonomy,i=a.index,shot=a.decision.shots[i],full=a.decision.mode==="regenerate";
   if(a.status!=="generating"||!shot||i>=2)throw Error("Presupuesto autónomo agotado.");
   const refs=d.files.filter(f=>/^Imagen_\d+\./.test(f.name)).sort((x,y)=>x.name.localeCompare(y.name));
   const imgName="Auto_"+(i+1)+".png",vidName=full?REGEN_FILE:"Auto_"+(i+1)+".mp4";
   const type=d.phase==="auto-image"?"image":"video";
   if(d.phase!=="auto-video-wait"){
    if(process.env.VMV_STUDIO_ENABLE_PAID!=="true")throw Error("Reparación de pago desactivada.");
    if(a.attempts.some(x=>x.index===i&&x.type===type))throw Error("Intento ya registrado; no se repite.");
   }
   if(d.phase==="auto-image"){
    const sources=[...d.references.map(r=>({path:r.path,label:"Exact character reference: "+r.name})),{path:refs[shot.referenceIndex].path,label:"Existing scene and layout reference"}];
    const references=await Promise.all(sources.map(async r=>({label:r.label,bytes:await bytes(await sign(r.path),10*1024*1024)})));
    submitted=true;const b=await generateStudioImage({references,prompt:shot.imagePrompt});
    if(imageMime(b)!=="image/png")throw Error("Imagen de reparación inválida.");
    const path=slot(id,imgName);await upload(path,b,"image/png");d=add(d,path,"image/png");
    return done({...d,phase:"auto-video-start",autonomy:{...a,attempts:[...a.attempts,{index:i,type,state:"saved"}]}});
   }
   if(d.phase==="auto-video-start"){
    const replacement=d.files.find(f=>f.name===imgName)??refs[shot.referenceIndex];
    const sources=full?refs.map((r,j)=>j===shot.referenceIndex?replacement:r):[replacement];
    const urls=await Promise.all(sources.map(f=>sign(f.path)));
    submitted=true;const r=providerResult(await model("video-fusion/image-to-video",autonomousPayload(p,a.decision,i,urls)));
    return done({...d,phase:"auto-video-wait",autonomy:{...a,job:r,attempts:[...a.attempts,{index:i,type,state:"submitted"}]}});
   }
   const job=a.job,r=job.url?{url:job.url}:providerResult(await model("video-fusion/fetch/"+job.providerId,{}),job.providerId);
   if(!r.url)return done(d);
   const b=await bytes(r.url);if(b.subarray(4,8).toString()!=="ftyp")throw Error("Video de reparación inválido.");
   const path=slot(id,vidName);await upload(path,b,"video/mp4");d=add(d,path,"video/mp4");
   const next={...a,job:null,index:i+1,attempts:a.attempts.map(x=>x.index===i&&x.type==="video"?{...x,state:"saved"}:x)};
   const remaining=a.decision.shots[i+1];
   return done({...d,autonomy:next,phase:remaining?(remaining.imagePrompt?"auto-image":"auto-video-start"):"auto-assemble"});
  }
  if(d.phase==="auto-assemble"){
   const full=d.autonomy.decision.mode==="regenerate";
   let name=REGEN_FILE,duration=15;
   if(!full){
    const names=[d.autonomy.baseSource===REGEN_FILE?REGEN_FILE:"Video_original.mp4",...d.autonomy.decision.shots.map((_,i)=>"Auto_"+(i+1)+".mp4")];
    const inputs=await Promise.all(names.map(n=>bytesForFile(d,n)));
    const output=await combineRepairSources(inputs,{resolution:p.resolution});
    name=AUTO_SOURCE;duration=15+5*(inputs.length-1);
    const path=slot(id,name);await upload(path,output,"video/mp4");d=add(d,path,"video/mp4");
   }
   return done({...d,activeSource:name,sourceDuration:duration,phase:"edit-analyze",autonomy:{...d.autonomy,status:"reediting"},edit:{status:"analyzing",engine:"smart-frames-v2",repairs:0}});
  }
  if(d.phase==="edit-analyze"){
   const caption=d.files.find(f=>f.name==="Subtitulos.srt"),video=d.files.find(f=>f.name===(d.activeSource??"Video_original.mp4"));
   if(!caption||!video||!d.audioDuration)throw Error("Faltan tiempos verificables o el video original.");
   if(process.env.VMV_STUDIO_ENABLE_PAID!=="true")throw Error("Análisis desactivado.");
   const [srtText,v]=await Promise.all([bytes(await sign(caption.path),100000),bytes(await sign(video.path))]);
   const turns=audioTurns(p.dialogue,String(srtText),d.audioDuration);
   submitted=true;const analysis=await planSmartEdit(v,turns,d.audioDuration,{sourceDuration:d.sourceDuration??15,story:{prompt:p.prompt,cast:p.cast,format:p.format,productionPlan:p.productionPlan,repair:d.autonomy?.decision}});
   // Persist the paid result before any validation; no paid call is needed to retry validation.
   return done({...d,phase:"edit-validate",edit:{...d.edit,engine:"smart-frames-v2",repairs:d.edit?.repairs??0,status:"validating",analysis,initialAnalysis:analysis,turns}});
  }
  if(d.phase==="edit-validate"){
   const result=diagnoseSmartPlan(d.edit.turns,d.edit.analysis,d.sourceDuration??15,d.audioDuration);
   if(result.plan)return done({...d,phase:"edit-render",edit:{...d.edit,analysis:result.analysis,plan:result.plan,status:"rendering",issue:null}});
   const repairable=Number.isInteger(result.issue.turnIndex)&&(d.edit.repairs??0)<MAX_EDIT_REPAIRS;
   const next={...d,phase:repairable?"edit-repair":"edit-failure-report",edit:{...d.edit,analysis:result.analysis,issue:result.issue,status:repairable?"repairing":"needs-review",error:repairable?null:result.issue.message}};
   if(!repairable){if(repairEligible(next))return done(beginRepair(next));if(d.autonomy?.status==="reediting")return done(finishRepair(next,"needs-review",result.issue.message));}return done(next);
  }
  if(d.phase==="edit-repair"){
   if((d.edit.repairs??0)>=MAX_EDIT_REPAIRS||process.env.VMV_STUDIO_ENABLE_PAID!=="true")throw Error("Límite de correcciones alcanzado o desactivado.");
   const video=d.files.find(f=>f.name===(d.activeSource??"Video_original.mp4"));
   const v=await bytes(await sign(video.path));
   submitted=true;
   const analysis=await repairSmartTurn(v,d.edit.turns,d.edit.analysis,d.edit.issue,{sourceDuration:d.sourceDuration??15});
   const history=[...(d.edit.history??[]),{issue:d.edit.issue,previous:d.edit.analysis.turns[d.edit.issue.turnIndex],replacement:analysis.turns[d.edit.issue.turnIndex]}];
   return done({...d,phase:"edit-validate",edit:{...d.edit,analysis,history,repairs:(d.edit.repairs??0)+1,status:"validating"}});
  }
  if(d.phase==="edit-failure-report"){
   const path=slot(id,REPORT_FILE);await upload(path,Buffer.from(JSON.stringify({autonomy:autonomyReport(d),status:"needs-review",error:d.edit.error,issue:d.edit.issue,initialAnalysis:d.edit.initialAnalysis,analysis:d.edit.analysis,history:d.edit.history??[],repairs:d.edit.repairs??0},null,2)),"application/json");d=add(d,path,"application/json");
   return done({...d,phase:p.drive?"edit-drive":"ready",edit:{...d.edit,status:"needs-review",driveIndex:0}});

  }
  if(d.phase==="edit-render"){
   const video=d.files.find(f=>f.name===(d.activeSource??"Video_original.mp4")),audio=d.files.find(f=>f.name==="Dialogo_ElevenLabs.mp3");
   const [v,a]=await Promise.all([bytes(await sign(video.path)),bytes(await sign(audio.path),5e6)]);
   const output=await renderEdit(v,a,d.edit.plan);
   let path=slot(id,d.autonomy?.status==="reediting"?AUTO_EDIT_FILE:EDIT_FILE);await upload(path,output,"video/mp4");d=add(d,path,"video/mp4");
   if(d.edit.plan.dialogueTurns?.length){const edited=srt(p.dialogue,d.edit.plan.dialogueTurns,d.edit.plan.outputDuration);if(edited){const captionPath=slot(id,"Subtitulos_edicion.srt");await upload(captionPath,Buffer.from(edited),"text/plain");d=add(d,captionPath,"text/plain");}}
   return done({...d,phase:"edit-review",edit:{...d.edit,status:"reviewing"}});
  }
  if(d.phase==="edit-review"){
   const caption=d.files.find(f=>f.name==="Subtitulos.srt"),video=d.files.find(f=>f.name===(d.autonomy?.status==="reediting"?AUTO_EDIT_FILE:EDIT_FILE));
   let review;
   try{
    const [s,v]=await Promise.all([bytes(await sign(caption.path),100000),bytes(await sign(video.path))]);
    if(process.env.VMV_STUDIO_ENABLE_PAID!=="true")throw Error("Revisión desactivada");
    submitted=true;review=await reviewSmartEdit(v,d.edit.plan.dialogueTurns??audioTurns(p.dialogue,String(s),d.audioDuration),d.edit.plan.outputDuration,{story:{title:p.title,prompt:p.prompt,images:p.images,repair:d.autonomy?.decision}});
   }catch(e){review={passed:false,summary:"Revisión automática no disponible: "+String(e.message).slice(0,150),issues:[]};}
   const next={...d,phase:"edit-outro",edit:{...d.edit,review,status:"appending"}};
   if(d.autonomy?.status==="reediting")return done(finishRepair(next,review.passed?"completed":"needs-review",review.passed?null:review.summary));
   if(repairEligible(next))return done(beginRepair(next));return done(next);
  }
  if(d.phase==="edit-outro"){
   try{
    const video=d.files.find(f=>f.name===(d.edit.selectedFile??EDIT_FILE));
    if(!video)throw Error("No hay un montaje editado.");
    const [v,outro]=await Promise.all([bytes(await sign(video.path)),loadOutro(get)]);
    const output=await appendOutro(v,outro);
    const path=slot(id,OUTRO_FILE);await upload(path,output,"video/mp4");d=add(d,path,"video/mp4");
    return done({...d,phase:d.edit.outroOnly?(p.drive?"edit-drive":"ready"):"edit-report",edit:{...d.edit,outro:{name:outro.name,duration:outro.duration},outroError:null,status:d.edit.outroOnly&&!p.drive?"preview":"saving",driveIndex:0}});
   }catch(e){return done({...d,phase:d.edit.outroOnly?"ready":"edit-report",edit:{...d.edit,outroError:String(e.message).slice(0,180),status:d.edit.outroOnly?"preview":"saving"}});}

  }
  if(d.phase==="edit-report"){
   const report={autonomy:autonomyReport(d),...d.edit.plan,review:d.edit.review,initialAnalysis:d.edit.initialAnalysis,analysis:d.edit.analysis,history:d.edit.history??[],repairs:d.edit.repairs??0,outro:d.edit.outro,outroError:d.edit.outroError};
   const path=slot(id,REPORT_FILE);await upload(path,Buffer.from(JSON.stringify(report,null,2)),"application/json");d=add(d,path,"application/json");
   return done({...d,phase:p.drive?"edit-drive":"ready",edit:{...d.edit,status:p.drive?"saving":"preview",driveIndex:0}});
  }
  if(d.phase==="edit-drive"){
   const fns=(d.edit.outroOnly?[OUTRO_FILE]:[EDIT_FILE,REPORT_FILE,OUTRO_FILE,"Subtitulos_edicion.srt",...d.files.filter(f=>/^Auto_|^Material_autonomo|^Video_regenerado|^Video_edicion_autonoma/.test(f.name)).map(f=>f.name)]).filter(name=>d.files.some(f=>f.name===name)),i=d.edit.driveIndex||0;
   if(i>=fns.length)return done({...d,phase:"ready",edit:{...d.edit,status:d.edit.plan?"preview":"needs-review"}});
   const f=d.files.find(f=>f.name===fns[i]),grant=(await get("drive","drive-grant"))?.data?.grant,token=await access(grant);
   const root=await driveFolder(token,"vmv-studio-root","VMV Viral"),folder=await driveFolder(token,"project-"+id,p.title,root.id);
   await driveFile(token,id+"-edit-"+([EDIT_FILE,REPORT_FILE,OUTRO_FILE].includes(f.name)?[EDIT_FILE,REPORT_FILE,OUTRO_FILE].indexOf(f.name):f.name),f.name,f.mime,await bytes(await sign(f.path)),folder.id);
   return done({...d,edit:{...d.edit,driveIndex:i+1}});
  }
  if(d.phase==="trial-start"){
   if(process.env.VMV_STUDIO_ENABLE_PAID!=="true"||!process.env.MODELSLAB_API_KEY)throw Error("Producción de pago desactivada.");
   const audio=d.files.find(f=>f.name==="Dialogo_ElevenLabs.mp3");
   const images=d.files.filter(f=>/^Imagen_\d+\./.test(f.name)).sort((a,b)=>a.name.localeCompare(b.name));
   const urls=await Promise.all(images.map(f=>sign(f.path))),audioUrl=await sign(audio.path);
   const captions=d.files.find(f=>f.name==="Subtitulos.srt"),srtText=captions?String(await bytes(await sign(captions.path),100000)):"";
   const payload=audioTrialPayload(p,urls,audioUrl,srtText,d.audioDuration);
   submitted=true;const r=await model("video-fusion/image-to-video",payload);
   return done({...d,phase:"trial-wait",trial:{...d.trial,...providerResult(r)}});
  }
  if(d.phase==="trial-wait"){
   const t=d.trial,r=t.url?{url:t.url}:providerResult(await model("video-fusion/fetch/"+t.providerId,{}),t.providerId);
   if(!r.url)return done(d);
   // Use separate names; never replace the original video or audio.
   const b=await bytes(r.url);if(b.subarray(4,8).toString()!=="ftyp")throw Error("Video de prueba inválido.");
   let path=slot(id,trialFiles[0]);await upload(path,b,"video/mp4");d=add(d,path,"video/mp4");
   try{const muted=muteMp4(b);path=slot(id,trialFiles[1]);await upload(path,muted.bytes,"video/mp4");d=add(d,path,"video/mp4");}
   catch{d.trial={...d.trial,error:"No se pudo silenciar el MP4 de prueba; el original sigue disponible."};}
   return done({...d,phase:p.drive?"trial-drive":"ready",trial:{...d.trial,status:p.drive?"running":"ready",url:null,providerId:null}});
  }
  if(d.phase==="trial-drive"){
   const files=trialFiles.map(name=>d.files.find(f=>f.name===name)).filter(Boolean),i=d.trial.driveIndex||0;
   if(i>=files.length)return done({...d,phase:"ready",trial:{...d.trial,status:"ready"}});
   const grant=(await get("drive","drive-grant"))?.data?.grant,token=await access(grant);
   const root=await driveFolder(token,"vmv-studio-root","VMV Viral"),folder=await driveFolder(token,"project-"+id,p.title,root.id);
   const f=files[i];await driveFile(token,id+"-audio-trial-"+i,f.name,f.mime,await bytes(await sign(f.path)),folder.id);
   return done({...d,driveFolderId:folder.id,trial:{...d.trial,driveIndex:i+1}});
  }
  if(d.phase==="drive"){
   if(p.direct&&p.productionPlan.length&&!d.directOutroChecked){try{const outro=await loadOutro(get),path=slot(id,"Risa_final.mp4");await upload(path,outro.bytes,"video/mp4");d=add(d,path,"video/mp4");}catch{d.warning=[d.warning,"Risa final no disponible."].filter(Boolean).join(" ");}return done({...d,directOutroChecked:true});}
   const grant=(await get("drive","drive-grant"))?.data?.grant,token=await access(grant);
   const root=await driveFolder(token,"vmv-studio-root","VMV Viral");
   const folder=await driveFolder(token,"project-"+(p.parentProjectId??id),p.parentTitle??p.title,root.id);
   const i=d.driveIndex||0;if(i>=d.files.length)return done({...d,phase:!d.scenePilot&&p.autoEdit&&!d.autoEditSuppressed&&!d.files.some(f=>f.name===EDIT_FILE)?"edit-analyze":"ready",driveFolderId:folder.id});
   const f=d.files[i];await driveFile(token,id+"-"+i,p.parentProjectId?"Toma_"+p.title.replace(/[^a-zA-Z0-9áéíóúñ_-]+/gi,"_").slice(0,45)+"_"+id.slice(0,8)+"_"+f.name:f.name,f.mime,await bytes(await sign(f.path)),folder.id);
   return done({...d,driveIndex:i+1,driveFolderId:folder.id});
  }
  throw Error("Etapa desconocida.");
 }catch(e){
 if(d.scenePilot)return done({...d,phase:submitted?"uncertain":"failed",error:String(e.message).slice(0,300),scenePilot:{...d.scenePilot,status:"needs-review"}});
 if(d.phase.startsWith("auto-")||d.autonomy?.status==="reediting")return done(finishRepair(d,submitted?"uncertain":"needs-review",String(e.message).slice(0,180)));
 if(d.phase.startsWith("edit-"))return done({...d,phase:d.phase==="edit-repair"?"edit-failure-report":"ready",edit:{...d.edit,status:"needs-review",repairs:d.phase==="edit-repair"?(d.edit.repairs??0)+1:d.edit.repairs,error:String(e.message).slice(0,180)}});
 if(d.phase.startsWith("trial-"))return done({...d,phase:"ready",trial:{...d.trial,status:submitted?"uncertain":d.phase==="trial-start"?"preflight-failed":"paused",resumePhase:d.phase,error:String(e.message).slice(0,180)}});
 return done({...d,phase:submitted?"uncertain":"failed",failedStage:d.phase,error:String(e.message).slice(0,180)});
 }
}

