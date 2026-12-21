import {normalizeCastSlots} from "./studio-format.mjs";
import {createHash} from "node:crypto";
export const VIDEO_MODEL="h3-minimax-ref-to-video-fast",IMAGE_MODEL="google/gemini-nano-banana-3",DURATION=15;
export const VOICES={leo:"kIyh6OkdYnM02DNUILKo",luna:"nTkjq09AuYgsNR8E4sDe",doctor:"NDcVpQJv7Naa7ZKrqtEk"};
export const ID=/^[a-z0-9][a-z0-9-]{0,63}$/;
export function validateProject(x){
 if(!x||!ID.test(x.id)||typeof x.title!=="string"||!x.title.trim()||x.title.length>100||!Array.isArray(x.images)||x.images.length<2||x.images.length>4||!x.images.every(p=>typeof p==="string"&&p.trim()&&p.length<=3500)||typeof x.prompt!=="string"||!x.prompt.trim()||x.prompt.length>12000||!Array.isArray(x.dialogue)||x.dialogue.length<2||x.dialogue.length>20)throw Error("Revisa el título, guion y 2–4 tomas.");
 const audioMode=x.audioMode??"generate";
 if(!["generate","none","reuse"].includes(audioMode)||audioMode==="reuse"&&(!ID.test(x.audioSourceId??"")||x.audioSourceId===x.id))throw Error("Modo de audio o proyecto de origen inválido.");
 const dialogue=x.dialogue.map(d=>{const valid=/^[a-zA-Z0-9]{15,32}$/.test(VOICES[d.voice]||d.voice);if((audioMode==="generate"&&!valid)||typeof d.text!=="string"||!d.text.trim())throw Error("Voz o texto inválido.");return {voice:valid?(VOICES[d.voice]||d.voice):"",text:d.text.trim(),...(typeof d.speaker==="string"&&/^[a-zA-Z0-9_-]{1,48}$/.test(d.speaker)?{speaker:d.speaker}:{})};});
 const referenceIds=Array.isArray(x.referenceIds)?x.referenceIds:[x.referenceId];
 if(dialogue.reduce((s,d)=>s+d.text.length,0)>1600||(!Array.isArray(x.cast)&&referenceIds.length<1)||referenceIds.length>4||new Set(referenceIds).size!==referenceIds.length||!referenceIds.every(v=>typeof v==="string"&&ID.test(v)))throw Error("Selecciona entre 1 y 4 referencias distintas.");
 if(x.format==="court"&&(!Array.isArray(x.cast)||x.cast.length!==3||!["left","right","judge"].every(slot=>x.cast.filter(c=>c.slot===slot).length===1)||x.cast.find(c=>c.slot==="judge")?.referenceId!=="jueza-ana"||!Array.isArray(x.videoPrompts)||x.videoPrompts.length!==2||!x.videoPrompts.every(v=>typeof v==="string"&&v.length<=12000)||x.images.length!==4))throw Error("Juicio inválido: tres personajes fijos y cuatro vistas obligatorias.");
 return {id:x.id,title:x.title.trim(),images:x.images,prompt:x.prompt,dialogue,referenceId:referenceIds[0],...(referenceIds.length!==1?{referenceIds}:{}),drive:x.drive===true,...(x.autoEdit===true&&audioMode!=="none"?{autoEdit:true}:{}),...(x.sceneMode===true&&audioMode==="generate"?{sceneMode:true}:{}),resolution:x.resolution==="480p"?"480p":"768p",...(x.holdImages===true?{holdImages:true}:{}),...(audioMode!=="generate"?{audioMode}:{}),...(audioMode==="reuse"?{audioSourceId:x.audioSourceId}:{}),...(Array.isArray(x.cast)?{cast:normalizeCastSlots(x.cast,x.format)}:{}),...(x.format==="court"&&Array.isArray(x.videoPrompts)&&x.videoPrompts.length===2&&x.videoPrompts.every(v=>typeof v==="string"&&v.length<=12000)?{format:"court",videoPrompts:x.videoPrompts,holdImages:true}:{})};
}
export function estimate(p){if(p.sceneMode)return {estimateOnly:true,variable:true,shots:p.dialogue.length,sourceSecondsMin:p.dialogue.length*5,sourceSecondsMax:p.dialogue.length*10,description:"Costo variable por tomas y correcciones; no es una cotización de 15 s."};return {videoUsd:(p.resolution==="480p"?.9:1.44)*(p.productionPlan?p.productionPlan.reduce((s,v)=>s+v.duration,0)/15:p.format==="court"?2:1),imagesUsd:p.images.length*.10,audioReserveUsd:p.audioMode&&p.audioMode!=="generate"?0:p.dialogue.reduce((s,d)=>s+d.text.length,0)>800?.6:.3,referenceUsd:Math.max(0,p.images.length-2)*.01,estimateOnly:true};}
export function projectHash(p){return createHash("sha256").update(JSON.stringify(p)).digest("hex");}
export function videoPayload(p,urls){if(urls.length!==p.images.length)throw Error("Faltan referencias.");return {model_id:VIDEO_MODEL,prompt:p.prompt+"\nMaintain the exact character identities and screen positions. Use the reference images as separate shots, never a collage. No extra dialogue. Only the current speaker moves their mouth.",init_image:urls,duration:15,aspect_ratio:"9:16",resolution:p.resolution};}
const time=t=>{const ms=Math.max(0,Math.round(t*1000));return [Math.floor(ms/3600000),Math.floor(ms/60000)%60,Math.floor(ms/1000)%60].map(n=>String(n).padStart(2,"0")).join(":")+","+String(ms%1000).padStart(3,"0")};
export const plain=t=>t.replace(/\[[^\]]+\]/g,"").trim();
export function srt(dialogue,segments,duration){if(!Array.isArray(segments)||segments.length!==dialogue.length||!segments.every((s,i)=>s.index===i&&Number.isFinite(s.start)&&Number.isFinite(s.end)&&s.end>s.start&&s.end<=duration+.15))return null;return segments.map((s,i)=>i+1+"\n"+time(s.start)+" --> "+time(Math.min(duration,s.end))+"\n"+plain(dialogue[i].text)).join("\n\n")+"\n";}
export function muteMp4(input){
 const b=Buffer.from(input);let audio=0,video=0;
 function atoms(start,end,fn){let off=start;while(off+8<=end){let size=b.readUInt32BE(off),header=8;if(size===1){if(off+16>end)throw Error("MP4 inválido");size=Number(b.readBigUInt64BE(off+8));header=16;}else if(size===0)size=end-off;if(size<header||off+size>end||!Number.isSafeInteger(size))throw Error("MP4 inválido");fn(b.toString("ascii",off+4,off+8),off,off+header,off+size);off+=size;}if(off!==end)throw Error("MP4 inválido");}
 atoms(0,b.length,(type,o,s,e)=>{if(type==="moof")throw Error("MP4 fragmentado: requiere FFmpeg.");if(type==="moov")atoms(s,e,(t,a,x,y)=>{if(t==="mvex")throw Error("MP4 fragmentado: requiere FFmpeg.");if(t!=="trak")return;let handler="";atoms(x,y,(t2,a2,x2,y2)=>{if(t2==="mdia")atoms(x2,y2,(t3,a3,x3,y3)=>{if(t3==="hdlr"&&x3+12<=y3)handler=b.toString("ascii",x3+8,x3+12);});});if(handler==="soun"){b.write("free",a+4,4,"ascii");audio++;}if(handler==="vide")video++;});});
 if(!video)throw Error("MP4 sin pista de video.");return {bytes:b,removed:audio};
}

export function reusableAudio(project,source){
 if(!source?.p||!source.files?.some(f=>f.name==="Dialogo_ElevenLabs.mp3"&&f.mime==="audio/mpeg")||!Number.isFinite(source.audioDuration)||source.audioDuration<=0)throw Error("El proyecto seleccionado no tiene un audio confirmado.");
 const normalized=t=>plain(t).replace(/\s+/g," ").trim();
 if(project.dialogue.length!==source.p.dialogue?.length||!project.dialogue.every((t,i)=>normalized(t.text)===normalized(source.p.dialogue[i].text)))throw Error("El guion no coincide exactamente con el audio anterior. Usa el guion original o elige Sin generar voz para editar tú.");
 return {duration:source.audioDuration,timed:source.files.some(f=>f.name==="Subtitulos.srt")};
}
