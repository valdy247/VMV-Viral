const API="https://api.elevenlabs.io";
export const VOICE_ID=/^[a-zA-Z0-9]{15,32}$/;
export const JUDGE_VOICE="Po9nYFo9ScA7odSuQLIW";
const normalize=v=>String(v??"").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"");
const compact=v=>({id:v.voice_id,name:v.name,gender:v.gender??v.labels?.gender??"",language:v.language??v.labels?.language??"",accent:v.accent??v.labels?.accent??"",age:v.age??v.labels?.age??"",description:String(v.description??"").slice(0,300),preview:v.preview_url&&/^https:\/\//.test(v.preview_url)?v.preview_url:null,ownerId:v.public_owner_id??null});
export async function searchStudioVoices(filters={}, {fetcher=fetch,key=process.env.ELEVENLABS_API_KEY}={}){
 if(!key)throw Error("ElevenLabs no está configurado.");
 const query=new URLSearchParams({page_size:"30"});
 for(const k of ["gender","language","accent","age","search"])if(typeof filters[k]==="string"&&filters[k].trim())query.set(k,filters[k].trim().slice(0,100));
 const shared=filters.shared===true;
 if(shared){query.set("include_custom_rates","false");query.set("include_live_moderated","false");}
 const r=await fetcher(API+(shared?"/v1/shared-voices":"/v2/voices")+"?"+query,{headers:{"xi-api-key":key},signal:AbortSignal.timeout(15000)});
 if(!r.ok)throw Error("No se pudo consultar ElevenLabs ("+r.status+").");
 const d=await r.json();
 return (d.voices??[]).filter(v=>VOICE_ID.test(v.voice_id)).map(compact);
}
export const fixedVoice=c=>c.slot==="judge"||c.referenceId==="jueza-ana"?JUDGE_VOICE:c.referenceId==="leo"?"kIyh6OkdYnM02DNUILKo":c.referenceId==="luna"?"nTkjq09AuYgsNR8E4sDe":null;
export function voiceProblems(cast=[],dialogue=[]){
 const speakers=new Set(dialogue.map(t=>t.speaker??t.voice)),active=cast.filter(c=>speakers.has(c.key));
 const counts=new Map();for(const c of active)if(VOICE_ID.test(c.voice??""))counts.set(c.voice,(counts.get(c.voice)??0)+1);
 return active.filter(c=>!VOICE_ID.test(c.voice??"")||counts.get(c.voice)>1).map(c=>({key:c.key,name:c.name,reason:VOICE_ID.test(c.voice??"")?"voz repetida":"sin voz asignada"}));
}
export async function resolveCast(cast,search=searchStudioVoices){
 const fixed=new Set(cast.map(fixedVoice).filter(Boolean)),reserved=new Set(cast.filter(c=>!fixedVoice(c)&&VOICE_ID.test(c.voice??"")&&!fixed.has(c.voice)).map(c=>c.voice)),used=new Set(),result=[];
 for(const c of cast){
  const own=fixedVoice(c);
  if(own){const v=await getStudioVoice(own).catch(()=>null);result.push({...c,voice:own,voiceName:own===JUDGE_VOICE?"Ángela":c.name,preview:v?.preview??c.preview,voiceMatch:"fija",suggestedVoice:null});used.add(own);continue;}
  if(VOICE_ID.test(c.voice??"")&&!used.has(c.voice)&&!fixed.has(c.voice)){result.push(c);used.add(c.voice);continue;}
  const filters={gender:c.gender,language:c.language,accent:c.accent,age:c.age};
  const available=v=>!used.has(v.id)&&!reserved.has(v.id)&&!fixed.has(v.id)&&v.id!==JUDGE_VOICE&&VOICE_ID.test(v.id??"");
  let picked=null,match="exacta",suggested=null,failed=false;
  const lookup=async f=>{try{return await search(f);}catch{failed=true;return [];}};
  for(const [f,m] of [[filters,"exacta"],[{...filters,age:""},"sin filtro de edad"],[{...filters,age:"",accent:""},"sin coincidencia de acento"]]){
   const voices=await lookup(f);picked=voices.find(available);if(picked){match=m;break;}
  }
  if(!picked){const ownVoices=await lookup({});const language=normalize(c.language),gender=normalize(c.gender);picked=ownVoices.find(v=>available(v)&&(!gender||normalize(v.gender)===gender)&&(!language||[language,language==="es"?"spanish":language==="en"?"english":language].includes(normalize(v.language))));if(picked)match="biblioteca propia · sin confirmar acento";}
  if(!picked)suggested=(await lookup({...filters,shared:true})).find(v=>available(v)&&v.ownerId);
  if(picked){used.add(picked.id);result.push({...c,voice:picked.id,voiceName:picked.name,preview:picked.preview,voiceMatch:match,suggestedVoice:null});}
  else if(suggested)result.push({...c,voice:"",voiceName:suggested.name,preview:suggested.preview,voiceMatch:"biblioteca: confirmar",suggestedVoice:suggested});
  else result.push({...c,voice:"",voiceName:"Sin voz seleccionada",voiceMatch:failed?"Consulta ElevenLabs falló; reintenta o elige manualmente":"Sin coincidencia en tu cuenta",suggestedVoice:null});
 }
 return result;
}
export async function getStudioVoice(id,{fetcher=fetch,key=process.env.ELEVENLABS_API_KEY}={}){
 if(!VOICE_ID.test(id)||!key)throw Error("Voz no disponible.");
 const r=await fetcher(API+"/v1/voices/"+encodeURIComponent(id),{headers:{"xi-api-key":key},signal:AbortSignal.timeout(15000)});
 if(!r.ok)throw Error("Voz no disponible en la cuenta ("+r.status+").");
 return compact(await r.json());
}
export async function addSharedVoice(v,{fetcher=fetch,key=process.env.ELEVENLABS_API_KEY}={}){
 if(!VOICE_ID.test(v?.id??"")||!/^[-a-zA-Z0-9_]{10,128}$/.test(v.ownerId??"")||!key)throw Error("Voz compartida inválida.");
 const r=await fetcher(API+"/v1/voices/add/"+encodeURIComponent(v.ownerId)+"/"+encodeURIComponent(v.id),{method:"POST",headers:{"xi-api-key":key,"content-type":"application/json"},body:JSON.stringify({new_name:String(v.name??"Voz VMV").slice(0,80),bookmarked:true}),signal:AbortSignal.timeout(15000)});
 if(!r.ok)throw Error("No se pudo agregar la voz ("+r.status+").");
 const d=await r.json();return getStudioVoice(d.voice_id,{fetcher,key});
}
