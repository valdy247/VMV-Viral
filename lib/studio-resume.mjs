// A resume never enters the audio stage, creates a new project, or resubmits an unknown paid request.
export function resumePlan(d){
 if(!d||!["failed","uncertain"].includes(d.phase))return null;
 const files=Array.isArray(d.files)?d.files:[],audio=files.find(f=>f.name==="Dialogo_ElevenLabs.mp3"&&f.mime==="audio/mpeg");
 if(!audio)return {allowed:false,reason:"No hay un MP3 confirmado. Recupera el audio antes de reanudar."};
 if(d.busyUntil>Date.now()||d.submitting)return {allowed:false,reason:"Hay una operación pendiente de verificar."};
 const total=d.p.images.length;
 let index=0;while(index<total&&files.some(f=>f.name.startsWith("Imagen_"+String(index+1).padStart(2,"0")+".")))index++;
 const video=files.some(f=>f.name==="Video_original.mp4");
 const cost=(d.estimate?.videoUsd??(d.p.resolution==="480p"?.9:1.44))+(d.estimate?.referenceUsd??0);
 if(video)return {allowed:true,phase:d.p.drive?"drive":"ready",index,remainingUsd:0,audioSaved:true};
 // A legacy ModelsLab image job is not compatible with Nano Banana 3. Only a stopped, known
 // legacy image job can be replaced after explicit consent. Never replace an uncertain call.
 const legacyImage=d.phase==="failed"&&index<total&&!d.imageEngine&&(d.providerId||d.url);
 if(d.phase==="uncertain")return {allowed:false,reason:"El proveedor pudo haber cobrado. Hay que verificar ese envío antes de repetirlo."};
 if(index<total){
  if(d.providerId&&!legacyImage)return {allowed:false,reason:"Existe una solicitud pendiente que debe verificarse antes de reintentar."};
  return {allowed:true,phase:"image-start",index,remainingUsd:Number(((total-index)*.10+cost).toFixed(2)),audioSaved:true,replacingLegacy:Boolean(legacyImage)};
 }
 if(d.providerId||d.url)return {allowed:true,phase:"video-wait",index,remainingUsd:0,audioSaved:true};
 return {allowed:true,phase:"video-start",index,remainingUsd:Number(cost.toFixed(2)),audioSaved:true};
}
export function resumeData(d,plan){
 if(!plan?.allowed)throw Error(plan?.reason||"El proyecto no está detenido.");
 return {...d,phase:plan.phase,imageIndex:plan.index,busyUntil:0,submitting:false,error:null,
  ...(plan.phase==="video-wait"?{}:{providerId:null,url:null}),
  ...(plan.replacingLegacy?{previousImageJob:{providerId:d.providerId??null,reason:d.error??null}}:{}),
  resumedAt:new Date().toISOString()};
}
