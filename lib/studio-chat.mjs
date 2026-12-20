import {randomUUID} from "node:crypto";
import {generateText,Output,jsonSchema} from "ai";
import {validateProject,VOICES,plain} from "./studio-media.mjs";

export const CHAT_MODEL=process.env.VMV_STUDIO_CHAT_MODEL||"openai/gpt-6.2-sol";
const STORE="studio-chat-v1", KIND="drive", LOCK=120000;
const obj=(properties)=>({type:"object",additionalProperties:false,required:Object.keys(properties),properties});
const str={type:"string"}, arr=items=>({type:"array",items});
const draftSchema=obj({title:str,setting:str,referenceIds:arr(str),dialogue:arr(obj({voice:{type:"string",enum:Object.keys(VOICES)},text:str})),ending:str});
const messageSchema=obj({reply:str,draft:{anyOf:[draftSchema,{type:"null"}]}});
const planSchema=obj({images:arr(str),prompt:str});
const instructions=`Eres el director creativo de VMV Viral, en español, para Valdy. Escribes comedia de pareja con Leo y Luna, original, picante sin ser explícita, con gancho inmediato y remate inesperado de verdad, aproximadamente 15–20 segundos. No repitas el seguro de vida, ni historias ya hechas, ni fuerces el mismo tema. Evita relleno. Conversa con naturalidad y modifica solamente lo que el usuario pide. El diálogo tiene únicamente las palabras habladas y etiquetas de actuación ElevenLabs como [angry], [nervous], [sarcastic]; acciones y remate visual van en setting/ending. Mantén los nombres y voces: leo, luna, doctor (masculina, para secundarios masculinos). Usa los IDs reales de las referencias guardadas; si falta una, pide al usuario agregarla a la biblioteca, en lugar de inventarla. Para Leo y Luna incluye ambas referencias si ambos aparecen. Secundarios sin referencia pueden describirse en setting, siempre que tengan una voz disponible si hablan. Devuelve el guion completo en draft cuando propongas o revises uno, conservando literalmente las frases que el usuario aprobó o editó manualmente. El currentDraft es la versión vigente: las ediciones manuales prevalecen sobre mensajes anteriores; no las deshagas salvo petición explícita. Para preguntas generales o aprobación sin cambios devuelve draft:null y explica que debe pulsar Aprobar y producir; nunca afirmes que has generado medios. Si vuelve a pedir otro guion, crea un borrador diferente. `;
async function ai(schema,system,prompt,generate=generateText){
 const r=await generate({model:CHAT_MODEL,system,prompt,output:Output.object({schema:jsonSchema(schema)}),providerOptions:{openai:{reasoningEffort:"low"}},maxRetries:0,maxOutputTokens:3200,abortSignal:AbortSignal.timeout(90000)});
 return r.output;
}
export function cleanDraft(d,refs){
 if(!d||typeof d.title!=="string"||!d.title.trim()||d.title.length>100||typeof d.setting!=="string"||!d.setting.trim()||d.setting.length>3000||typeof d.ending!=="string"||d.ending.length>1000||!Array.isArray(d.dialogue)||d.dialogue.length<2||d.dialogue.length>20||!d.dialogue.every(t=>Object.hasOwn(VOICES,t.voice)&&typeof t.text==="string"&&t.text.trim()&&plain(t.text))||d.dialogue.reduce((n,t)=>n+t.text.length,0)>1600||!Array.isArray(d.referenceIds)||d.referenceIds.length<1||d.referenceIds.length>4||new Set(d.referenceIds).size!==d.referenceIds.length||!d.referenceIds.every(id=>refs.some(r=>r.id===id)))throw Error("Guion incompleto o referencias no disponibles. Revisa los personajes y pide un ajuste.");
 return {title:d.title.trim(),setting:d.setting.trim(),ending:d.ending.trim(),referenceIds:d.referenceIds,dialogue:d.dialogue.map(t=>({voice:t.voice,text:t.text.trim()}))};
}
export async function writeMessage(state,refs){
 return ai(messageSchema,instructions,JSON.stringify({characters:refs,currentDraft:state.draft?.script??null,conversation:state.messages}));
}
export function buildProject(draft,plan,drive){
 const d=draft.script;
 const lines=d.dialogue.map((t,i)=>`${i+1}. ${t.voice.toUpperCase()}: «${plain(t.text)}»`).join("\n");
 const p={id:draft.id,title:d.title,referenceIds:d.referenceIds,dialogue:d.dialogue,images:plan.images,prompt:plan.prompt+"\nEXACT dialogue in order (Spanish; do not add, replace or swap speakers):\n"+lines+"\nOnly the current speaker's mouth moves. Other characters silently react. No music, no captions, no extra dialogue. End with the scripted visual reaction.",drive,autoEdit:true,resolution:"768p",confirmed:true};
 validateProject(p);return p;
}
export async function planProject(draft,refs){
 return ai(planSchema,`You are the visual director of VMV Viral. Produce 2–3 (maximum 4) separate, high-quality image prompts and ONE complete 15-second video prompt for Minimax H3 Reference To Video Fast in vertical 9:16. Use the approved script without altering lines, order, actions, or speakers. Image prompts must describe the specific environment, lighting, wardrobe, positions, camera angle, expressions, actions, distinct shot framing, matching the stored character reference names. Never leave a blank reference background. Preserve exact original 2D stickman anatomy, linework, proportions and faces: Leo has a simple flat round white face, NO nose, black oval eyes, backward blue cap; Luna has her reference rose-shaped bun, lashes and earrings. No redesign, no 3D or realistic humans. Strong visual hook, warm colorful detailed scenery, medium and close-ups matched to the spoken turns, one continuous coherent setting unless the story demands a cut. For video give shot order and approximate timing, identify who speaks, who listens with mouth closed, looks and actions. Fit as much of the dialogue as possible into 15 seconds with natural pacing, no added speech. Native audio is discarded; animation is timed against separate ElevenLabs dialogue in post. Avoid collage, captions, watermarks, sudden zooms, and character substitution. Do not add the outro, the editor appends it later. Output image prompts each under 3000 chars and video prompt under 8500 chars.`,JSON.stringify({script:draft.script,characters:refs}));
}
const initial=()=>({messages:[],draft:null,busyUntil:0,approval:null,lastRequest:null});
const view=d=>({messages:d.messages,draft:d.draft,approval:d.approval?{revision:d.approval.revision,projectId:d.approval.projectId,status:d.approval.status}:null,busy:d.busyUntil>Date.now(),error:d.error??null});
export function createChatService({get,create,cas,list,start,write=writeMessage,plan=planProject,enabled=()=>process.env.VMV_STUDIO_ENABLE_PAID==="true"&&Boolean(process.env.MODELSLAB_API_KEY)}){
 async function row(){const r=await get(KIND,STORE);if(r)return r;try{return await create(KIND,STORE,initial());}catch(e){const existing=await get(KIND,STORE);if(existing)return existing;throw e;}}
 async function lock(r,change){if(r.data.busyUntil>Date.now())throw Error("Hay una solicitud en proceso. Espera o actualiza.");const next=await cas(r,{...r.data,...change,busyUntil:Date.now()+LOCK,error:null});if(!next)throw Error("El chat cambió. Actualiza.");return next;}
 async function save(r,change){const next=await cas(r,{...r.data,...change,busyUntil:0});if(!next)throw Error("El chat cambió. Actualiza.");return next;}
 async function refs(){return (await list("character")).map(c=>({id:c.id,name:c.data.name}));}
 async function message({text,requestId}) {
  if(typeof text!=="string"||!text.trim()||text.length>3000||typeof requestId!=="string"||!/^[a-z0-9-]{36}$/.test(requestId))throw Error("Mensaje inválido.");
  let r=await row();if(r.data.lastRequest===requestId)return view(r.data);
  // Once persisted, the same request never resubmits model inference.
  r=await lock(r,{lastRequest:requestId,messages:[...r.data.messages,{role:"user",text:text.trim()}].slice(-24)});
  try{
   const characters=await refs(), out=await write(r.data,characters);
   if(typeof out.reply!=="string"||!out.reply.trim())throw Error("Respuesta inválida.");
   const draft=out.draft?{id:randomUUID(),script:cleanDraft(out.draft,characters)}:r.data.draft;
   r=await save(r,{draft,messages:[...r.data.messages,{role:"assistant",text:out.reply.slice(0,3500)}].slice(-24),error:null});
  }catch(e){r=await save(r,{error:"No se pudo completar el mensaje. "+(e.message?.includes("Guion incompleto")?e.message:"Puedes enviar otra solicitud; no se reintentó automáticamente.")});}
  return view(r.data);
 }
 async function edit({revision,field,index,text,voice}){
  const r=await row(),d=r.data.draft;
  if(!d||d.id!==revision)throw Error("El guion cambió. Actualiza antes de editar.");
  if(r.data.busyUntil>Date.now())throw Error("Hay una solicitud en proceso. Espera o actualiza.");
  if(typeof text!=="string"||text.length>3000)throw Error("El texto no es válido.");
  const next=structuredClone(d.script);
  let label;
  if(["title","setting","ending"].includes(field)){
   next[field]=text;label={title:"Título",setting:"Escena",ending:"Final"}[field];
  }else if(field==="dialogue"&&Number.isInteger(index)&&index>=0&&index<next.dialogue.length&&Object.hasOwn(VOICES,voice)){
   next.dialogue[index]={voice,text};label="Diálogo "+(index+1);
  }else throw Error("Sección no válida.");
  const characters=await refs();
  // A switched lead speaker must have its real character reference.
  if(field==="dialogue"&&["leo","luna"].includes(voice)&&!next.referenceIds.includes(voice)&&characters.some(c=>c.id===voice)){
   if(next.referenceIds.length>=4)throw Error("El guion ya tiene cuatro referencias.");
   next.referenceIds.push(voice);
  }
  const script=cleanDraft(next,characters);
  if(JSON.stringify(script)===JSON.stringify(d.script))return view(r.data);
  const draft={id:randomUUID(),script};
  const messages=[...r.data.messages,{role:"user",text:"Edición manual guardada: "+label+". Usa la versión actual del guion y conserva mi cambio."}].slice(-24);
  const updated=await save(r,{draft,approval:null,messages,error:null});
  return view(updated.data);
 }
 async function approve({revision,confirmed,drive}){
  if(confirmed!==true)throw Error("Confirma la producción de pago.");
  let r=await row();const d=r.data.draft;
  if(!d||d.id!==revision)throw Error("El guion cambió. Revisa la versión actual.");
  const existing=await get("project",d.id);
  if(existing)return {chat:view(r.data),project:existing};
  if(!enabled())throw Error("Producción de pago desactivada.");
  if(drive&&!(await get("drive","drive-grant"))?.data?.grant)throw Error("Conecta Google Drive primero.");
  const previous=r.data.approval?.revision===revision?r.data.approval:null;
  r=await lock(r,{approval:previous??{revision,projectId:d.id,status:"planning"}});
  try{
   let p=previous?.project;
   if(!p){
    const characters=await refs();cleanDraft(d.script,characters);
    p=buildProject(d,await plan(d,characters),drive===true);
    // Persist the approved plan before submitting a production.
    const next=await cas(r,{...r.data,approval:{revision,projectId:d.id,status:"prepared",project:p}});if(!next)throw Error("El chat cambió. Actualiza.");r=next;
   }
   const project=await start(p);
   r=await save(r,{approval:{revision,projectId:d.id,status:"started",project:p},messages:[...r.data.messages,{role:"assistant",text:`Producción iniciada: ${d.script.title}. Puedes seguir el estado y descargar los archivos en Proyectos.`}].slice(-24),error:null});
   return {chat:view(r.data),project};
  }catch(e){r=await save(r,{error:"No se pudo iniciar: "+(e.message?.slice(0,250)||"error"),approval:{...r.data.approval,status:"paused"}});return {chat:view(r.data),project:null};}
 }
 return {async load(){return view((await row()).data);},message,edit,approve};
}
