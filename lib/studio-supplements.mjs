import {generateText,Output,jsonSchema} from "ai";
import {VIDEO_MODEL,ID} from "./studio-media.mjs";
export const SUPPORT_DURATIONS=[5,6,7,8,9,10,11,12,13,14,15];
export function validateSupplement(x){
 if(!ID.test(x.parentId??"")||!ID.test(x.id??"")||x.id===x.parentId||!SUPPORT_DURATIONS.includes(x.duration)||!["existing","correct","new"].includes(x.imageMode)||!Array.isArray(x.selected)||x.selected.length<1||x.selected.length>4||x.selected.some(r=>!ID.test(r.projectId??"")||typeof r.name!=="string"||r.name.length>100)||new Set(x.selected.map(r=>r.projectId+"/"+r.name)).size!==x.selected.length||typeof x.prompt!=="string"||!x.prompt.trim()||x.prompt.length>6500)throw Error("Selecciona 1–4 imágenes, una duración de 5–15 s y un prompt.");
 if(x.imageMode!=="existing"&&(typeof x.imagePrompt!=="string"||!x.imagePrompt.trim()||x.imagePrompt.length>3500))throw Error("Describe la imagen nueva o la corrección.");
 return {id:x.id,parentId:x.parentId,duration:x.duration,imageMode:x.imageMode,selected:x.selected.map(r=>({projectId:r.projectId,name:r.name})),prompt:x.prompt.trim(),imagePrompt:x.imageMode==="existing"?"":x.imagePrompt.trim(),title:String(x.title??"Toma adicional").trim().slice(0,80)||"Toma adicional"};
}
export function supplementPayload(p,urls){
 if(!SUPPORT_DURATIONS.includes(p.duration)||!urls.length||urls.length>4||urls.length!==p.images.length)throw Error("Referencias o duración no válidas.");
 return {model_id:VIDEO_MODEL,prompt:p.prompt+"\nPreserve the exact authorized cast, original clothing and face, fixed geography and camera eyeline. No additional people. No captions or native dialogue. Only the requested movement. One continuous shot unless the request explicitly needs a cut.",init_image:urls,duration:p.duration,aspect_ratio:"9:16",resolution:p.resolution};
}
export function supplementEstimate(p){
 return {estimateOnly:true,videoUsd:Number(((p.resolution==="480p"?.9:1.44)*p.duration/15).toFixed(2)),imagesUsd:p.holdImages?0.1:0,audioReserveUsd:0};
}
export async function planSupplement({parent,request,duration,imageMode,selected,references=[]},generate=generateText){
 if(typeof request!=="string"||!request.trim()||request.length>1800||!SUPPORT_DURATIONS.includes(duration)||!["existing","correct","new"].includes(imageMode))throw Error("Describe la toma adicional y su duración.");
 const schema={type:"object",additionalProperties:false,required:["title","prompt","imagePrompt"],properties:{title:{type:"string"},prompt:{type:"string"},imagePrompt:{type:"string"}}};
 const context=JSON.stringify({story:{title:parent.title,cast:parent.cast??[],prompt:parent.prompt,dialogue:parent.dialogue?.map(t=>({speaker:t.speaker??t.voice,text:t.text}))},request,duration,imageMode,selected});
 const r=await generate({model:process.env.VMV_STUDIO_CHAT_MODEL||"openai/gpt-6.2-sol",system:"Eres el director de una toma adicional para una historia ya producida. No reescribas ni regeneres la historia. Usa exactamente las imágenes seleccionadas y el elenco autorizado. No añadas personajes ni cambies vestuario, geometría, podios o miradas. Escribe un prompt de movimiento claro en inglés para Minimax H3 Fast, duración pedida, vertical 9:16, sin audio, sin subtítulos. Si se pide corregir o crear una imagen, da también un prompt de edición de imagen, manteniendo todo salvo el cambio explícito. Si no, imagePrompt vacío. Título breve en español. Solo devuelve JSON.",messages:[{role:"user",content:[{type:"text",text:context},...references.flatMap(f=>[{type:"text",text:"Selected reference: "+f.name},{type:"image",image:f.bytes}])]}],output:Output.object({schema:jsonSchema(schema)}),maxOutputTokens:1800,maxRetries:0,abortSignal:AbortSignal.timeout(60000)});
 if(!r.output?.prompt?.trim())throw Error("No se pudo preparar el prompt.");
 return {title:r.output.title.slice(0,80),prompt:r.output.prompt.slice(0,6500),imagePrompt:r.output.imagePrompt.slice(0,3500)};
}
