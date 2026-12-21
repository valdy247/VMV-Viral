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
export async function resolveCast(cast,search=searchStudioVoices){
 const used=new Set(), result=[];
 for(const c of cast){
  if(c.slot==="judge"){const v=await getStudioVoice(JUDGE_VOICE).catch(()=>null);result.push({...c,voice:JUDGE_VOICE,voiceName:"Ángela",preview:v?.preview,voiceMatch:"fija"});used.add(JUDGE_VOICE);continue;}
  const fixed=c.referenceId==="leo"?"kIyh6OkdYnM02DNUILKo":c.referenceId==="luna"?"nTkjq09AuYgsNR8E4sDe":null;
  if(fixed){const v=await getStudioVoice(fixed).catch(()=>null);result.push({...c,voice:fixed,voiceName:c.name,preview:v?.preview,voiceMatch:"fija"});used.add(fixed);continue;}
  if(VOICE_ID.test(c.voice??"")&&!used.has(c.voice)){result.push(c);used.add(c.voice);continue;}
  const filters={gender:c.gender,language:c.language,accent:c.accent,age:c.age};
  let picked=null,match="exacta";
  for(const [f,m] of [[filters,"exacta"],[{...filters,age:""},"sin filtro de edad"],[{...filters,age:"",accent:""},"sin coincidencia de acento"]]){
   const voices=await search(f);picked=voices.find(v=>!used.has(v.id)&&v.id!==JUDGE_VOICE);if(picked){match=m;break;}
   if(m==="exacta"){const shared=await search({...f,shared:true}).catch(()=>[]);const candidate=shared.find(v=>!used.has(v.id)&&v.ownerId);if(candidate){result.push({...c,voice:"",voiceName:candidate.name,preview:candidate.preview,voiceMatch:"biblioteca: confirmar",suggestedVoice:candidate});picked="pending";break;}}

  }
  if(picked==="pending")continue;
  if(picked){used.add(picked.id);result.push({...c,voice:picked.id,voiceName:picked.name,preview:picked.preview,voiceMatch:match});}
  else result.push({...c,voice:"",voiceName:"Sin voz seleccionada",voiceMatch:"pendiente"});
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
