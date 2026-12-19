import {createHash} from "node:crypto";
import {audioStorage} from "./dialogue-gateway.mjs";
const DIALOGUE_MODEL="eleven_v4";
const voices={leo:"kIyh6OkdYnM02DNUILKo",luna:"nTkjq09AuYgsNR8E4sDe"};
const bucket="vmv-cinema-refs";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const voicePattern=/^[a-zA-Z0-9]{15,32}$/;
const filter="video_id=is.null&data->>kind=eq.dialogue_audio";
const idSchema={type:"string",format:"uuid"};
const dialogueSchema={type:"array",minItems:2,maxItems:40,items:{type:"object",additionalProperties:false,properties:{voice:{type:"string",description:"leo, luna o ID exacto de voz de ElevenLabs"},text:{type:"string",minLength:1,maxLength:800,description:"Texto exacto; admite etiquetas expresivas de Eleven v4"}},required:["voice","text"]}};
const scriptProps={dialogue:dialogueSchema,language:{type:"string",enum:["es","en"],default:"es"}};
export const dialogueToolDefinitions=[
 ["vmv_estimate_audio_cost","Estimar diálogo MultiVoice","Calcula caracteres y reserva estimada en USD. No genera ni cobra.",{properties:scriptProps,required:["dialogue"]},true],
 ["vmv_list_voices","Consultar voces ElevenLabs","Lista voces accesibles en la cuenta de ElevenLabs de VMV y los alias Leo/Luna. No genera audio.",{properties:{search:{type:"string",maxLength:100}},required:[]},true],
 ["vmv_generate_dialogue","Generar diálogo MultiVoice MP3","Solo tras petición explícita del propietario. Genera un único MP3 mediante ElevenLabs Text to Dialogue v4, hasta 1600 caracteres y 10 voces. Reserva conservadora de 0.30–0.60 USD del presupuesto VMV. Usa etiquetas expresivas y voces distintas; sin video. Devuelve ID; consulta vmv_get_audio. Nunca repitas con otro requestId si el resultado es ambiguo.",{properties:{...scriptProps,title:{type:"string",minLength:1,maxLength:160},requestId:idSchema,confirmed:{type:"boolean",const:true}},required:["title","requestId","confirmed","dialogue"]}],
 ["vmv_get_audio","Descargar diálogo MP3","Consulta estado, duración, marcas temporales y enlace privado de descarga por ID. No genera audio.",{properties:{id:idSchema},required:["id"]},true],
 ["vmv_list_audios","Consultar historial de diálogos","Lista hasta 30 audios independientes; no incluye videos ni invoca generación.",{properties:{limit:{type:"integer",minimum:1,maximum:30}},required:[]},true]
];
export const isDialogueTool=name=>dialogueToolDefinitions.some(x=>x[0]===name);
const error=message=>({error:message});
function requireId(value){if(typeof value!=="string"||!uuid.test(value))throw Error("ID de audio inválido.");return value.toLowerCase();}
function parsed(a){
 if(!Array.isArray(a.dialogue)||a.dialogue.length<2||a.dialogue.length>40)throw Error("El diálogo necesita de 2 a 40 intervenciones.");
 const language=a.language??"es";if(!["es","en"].includes(language))throw Error("Idioma no admitido.");
 const inputs=a.dialogue.map(d=>{
  if(typeof d?.voice!=="string"||typeof d.text!=="string"||!d.text.trim()||d.text.length>800)throw Error("Intervención inválida.");
  const v=Object.hasOwn(voices,d.voice.toLowerCase())?voices[d.voice.toLowerCase()]:d.voice;
  if(!voicePattern.test(v))throw Error("Usa leo, luna o un ID válido de ElevenLabs.");
  return {voice_id:v,text:d.text.trim()};
 });
 const characters=inputs.reduce((n,d)=>n+d.text.length,0), unique=new Set(inputs.map(i=>i.voice_id)).size;
 if(characters>1600||unique>10||unique<2)throw Error("Máximo 1600 caracteres y de 2 a 10 voces distintas.");
 const cents=30*Math.ceil(characters/800);
 return {inputs,language,characters,cents,unique};
}
export function mp3Duration(audio){
 // ElevenLabs output mp3_44100_128 is MPEG Layer III. Count actual samples in valid frames.
 let i=0,seconds=0,frames=0;
 if(audio.subarray(0,3).toString()==="ID3"&&audio.length>=10){i=10+((audio[6]&127)<<21)+((audio[7]&127)<<14)+((audio[8]&127)<<7)+(audio[9]&127);if(audio[5]&16)i+=10;}
 const rates=[0,32,40,48,56,64,80,96,112,128,160,192,224,256,320,0],low=[0,8,16,24,32,40,48,56,64,80,96,112,128,144,160,0];
 while(i+4<=audio.length){
  const h=audio.readUInt32BE(i);const version=(h>>>19)&3,layer=(h>>>17)&3,br=(h>>>12)&15,sr=(h>>>10)&3,pad=(h>>>9)&1;
  if((h>>>21)!==2047||version===1||layer!==1||sr===3||br===0||br===15){if(frames)break;i++;continue;}
  const sample=[44100,48000,32000][sr]/(version===3?1:version===2?2:4);
  const bitrate=(version===3?rates:low)[br]*1000, samples=version===3?1152:576;
  const len=Math.floor((version===3?144:72)*bitrate/sample)+pad;
  if(i+len>audio.length)break;
  seconds+=samples/sample;frames++;i+=len;
 }
 if(frames<2||seconds<=0||seconds>300)throw Error("Duración de MP3 inválida.");
 return Math.round(seconds*1000)/1000;
}
function markers(data,inputs,duration){
 const ss=data.voice_segments;if(!Array.isArray(ss)||ss.length!==inputs.length)return null;
 let previous=0;
 const out=[];
 for(let i=0;i<ss.length;i++){const s=ss[i],start=s.start_time_seconds,end=s.end_time_seconds;
 if(s.dialogue_input_index!==i||s.voice_id!==inputs[i].voice_id||!Number.isFinite(start)||!Number.isFinite(end)||start<0||start<previous-.1||end<=start||end>duration+.15)return null;
 out.push({index:i,voiceId:s.voice_id,start,end});previous=end;}
 return out;
}
function publicRow(row){const d=row.data??{};return {id:row.id,title:d.title,state:row.state,createdAt:row.created_at,characters:d.characters,model:d.model??"eleven_v3",estimatedUsd:d.estimatedUsd,durationSeconds:d.durationSeconds??null,segments:d.segments??null,step:d.step??null};}
const knownErrors={"Monthly budget unavailable":"Presupuesto mensual insuficiente.","Emergency stop":"La producción está detenida.","Job already active":"Hay una producción activa; espera a que termine."};
export function createDialogueService({fetcher=globalThis.fetch,storageFactory=audioStorage,probe=mp3Duration,apiKey=()=>process.env.ELEVENLABS_API_KEY,schedule=fn=>setImmediate(fn)}={}){
 const row=async(ctx,id)=>(await ctx.db("jobs?"+filter+"&id=eq."+id+"&select=id,state,data,created_at,lease_expires_at&limit=1"))[0];
 async function update(ctx,id,data,state){return ctx.db("jobs?"+filter+"&id=eq."+id+"&state=eq.working","PATCH",{state,data});}
 async function render(ctx,id,spec,meta,key){
  try{
   const r=await fetcher("https://api.elevenlabs.io/v1/text-to-dialogue/with-timestamps?output_format=mp3_44100_128",{method:"POST",headers:{"xi-api-key":key,"Content-Type":"application/json"},body:JSON.stringify({inputs:spec.inputs,model_id:DIALOGUE_MODEL,language_code:spec.language}),signal:AbortSignal.timeout(120000)});
   if(!r.ok)throw Error("ElevenLabs rechazó la solicitud ("+r.status+").");
   const data=await r.json();if(typeof data.audio_base64!=="string"||data.audio_base64.length>6_666_668)throw Error("Respuesta de audio inválida.");
   const bytes=Buffer.from(data.audio_base64,"base64");
   if(bytes.length<128||bytes.length>5_000_000||!(bytes.subarray(0,3).toString()==="ID3"||(bytes[0]===255&&(bytes[1]&224)===224)))throw Error("MP3 inválido.");
   const durationSeconds=await probe(bytes);
   const segments=markers(data,spec.inputs,durationSeconds);
   const storage=await storageFactory();
   const objectKey="dialogue/"+id+".mp3";
   const uploaded=await storage.upload(objectKey,bytes,{contentType:"audio/mpeg",upsert:false});if(uploaded.error)throw Error("No se pudo guardar el MP3 privado.");
   await update(ctx,id,{...meta,objectKey,durationSeconds,segments,step:segments?"MP3 listo":"MP3 listo; marcas temporales no verificadas"},"ready");
  }catch(e){
   const message=/^ElevenLabs rechazó la solicitud \(\d+\)\.$/.test(e.message)?e.message:"No se pudo completar o confirmar el MP3.";
   try{await update(ctx,id,{...meta,step:message+" No se reintentó; comprueba el gasto antes de repetir."},"failed");}catch{}
  }
 }
 return async function invoke(name,a,ctx){try{
  if(name==="vmv_estimate_audio_cost"){const s=parsed(a);return {characters:s.characters,voices:s.unique,estimatedUsd:s.cents/100,model:DIALOGUE_MODEL,estimate:true,charged:false};}
  if(name==="vmv_list_voices"){
   const key=apiKey();if(!key)return error("ElevenLabs no está configurado.");
   const q=typeof a.search==="string"?a.search.slice(0,100).toLowerCase():"";
   const r=await fetcher("https://api.elevenlabs.io/v1/voices",{headers:{"xi-api-key":key},signal:AbortSignal.timeout(15000)});
   if(!r.ok)return error("No se pudieron consultar las voces ("+r.status+").");
   const d=await r.json();
   const found=(d.voices??[]).filter(v=>!q||String(v.name).toLowerCase().includes(q)||v.voice_id===a.search).slice(0,100).map(v=>({id:v.voice_id,name:v.name,category:v.category}));
   return {aliases:voices,voices:found};
  }
  if(name==="vmv_list_audios"){const limit=a.limit??20;if(!Number.isInteger(limit)||limit<1||limit>30)return error("Límite inválido.");
   const rows=await ctx.db("jobs?"+filter+"&select=id,state,data,created_at&order=created_at.desc&limit="+limit);return {audios:rows.map(publicRow)};
  }
  if(name==="vmv_get_audio"){
   const id=requireId(a.id),r=await row(ctx,id);if(!r)return error("Audio no encontrado.");
   const view=publicRow(r);
   if(r.state==="working"&&r.lease_expires_at&&Date.parse(r.lease_expires_at)<Date.now())return {...view,state:"interrupted",step:"Trabajo interrumpido; no se reintenta automáticamente."};
   if(r.state!=="ready")return view;
   if(r.data?.objectKey!=="dialogue/"+id+".mp3")return error("Referencia privada inválida.");
   const storage=await storageFactory(),signed=await storage.createSignedUrl(r.data.objectKey,3600,{download:id+".mp3"});
   if(signed.error||!signed.data?.signedUrl)return error("El audio está listo pero no pudo firmarse el enlace; consulta otra vez.");
   return {...view,audioUrl:signed.data.signedUrl,expiresInSeconds:3600,format:"mp3"};
  }
  if(name==="vmv_generate_dialogue"){
   if(a.confirmed!==true)return error("Confirma explícitamente la generación de pago.");
   const id=requireId(a.requestId),s=parsed(a);
   if(typeof a.title!=="string"||!a.title.trim()||a.title.length>160)return error("Título inválido.");
   const key=apiKey();if(!key)return error("ElevenLabs no está configurado.");
   const title=a.title.trim(),inputHash=createHash("sha256").update(JSON.stringify({title,language:s.language,inputs:s.inputs})).digest("hex");
   const meta={kind:"dialogue_audio",title,inputHash,model:DIALOGUE_MODEL,characters:s.characters,estimatedUsd:s.cents/100,step:"Generando diálogo MultiVoice"};
   const claim=await ctx.db("rpc/admit_dialogue_audio","POST",{p_id:id,p_hash:inputHash,p_data:meta,p_cents:s.cents});
   if(claim?.conflict)return error("El requestId ya corresponde a otro diálogo.");
   if(claim?.claimed===true)schedule(()=>render(ctx,id,s,meta,key));
   else if(claim?.claimed!==false)return error("No se pudo confirmar la reserva; consulta el mismo ID antes de repetir.");
   return {id,state:claim.state??"working",duplicate:!claim.claimed,...(claim.claimed?{model:DIALOGUE_MODEL}:{}),estimatedUsd:s.cents/100,next:"vmv_get_audio"};
  }
  return error("Herramienta desconocida.");
 }catch(e){return error(knownErrors[e.message]??(/^(El diálogo|Idioma no|Intervención|Usa leo|Máximo 1600|ID de audio)/.test(e.message)?e.message:"No se pudo confirmar la operación. Si se inició una generación, consulta el mismo ID antes de repetir."));}};
}
export const invokeDialogueTool=createDialogueService();
