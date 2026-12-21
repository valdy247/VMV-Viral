import {assertReferences,SCENE_STYLE_LOCK} from "./studio-cast-readiness.mjs";
import {randomUUID} from "node:crypto";
import {generateText,Output,jsonSchema} from "ai";
import {validateProject,VOICES,plain,projectHash} from "./studio-media.mjs";
import {RETENTION_GUIDE} from "./studio-retention.mjs";
import {resolveCast,VOICE_ID,JUDGE_VOICE,fixedVoice,voiceProblems} from "./studio-voices.mjs";
import {COURT_RULE,courtImages,courtVideoPrompts,courtCastText} from "./studio-court.mjs";
import {storyFormat,scopedMemory,normalizeCastSlots,normalizeStory} from "./studio-format.mjs";
import {CAMERA_GUIDE} from "./studio-cinema.mjs";

export const CHAT_MODEL=process.env.VMV_STUDIO_CHAT_MODEL||"openai/gpt-6.2-sol";
const STORE="studio-chat-v1", KIND="drive", LOCK=120000;
const obj=(properties)=>({type:"object",additionalProperties:false,required:Object.keys(properties),properties});
const str={type:"string"}, arr=items=>({type:"array",items});
const castSchema=obj({key:str,name:str,description:str,referenceId:str,gender:str,language:str,accent:str,age:str,slot:{type:"string",enum:["left","right","judge","other"]}});
const draftSchema=obj({title:str,setting:str,format:{type:"string",enum:["general","court"]},cast:arr(castSchema),referenceIds:arr(str),dialogue:arr(obj({voice:str,text:str})),ending:str});
const messageSchema=obj({reply:str,draft:{anyOf:[draftSchema,{type:"null"}]},lessons:arr(str)});
const planSchema=obj({images:arr(str),prompt:str,continuity:obj({physicalLogic:{type:"boolean"},revealCoherent:{type:"boolean"},speakerContinuity:{type:"boolean"},issues:arr(str)}),retention:obj({hook:{type:"boolean"},curiosity:{type:"boolean"},payoff:{type:"boolean"},pacing:{type:"boolean"},issues:arr(str)})});
export const DEFAULT_LESSONS=[
 "La lógica espacial es obligatoria: si Leo cuelga un cuadro, debe estar frente a la pared y a su alcance; no arrodillado frente a Luna lejos de la pared. Mantén posiciones, miradas, herramientas y acciones físicamente posibles en todos los planos.",
 "En chistes de doble sentido, oculta la acción real con primeros planos y encuadres que excluyan las manos o herramientas; revela la acción en un plano abierto coherente, sin cambiar mágicamente la posición de los personajes.",
 "El remate debe entenderse al descubrir la acción real: todas las frases anteriores tienen que tener sentido con esa acción. Evita dobles sentidos forzados y finales que necesiten explicación.",
 "Conserva el diseño reconocible de Leo: cabeza blanca redonda y plana, ojos negros ovalados y sin nariz. Usa la referencia de cada personaje, no la rediseñes."
];
const MAX_LESSONS=96,MAX_RULE_LENGTH=400;
const POLICY_RULES=["Identidad y reparto: solo personajes expresamente autorizados en el guion; nombres, diseño, voz y posiciones fijas. No inventar personas, espectadores o siluetas.","El formato del proyecto prevalece: Leo y Luna solo en sus historias; un juicio conserva Jueza Ana y sus dos litigantes. No forzar un chiste en un caso serio.","Reutilizar material sin generar por intervención. La revisión visual humana, si se pide, detiene pago de audio/video hasta aprobar; no regenerar por iniciativa propia."];
const memoryOf=d=>Array.isArray(d.memory)?d.memory:[...DEFAULT_LESSONS,...POLICY_RULES];
const normalizeRule=s=>s.trim().replace(/\s+/g," ");
export function mergeLessons(memory,lessons){
 const rules=[...memory];let added=0,full=false;
 for(const raw of Array.isArray(lessons)?lessons:[]){
  if(typeof raw!=="string")continue;const rule=normalizeRule(raw);
  if(!rule||rule.length>MAX_RULE_LENGTH||rules.some(r=>r.toLocaleLowerCase()===rule.toLocaleLowerCase()))continue;
  if(rules.length>=MAX_LESSONS){full=true;continue;}
  rules.push(rule);added++;
 }
 return {rules,added,full};
}
export function checkContinuity(plan){
 const c=plan?.continuity;
 if(!c||!Array.isArray(c.issues)||![c.physicalLogic,c.revealCoherent,c.speakerContinuity].every(v=>v===true)||c.issues.length){
  const issues=Array.isArray(c?.issues)?c.issues.filter(v=>typeof v==="string").slice(0,3):[];
  throw Error("Revisión de coherencia: "+(issues.length?issues.join(" · ").slice(0,520):"Hay una contradicción de posiciones, revelación o interlocutores. Corrige el guion antes de producir."));
 }
 const r=plan?.retention;
 if(!r||!Array.isArray(r.issues)||![r.hook,r.curiosity,r.payoff,r.pacing].every(v=>v===true)||r.issues.length){
  const issues=Array.isArray(r?.issues)?r.issues.filter(v=>typeof v==="string").slice(0,3):[];
  throw Error("Revisión de retención: "+(issues.length?issues.join(" · ").slice(0,520):"El gancho, la curiosidad, el remate o el ritmo necesitan un ajuste."));
 }
 return plan;
}
const instructions=`Eres el director creativo de VMV Viral, en español, para Valdy. El chat tiene un único proyecto; no mezcles historias ni personajes de otros chats. Escribe el género que se solicita. Para Leo y Luna usa sus referencias/voces habituales solo si el usuario los pide. El formato viene determinado por el servidor para esta solicitud, no lo cambies. Para historias normales, incluyendo Leo y Luna, todos los slots son "other", nunca roles de tribunal; la posición izquierda/derecha de una persona es solo puesta en escena descrita en setting. Mantén los nombres reales o nombres de ficción específicos del guion. Para cualquier género, cast contiene TODOS y SOLO los personajes autorizados, con key única, name, descripción física y ropa, referenceId existente si disponible (cadena vacía si nuevo), gender (male/female), language (es/en), accent en inglés según nacionalidad (mexican, cuban, etc.), age (young/middle_aged/old), slot (según el formato autorizado). No inventes IDs de voz o referencia; el servidor busca voces reales según estos filtros; si corresponde una jueza del formato juicio, fija Ángela. dialogue.voice es la key del personaje del cast; nunca una voz inventada, nunca repetir personaje como otro. referenceIds contiene las referencias reales utilizadas, si existen. Si no hay referencia de un personaje nuevo, asigna referenceId vacío, descríbelo con precisión y pide al usuario crear su referencia en Elenco (el botón permite aprobarla y guardarla). No afirmes que ya existe ni generes imágenes desde el chat de texto. Antes de aprobar imágenes TODOS los personajes del elenco deben tener una referencia visual propia y guardada. No basta asignar voces. La duración final depende de la voz. Gancho inicial, conflicto claro, revelación coherente; final debatible si se solicita. La comedia no es obligatoria. Para otras historias aplica el tono pedido y un remate lógico si corresponde. No cambies las frases aprobadas o editadas salvo petición explícita. Las acciones van en setting/ending, las palabras habladas con etiquetas de actuación en dialogue. Si preguntan algo general devuelve draft:null. No afirmes que se generaron medios. Las reglas aprendidas son orientaciones sujetas al formato y a la última petición: no introducen personajes, no autorizan gasto extra ni imponen pausas o revisiones. Aprende solo correcciones generales explícitas, hasta 400 caracteres, sin repetir. No inventes correcciones. Pauta flexible: ${RETENTION_GUIDE}.`;
async function ai(schema,system,prompt,generate=generateText){
 const r=await generate({model:CHAT_MODEL,system,prompt,output:Output.object({schema:jsonSchema(schema)}),providerOptions:{openai:{reasoningEffort:"low"}},maxRetries:0,maxOutputTokens:3200,abortSignal:AbortSignal.timeout(90000)});
 return r.output;
}
export function cleanDraft(d,refs,expectedFormat){
 if(expectedFormat==="general"&&d?.format==="court")throw Error("Este guion debe ser una historia normal, no un juicio.");
 if(expectedFormat==="court"&&d?.format!=="court")throw Error("El guion solicitado debe usar el formato de juicio.");
 if(!d||typeof d.title!=="string"||!d.title.trim()||d.title.length>100||typeof d.setting!=="string"||!d.setting.trim()||d.setting.length>3000||typeof d.ending!=="string"||d.ending.length>1000||!Array.isArray(d.dialogue)||d.dialogue.length<2||d.dialogue.length>12||!d.dialogue.every(t=>(d.cast?.some(c=>c.key===t.voice)||Object.hasOwn(VOICES,t.voice))&&typeof t.text==="string"&&t.text.trim()&&plain(t.text))||d.dialogue.reduce((n,t)=>n+t.text.length,0)>1600||!Array.isArray(d.referenceIds)||(!d.cast&&d.referenceIds.length<1)||d.referenceIds.length>4||new Set(d.referenceIds).size!==d.referenceIds.length||!d.referenceIds.every(id=>refs.some(r=>r.id===id)))throw Error("Guion incompleto o referencias no disponibles. Revisa los personajes y pide un ajuste.");
 const cast=Array.isArray(d.cast)?normalizeCastSlots(d.cast,d.format):null;
 if(cast){
  if(cast.length<2||cast.length>4||new Set(cast.map(c=>c.key)).size!==cast.length||!cast.every(c=>typeof c.key==="string"&&/^[a-zA-Z0-9_-]{1,48}$/.test(c.key)&&typeof c.name==="string"&&c.name.length<=80&&c.name&&typeof c.description==="string"&&c.description.length<=450&&c.description&&(!c.referenceId||d.referenceIds.includes(c.referenceId)))||!d.dialogue.every(t=>cast.some(c=>c.key===t.voice)))throw Error("Elenco inválido; usa solamente los personajes autorizados.");
  if(d.format==="court"&&(cast.length!==3||!["left","right","judge"].every(slot=>cast.filter(c=>c.slot===slot).length===1)||cast.find(c=>c.slot==="judge")?.referenceId!=="jueza-ana"))throw Error("El juicio requiere dos litigantes y Jueza Ana en sus tres posiciones fijas.");
 }
 return {title:d.title.trim(),setting:d.setting.trim(),ending:d.ending.trim(),referenceIds:d.referenceIds,dialogue:d.dialogue.map(t=>({voice:t.voice,text:t.text.trim()})),...(cast?{format:d.format==="court"?"court":"general",cast}: {})};
}
export async function writeMessage(state,refs){
 const format=storyFormat(state.messages.filter(m=>m.role==="user").at(-1)?.text,state.draft?.script);
 const sameFormat=!state.draft||(state.draft.script?.format??"general")===format;
 const schema=structuredClone(messageSchema),props=schema.properties.draft.anyOf[0].properties;
 props.format.enum=[format];props.cast.items.properties.slot.enum=format==="court"?["left","right","judge"]:["other"];
 const formatRules=format==="court"?"FORMATO JUICIO autorizado. EXACTAMENTE tres personajes: dos litigantes y Jueza Ana con referencia jueza-ana. "+COURT_RULE:"FORMATO GENERAL autorizado. Cada slot debe ser other. No uses podios, tribunal, juez ni reglas del juzgado por defecto; usa el lugar y los personajes solicitados.";
 return ai(schema,instructions+" "+formatRules,JSON.stringify({format,characters:refs,currentDraft:sameFormat?normalizeStory(state.draft?.script)??null:null,conversation:sameFormat?state.messages:state.messages.slice(-1),memory:scopedMemory(memoryOf(state),format)}));
}
export function buildProject(draft,plan,drive,{audioMode="generate",audioSourceId}={}){
 const d=normalizeStory(draft.script);
 const lines=d.dialogue.map((t,i)=>`${i+1}. ${(d.cast?.find(c=>c.key===t.voice)?.name??t.voice).toUpperCase()}: «${plain(t.text)}»`).join("\n");
 const cast=d.cast;if(audioMode==="generate"&&cast&&voiceProblems(cast,d.dialogue).length)throw Error("Asigna una voz distinta a: "+voiceProblems(cast,d.dialogue).map(v=>v.name).join(", "));const dialogue=cast?d.dialogue.map(t=>{const c=cast.find(c=>c.key===t.voice);if(audioMode==="generate"&&!VOICE_ID.test(c?.voice??""))throw Error("Selecciona una voz real para "+c?.name);return {voice:c.voice??"",text:t.text,speaker:c.key};}):d.dialogue;
 const p={id:draft.id,title:d.title,referenceIds:d.referenceIds,dialogue,images:d.format==="court"?courtImages(cast):plan.images,prompt:plan.prompt+"\nApproved setting: "+d.setting+"\nApproved ending: "+d.ending+"\nEXACT dialogue in order (Spanish; do not add, replace or swap speakers):\n"+lines+"\nOnly the current speaker's mouth moves. Other characters silently react. No music, no captions, no extra dialogue. End with the scripted visual reaction.",drive,sceneMode:false,autoEdit:audioMode!=="none",resolution:"768p",confirmed:true,...(audioMode!=="generate"?{audioMode}:{}),...(audioMode==="reuse"?{audioSourceId}:{}),...(cast?{cast}:{}),...(d.format==="court"?{format:"court",videoPrompts:courtVideoPrompts(cast,d.dialogue,d.ending)}:{})};
 validateProject(p);return p;
}
export async function planProject(draft,refs,memory=DEFAULT_LESSONS){
 if(draft.script.format==="court")return {images:courtImages(draft.script.cast),prompt:COURT_RULE+"\n"+courtCastText(draft.script.cast)};
 return ai(planSchema,`You are the visual director of VMV Viral. This is a GENERAL story, not a court production. Use only its actual location and spatial layout. Never import the court template or courtroom roles. Produce 2–4 detailed staging image briefs and one complete spatial story treatment for ONE 15-second source video animated with Minimax H3 Fast in vertical 9:16. The server creates only these 2–4 reference images and sends them together in one video request. Group consecutive dialogue turns into shared shots with both speakers visible when appropriate; never request a separate video per line. Use the approved script without altering lines, order, actions, or speakers. Image prompts are single static frames, NOT multi-beat video instructions. Start each prompt with the visual style requirement: ${SCENE_STYLE_LOCK}. Establish a clear spatial map (who sits/stands where, screen direction, facing/eyelines, foreground/midground/background and occlusion). In vehicle scenes keep driver and passenger seated on the correct sides, officer outside, car shapes stylized. Prefer a useful clear medium/close shot that shows the spoken interaction; object-only shots are optional and must serve the story, never serve as a master for other shots. For each image list ONLY the visible characters with their exact stored names/IDs, what each is doing and the specific camera angle. Avoid stacking contradictory viewpoints or sequential actions into a still. Image prompts must describe the specific illustrated environment, lighting, wardrobe, positions, camera angle, expressions, actions, distinct shot framing, matching the stored character reference names. Never leave a blank reference background. Only include actors explicitly in the approved cast. No bystanders or extra figures. Preserve exact original 2D stickman anatomy, linework, proportions and faces (if present): Leo has a simple flat round white face, NO nose, black oval eyes, backward blue cap; Luna has her reference rose-shaped bun, lashes and earrings. No redesign, no 3D or realistic humans. Strong visual hook, warm colorful detailed scenery, medium and close-ups matched to the spoken turns, one continuous coherent setting unless the story demands a cut. For video give shot order and approximate timing, identify who speaks, who listens with mouth closed, looks and actions. The editor reuses portions of ONE 15-second source clip, trims, slows, or extends suitable footage to match the full ElevenLabs audio; final duration follows actual voice timing. Give each speaker useful mouth-motion coverage across shared shots and keep the listener silent. Include reactions, suspense and essential transitions in this one source; do not request supplementary generation. No added speech. Native audio is discarded; animation is timed against separate ElevenLabs dialogue in post. Avoid collage, captions, watermarks, sudden zooms, and character substitution. Do not add the outro, the editor appends it later. Apply the owner's learned rules in memory. BEFORE finalizing the prompts, mentally stage the complete scene: define the room layout, each character’s relative position, facing direction, what each hand can reach, which objects are already present and what the camera conceals. The reveal must be physically possible from the preceding shots; no teleporting, magically appearing props, duplicated windows or geometry, or unexplained changes in position. Hide the true activity with framing, not a physically false pose. For ambiguous jokes, every preceding line must still make sense after the reveal. If camera framing or a plausible unspoken movement solves ambiguity, incorporate it consistently into every relevant image and video prompt, preserving the approved dialogue. If the approved story cannot be staged coherently without changing its action, dialogue, or ending, report the blocking issue in Spanish in continuity. Set each continuity flag true only after inspecting the planned shots against the script and learned rules; issues must be empty only if all three checks pass. Do not pretend a contradiction is solved. If blocked, return empty images and prompt so production cannot proceed. Cinematic direction: ${CAMERA_GUIDE} Audience retention guide: ${RETENTION_GUIDE}. Build the hook into the first spoken line or immediately legible visual conflict; no opening establishing shot that delays the story. Plan the escalation and delay the reveal until it matters. Use tight framing early and a clear reveal or reaction shot at the end. Where useful, state specific visible actions suitable for a subtle post-produced sound effect (the separate editor adds them; do not request native sound). Check the planned hook, curiosity, payoff and pacing against the approved story; set retention flags only when these goals are met, with Spanish issues for genuine blockers. Timings are flexible, do not reject an intentional comic pause or a shorter story. If retention can be improved by staging/camera alone, do so rather than block. If an essential problem requires changing approved dialogue or the ending, return the issue and no prompts. Output image prompts each under 3000 chars and video treatment under 6500 chars.`,JSON.stringify({script:normalizeStory(draft.script),characters:refs,memory:scopedMemory(memory,"general")}));
}
const initial=()=>({messages:[],draft:null,busyUntil:0,approval:null,lastRequest:null,memory:[...DEFAULT_LESSONS]});
const view=d=>({messages:d.messages,draft:d.draft?{...d.draft,script:normalizeStory(d.draft.script)}:null,memory:memoryOf(d),approval:d.approval?{revision:d.approval.revision,projectId:d.approval.projectId,status:d.approval.status}:null,busy:d.busyUntil>Date.now(),error:d.error??null,characterCandidate:d.characterCandidate?.revision===d.draft?.id?d.characterCandidate:null});
export function createChatService({get,create,cas,list,start,scope=null,generateCharacterReference,publishCharacterReference,resolveVoices=resolveCast,write=writeMessage,plan=planProject,enabled=()=>process.env.VMV_STUDIO_ENABLE_PAID==="true"&&Boolean(process.env.MODELSLAB_API_KEY)}){
 const key=scope?"director-"+scope:STORE;
 async function row(){const r=await get(KIND,key);if(r)return r;const legacy=scope?await get(KIND,STORE):null;try{return await create(KIND,key,{...initial(),...(legacy?{memory:mergeLessons(memoryOf(legacy.data),POLICY_RULES).rules}:{})});}catch(e){const existing=await get(KIND,key);if(existing)return existing;throw e;}}
 async function lock(r,change,ttl=LOCK){if(r.data.busyUntil>Date.now())throw Error("Hay una solicitud en proceso. Espera o actualiza.");const next=await cas(r,{...r.data,...change,busyUntil:Date.now()+ttl,error:null});if(!next)throw Error("El chat cambió. Actualiza.");return next;}
 async function save(r,change){const next=await cas(r,{...r.data,...change,busyUntil:0});if(!next)throw Error("El chat cambió. Actualiza.");return next;}
 async function shareRules(lessons,remove=false){
  if(!scope||!lessons.length)return;
  for(let i=0;i<3;i++){
   const r=await get(KIND,STORE);if(!r)return;
   const old=memoryOf(r.data),rules=remove?old.filter(x=>!lessons.includes(x)):mergeLessons(old,lessons).rules;
   if(JSON.stringify(old)===JSON.stringify(rules))return;
   if(await cas(r,{...r.data,memory:rules}))return;
  }
 }
 async function refs(){return (await list("character")).map(c=>({id:c.id,name:c.data.name,description:c.data.description??""}));}
 async function message({text,requestId}) {
  if(typeof text!=="string"||!text.trim()||text.length>3000||typeof requestId!=="string"||!/^[a-z0-9-]{36}$/.test(requestId))throw Error("Mensaje inválido.");
  let r=await row();if(r.data.lastRequest===requestId)return view(r.data);
  // Once persisted, the same request never resubmits model inference.
  r=await lock(r,{lastRequest:requestId,messages:[...r.data.messages,{role:"user",text:text.trim()}].slice(-24)});
  try{
   const characters=await refs(), out=await write(r.data,characters);
   if(typeof out.reply!=="string"||!out.reply.trim())throw Error("Respuesta inválida.");
   const learned=mergeLessons(memoryOf(r.data),out.lessons);await shareRules(Array.isArray(out.lessons)?out.lessons:[]);
   let draft=r.data.draft,draftError=null;
   if(out.draft&&scope&&r.data.approval?.status==="started"){draftError="Este proyecto ya tiene producción. Usa Corregir imagen para los ajustes visuales o crea un proyecto nuevo.";}else if(out.draft){try{const script=cleanDraft(out.draft,characters,storyFormat(text,r.data.draft?.script));
    if(script.cast){const previous=r.data.draft?.script?.cast??[];script.cast=await resolveVoices(script.cast.map(c=>{const old=previous.find(v=>v.key===c.key&&v.name===c.name&&["gender","language","accent","age","referenceId"].every(k=>v[k]===c[k]));return old?{...c,voice:old.voice,voiceName:old.voiceName,preview:old.preview,voiceMatch:old.voiceMatch,suggestedVoice:old.suggestedVoice}:c;})).catch(()=>script.cast.map(c=>({...c,voice:fixedVoice(c)??c.voice??"",voiceName:fixedVoice(c)?(fixedVoice(c)===JUDGE_VOICE?"Ángela":c.name):c.voiceName??"Selecciona una voz",voiceMatch:"pendiente"})));}
    draft={id:randomUUID(),script};}catch(e){draftError=e.message;}}
   const note=learned.added?"\n\nMemoria actualizada: "+learned.added+" regla(s) aprendida(s).":"";
   r=await save(r,{draft,memory:learned.rules,...((out.draft||learned.added)&&r.data.approval?.status!=="started"?{approval:null}:{}),messages:[...r.data.messages,{role:"assistant",text:out.reply.slice(0,3300)+note}].slice(-24),error:[draftError,learned.full?"Memoria llena. Revisa las reglas guardadas para añadir más.":null].filter(Boolean).join(" · ")||null});
  }catch(e){r=await save(r,{error:"No se pudo completar el mensaje. "+(e.message?.includes("Guion incompleto")?e.message:"Puedes enviar otra solicitud; no se reintentó automáticamente.")});}
  return view(r.data);
 }
 async function edit({revision,field,index,text,voice}){
  const r=await row(),d=r.data.draft;
  if(!d||d.id!==revision)throw Error("El guion cambió. Actualiza antes de editar.");
  if(scope&&r.data.approval?.status==="started")throw Error("El guion ya está en producción; puedes corregir las imágenes antes de continuar.");
  if(r.data.busyUntil>Date.now())throw Error("Hay una solicitud en proceso. Espera o actualiza.");
  if(typeof text!=="string"||text.length>3000)throw Error("El texto no es válido.");
  const next=structuredClone(d.script);
  let label;
  if(["title","setting","ending"].includes(field)){
   next[field]=text;label={title:"Título",setting:"Escena",ending:"Final"}[field];
  }else if(field==="dialogue"&&Number.isInteger(index)&&index>=0&&index<next.dialogue.length&&(next.cast?.some(c=>c.key===voice)||Object.hasOwn(VOICES,voice))){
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
 async function voiceContext(r,revision){
  const d=r.data.draft;
  if(!d||d.id!==revision||r.data.busyUntil>Date.now())throw Error("El guion cambió o está ocupado.");
  let project=null;
  if(r.data.approval?.status==="started"){
   project=await get("project",r.data.approval.projectId);
   if(project?.data.phase!=="images-review"||project.data.imagesApproved||project.data.busyUntil>Date.now()||project.data.submitting)throw Error("Solo puedes cambiar voces antes de iniciar el audio.");
  }
  const script=structuredClone(normalizeStory(d.script));if(project?.data.p.cast)script.cast=structuredClone(project.data.p.cast);
  return {d,script,project};
 }
 async function saveVoices(r,{d,script,project}){
  if(project){
   const p={...project.data.p,cast:script.cast,dialogue:project.data.p.dialogue.map(t=>({...t,voice:script.cast.find(c=>c.key===t.speaker)?.voice??t.voice}))};
   const updated=await cas(project,{...project.data,p,hash:projectHash(p)});if(!updated)throw Error("El proyecto cambió; actualiza antes de continuar.");
   return view((await save(r,{draft:{id:d.id,script},error:null})).data);
  }
  // Keep the revision for voice-only edits so an approved character preview remains valid.
  return view((await save(r,{draft:{id:d.id,script},approval:null,error:null})).data);
 }
 async function retryVoices({revision}){
  let r=await row();const context=await voiceContext(r,revision);if(!context.script.cast?.length)throw Error("No hay elenco para asignar.");
  r=await lock(r,{},240000);
  try{context.script.cast=await resolveVoices(context.script.cast);return await saveVoices(r,context);}
  catch(e){await save(r,{error:"No se pudo consultar la biblioteca de voces. Revisa la conexión de ElevenLabs."});throw e;}
 }
 async function voice({revision,key,selected,confirmed}){
  let r=await row();const context=await voiceContext(r,revision),script=context.script,c=script.cast?.find(x=>x.key===key);
  if(!c||fixedVoice(c)||!VOICE_ID.test(selected?.id??"")||script.cast.some(x=>x.key!==key&&x.voice===selected.id))throw Error("Voz no válida, fija o repetida.");
  r=await lock(r,{});
  try{const {getStudioVoice,addSharedVoice}=await import("./studio-voices.mjs");
  const v=selected.ownerId&&confirmed===true?await addSharedVoice(selected):await getStudioVoice(selected.id);
  if(script.cast.some(x=>x.key!==key&&x.voice===v.id))throw Error("Esta voz ya está asignada a otro personaje.");
  Object.assign(c,{voice:v.id,voiceName:v.name,preview:v.preview,voiceMatch:"manual",suggestedVoice:null});
  return await saveVoices(r,context);
  }catch(e){await save(r,{error:"No se confirmó el cambio de voz; no se reintentará automáticamente."});throw e;}
 }
 async function generateCharacter({revision,key,description,styleIds,requestId,confirmed}){
  if(confirmed!==true)throw Error("Confirma una sola generación de imagen.");
  if(!generateCharacterReference||typeof requestId!=="string"||!/^[0-9a-f-]{36}$/.test(requestId)||typeof description!=="string"||!description.trim()||description.length>450||!Array.isArray(styleIds)||styleIds.length<1||styleIds.length>3||new Set(styleIds).size!==styleIds.length)throw Error("Describe al personaje y selecciona de 1 a 3 referencias de estilo.");
  let r=await row();const d=r.data.draft,c=d?.script?.cast?.find(v=>v.key===key);
  const existing=await get("project",revision);
  if(!d||d.id!==revision||!c||c.referenceId||c.slot==="judge"||(r.data.approval?.status==="started"&&existing?.data?.phase!=="images-review"))throw Error("Selecciona un personaje nuevo de un guion sin producir o en revisión de imágenes.");
  if(r.data.lastCharacterRequest===requestId)return view(r.data);
  const characters=await refs();if(styleIds.some(id=>!characters.some(v=>v.id===id)))throw Error("Referencia de estilo no disponible.");
  r=await lock(r,{lastCharacterRequest:requestId},240000);
  // Reserve the request before invoking the provider. Do not overwrite any existing master.
  try{
   const candidate=await generateCharacterReference({id:"char-"+requestId,name:c.name,description:description.trim(),styleIds});
   return view((await save(r,{characterCandidate:{...candidate,revision,key},error:null})).data);
  }catch(e){await save(r,{error:"No se confirmó el personaje. No se reintentó automáticamente."});throw e;}
 }
 async function attachCharacter({revision,key,candidateId,referenceId}){
  let r=await row();const d=r.data.draft,c=d?.script?.cast?.find(v=>v.key===key);
  const existing=await get("project",revision);
  if(!d||d.id!==revision||!c||c.referenceId||c.slot==="judge"||(r.data.approval?.status==="started"&&existing?.data?.phase!=="images-review"))throw Error("El personaje o guion cambió.");
  if(existing&&(existing.data.phase!=="images-review"||existing.data.busyUntil>Date.now()||existing.data.submitting))throw Error("Espera a que termine la revisión de imágenes.");
  const candidate=r.data.characterCandidate;
  let ref;
  if(candidateId){
   if(!publishCharacterReference||!candidate||candidate.id!==candidateId||candidate.revision!==revision||candidate.key!==key)throw Error("La imagen pendiente ya no corresponde a este personaje.");
   ref={id:candidate.id,description:candidate.description};
  }else{
   const existing=await get("character",referenceId);if(!existing)throw Error("Referencia no disponible.");
   ref={id:existing.id,description:existing.data.description};
  }
  if(d.script.cast.some(x=>x.key!==key&&x.referenceId===ref.id))throw Error("Otro personaje del guion ya utiliza esta referencia.");
  if(!d.script.referenceIds.includes(ref.id)&&d.script.referenceIds.length>=4)throw Error("El guion admite hasta cuatro referencias.");
  r=await lock(r,{});
  try{
   if(candidateId)await publishCharacterReference(candidate);
   const script=structuredClone(d.script),actor=script.cast.find(x=>x.key===key);
   actor.referenceId=ref.id;if(ref.description)actor.description=ref.description;else actor.description="Use the exact approved visual character reference "+ref.id+". Preserve its face, physical traits, hairstyle, clothing and 2D visual design.";
   script.referenceIds=[...new Set([...script.referenceIds,ref.id])];
   cleanDraft(script,await refs());
   if(existing){
    const refRow=await get("character",ref.id);if(!refRow?.data?.path)throw Error("La referencia visual no está disponible.");
    const projectCast=existing.data.p.cast.map(x=>x.key===key?{...x,referenceId:ref.id,description:actor.description}:x);
    const identityRule="\nThe approved character master \""+c.name+"\" ("+ref.id+") is authoritative for face, body, outfit and style, overriding any earlier invented physical description. Include only the characters explicitly visible in this shot.";
    const project={...existing.data.p,cast:projectCast,referenceIds:script.referenceIds,referenceId:script.referenceIds[0],images:existing.data.p.images.map(v=>v+identityRule),prompt:existing.data.p.prompt+identityRule,...(existing.data.p.videoPrompts?{videoPrompts:existing.data.p.videoPrompts.map(v=>v+identityRule)}:{})};
    const updated=await cas(existing,{...existing.data,p:project,hash:projectHash(project),references:[...(existing.data.references??[]).filter(x=>x.id!==ref.id),{id:ref.id,name:refRow.data.name,path:refRow.data.path}],warning:"Se añadió una referencia después de generar las imágenes. Revisa y corrige las tomas que no respeten este personaje antes de aprobar el video."});
    if(!updated)throw Error("El proyecto cambió; actualiza antes de seguir.");
    return view((await save(r,{draft:{id:d.id,script},approval:{...r.data.approval,project},characterCandidate:null,error:null})).data);
   }
   return view((await save(r,{draft:{id:randomUUID(),script},approval:null,characterCandidate:null,error:null})).data);
  }catch(e){await save(r,{error:"No se pudo asociar la referencia. Puedes intentar guardarla otra vez sin generar imagen."});throw e;}
 }
 async function remember({rule,remove}){
  const r=await row();
  if(r.data.busyUntil>Date.now())throw Error("Hay una solicitud en proceso.");
  if(typeof rule!=="string"||!rule.trim()||rule.length>MAX_RULE_LENGTH)throw Error("Escribe una regla de hasta 400 caracteres.");
  const old=memoryOf(r.data);
  const merged=remove===true?{rules:old.filter(v=>v!==rule),full:false}:mergeLessons(old,[rule]);
  if(merged.full)throw Error("Memoria llena. Elimina una regla antes de añadir otra.");
  if(JSON.stringify(merged.rules)===JSON.stringify(old))return view(r.data);
  await shareRules([rule],remove===true);
  const next=await save(r,{memory:merged.rules,...(r.data.approval?.status!=="started"?{approval:null}:{}),error:null});
  return view(next.data);
 }
 async function approve({revision,confirmed,drive,reviewImages=false,audioMode="generate",audioSourceId}){
  if(confirmed!==true)throw Error("Confirma la producción de pago.");
  let r=await row();const d=r.data.draft;
  if(!d||d.id!==revision)throw Error("El guion cambió. Revisa la versión actual.");
  assertReferences(d.script.cast,d.script.referenceIds,await refs());
  const existing=await get("project",d.id);
  if(existing)return {chat:view(r.data),project:existing};
  if(!enabled())throw Error("Producción de pago desactivada.");
  if(drive&&!(await get("drive","drive-grant"))?.data?.grant)throw Error("Conecta Google Drive primero.");
  const previous=r.data.approval?.revision===revision?r.data.approval:null;
  if(previous?.status==="needs-correction")throw Error("Corrige el guion antes de volver a producir.");
  r=await lock(r,{approval:previous??{revision,projectId:d.id,status:"planning"}});
  try{
   let p=previous?.project;
   if(p&&((p.audioMode??"generate")!==audioMode||(p.audioSourceId??null)!==(audioSourceId??null)))p=null;
   if(!p){
    const characters=await refs();cleanDraft(d.script,characters);
    const proposal=await plan({...d,script:normalizeStory(d.script)},characters,scopedMemory(memoryOf(r.data),d.script.format));
    try{if(d.script.format!=="court")checkContinuity(proposal);}catch(e){
     r=await save(r,{error:e.message,approval:{revision,projectId:d.id,status:"needs-correction"}});
     return {chat:view(r.data),project:null};
    }
    p=buildProject(d,proposal,drive===true,{audioMode,audioSourceId});if(reviewImages||d.script.format==="court")p.holdImages=true;
    // Persist the approved plan before submitting a production.
    const next=await cas(r,{...r.data,approval:{revision,projectId:d.id,status:"prepared",project:p}});if(!next)throw Error("El chat cambió. Actualiza.");r=next;
   }
   const project=await start(p);
   r=await save(r,{approval:{revision,projectId:d.id,status:"started",project:p},messages:[...r.data.messages,{role:"assistant",text:`Producción iniciada: ${d.script.title}. Puedes seguir el estado y descargar los archivos en Proyectos.`}].slice(-24),error:null});
   return {chat:view(r.data),project};
  }catch(e){r=await save(r,{error:"No se pudo iniciar: "+(e.message?.slice(0,250)||"error"),approval:{...r.data.approval,status:"paused"}});return {chat:view(r.data),project:null};}
 }
 return {async load(){return view((await row()).data);},message,edit,remember,approve,voice,retryVoices,generateCharacter,attachCharacter};
}
