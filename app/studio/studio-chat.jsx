"use client";
import {useEffect,useRef,useState} from "react";
import DirectorCharacter from "./director-character.jsx";
import StudioSupplements from "./studio-supplements.jsx";
import styles from "./studio.module.css";
import {referenceProblems} from "../../lib/studio-cast-readiness.mjs";
import {voiceProblems,fixedVoice} from "../../lib/studio-voices.mjs";
import {RETENTION_BEATS} from "../../lib/studio-retention.mjs";
const names={leo:"Leo",luna:"Luna",doctor:"Doctor / secundario"};
export default function StudioChat({token,data,onProduction,onCharactersChanged}){
 const [state,setState]=useState(null),[input,setInput]=useState(""),[pending,setPending]=useState(""),[error,setError]=useState(""),[drive,setDrive]=useState(data.driveConnected);
 const [editing,setEditing]=useState(null),[editError,setEditError]=useState(""),[rule,setRule]=useState("");
 const bottom=useRef(null),working=useRef(false);
 const [audioMode,setAudioMode]=useState("generate"),[audioSourceId,setAudioSourceId]=useState("");
 const [mobilePane,setMobilePane]=useState("chat");
 const [scope,setScope]=useState(""),[projects,setProjects]=useState([]),[templates,setTemplates]=useState(null),[preview,setPreview]=useState(null),[correction,setCorrection]=useState(null),[voicePicker,setVoicePicker]=useState(null),[voiceResults,setVoiceResults]=useState([]);
 const scopeRef=useRef("");
 const [clipDurations,setClipDurations]=useState([]),[productionPlan,setProductionPlan]=useState(null),[planBusy,setPlanBusy]=useState(false);
 const planSequence=useRef(0);
 async function prepareClips(durations,id=preview?.id){
  const request=++planSequence.current;setClipDurations(durations);setProductionPlan(null);setPlanBusy(true);
  try{const result=await api({action:"production-plan",id,durations});if(planSequence.current===request)setProductionPlan(result.plan);}
  catch(e){if(planSequence.current===request)setError(e.message);}finally{if(planSequence.current===request)setPlanBusy(false);}
 }
 useEffect(()=>{if(preview?.phase==="images-review"){prepareClips(preview.format==="court"?[15,15]:[15],preview.id);}else{planSequence.current++;setProductionPlan(null);setClipDurations([]);setPlanBusy(false);}},[preview?.id,preview?.phase]);
 function changeClip(i,patch){setProductionPlan(v=>v?.map((c,j)=>i===j?{...c,...patch}:c));}

 async function api(body,query=""){const r=await fetch("/api/studio/chat"+(query||(!body&&scopeRef.current?"?scope="+encodeURIComponent(scopeRef.current):"")),{method:body?"POST":"GET",headers:{authorization:"Bearer "+token,"content-type":"application/json"},...(body?{body:JSON.stringify({...body,scope:scopeRef.current||"legacy"})}:{})});const d=await r.json();if(!r.ok)throw Error(d.error||"No se pudo comunicar con el director.");return d;}
 async function refreshProjects(){const r=await api(null,"?projects=1");setProjects(r.projects??[]);return r.projects??[];}
 async function openProject(id){scopeRef.current=id;setScope(id);setState(null);setPreview(null);setAudioMode("generate");setAudioSourceId("");setEditing(null);setInput("");setVoicePicker(null);setCorrection(null);setError("");try{const next=await api(null,"?scope="+encodeURIComponent(id));if(scopeRef.current===id)setState(next);}catch(e){setError(e.message);}}
 useEffect(()=>{let live=true;
  api(null,"?templates=1").then(t=>{if(live)setTemplates(t);}).catch(e=>{if(live)setError("No se pudieron consultar las vistas: "+e.message);});
  (async()=>{try{const items=await refreshProjects();if(!live)return;const previous=localStorage.getItem("vmv-director-project");const id=previous&&/^[a-f0-9-]{36}$/.test(previous)?previous:items.find(p=>p.id!=="legacy")?.id??crypto.randomUUID();await openProject(id);if(live)await refreshProjects();}catch(e){if(live)setError(e.message);}})();return()=>{live=false;};},[token]);
 useEffect(()=>{if(scope)localStorage.setItem("vmv-director-project",scope);},[scope]);
 async function newProject(){const id=crypto.randomUUID();await openProject(id);await refreshProjects();}
 useEffect(()=>{const id=state?.approval?.projectId;if(!id||state?.approval?.status!=="started")return;let active=true;const poll=()=>api(null,"?preview="+encodeURIComponent(id)).then(r=>{if(active)setPreview(r);}).catch(()=>{});poll();const t=setInterval(poll,4000);return()=>{active=false;clearInterval(t);};},[state?.approval?.projectId,state?.approval?.status,scope]);
 useEffect(()=>{if(preview?.id){setAudioMode(preview.audioMode??"generate");setAudioSourceId(preview.audioSourceId??"");}},[preview?.id]);
 useEffect(()=>{if(state?.busy&&!pending){const t=setInterval(()=>api().then(setState).catch(()=>{}),4000);return()=>clearInterval(t);}},[state?.busy,pending,token]);
 useEffect(()=>{const box=bottom.current?.parentElement;if(box)box.scrollTop=box.scrollHeight;},[state?.messages?.length,pending,mobilePane]);
 useEffect(()=>setDrive(data.driveConnected),[data.driveConnected]);
 async function send(e){e?.preventDefault();const text=input.trim();if(!text||working.current||state?.busy||editing)return;working.current=true;setPending("Escribiendo el guion…");setError("");setInput("");
 try{const d=await api({action:"message",text,requestId:crypto.randomUUID()});setState(d);await refreshProjects();}catch(e){setError(e.message+" Actualiza el chat antes de reenviar.");setInput(text);try{setState(await api());}catch{}}finally{setPending("");working.current=false;}}
 async function approve(reviewImages=false){if(!state?.draft||working.current||state.busy||editing)return;
 if(referenceIssues.length){setError("Completa las referencias visuales de "+referenceIssues.map(c=>c.name).join(", "));return;}
 const court=state.draft.script.format==="court";if(court&&!templates?.ready){setError("Primero crea las cuatro vistas base del juzgado.");return;}
 if(audioMode==="reuse"&&!audioSourceId){setError("Selecciona el proyecto con el audio anterior.");return;}
 if(!confirm(reviewImages||court?"¿Generar solo las imágenes para revisarlas? El video esperará tu aprobación.":"¿Aprobar guion y producir un video de 15 s? "+(audioMode==="none"?"No se generará voz.":audioMode==="reuse"?"Reutilizarás un audio existente.":"Se generará el audio completo.")))return;
 working.current=true;setPending("Revisando coherencia y preparando producción…");setError("");
 try{const r=await api({action:"approve",revision:state.draft.id,confirmed:true,drive,reviewImages:reviewImages||court,audioMode,...(audioMode==="reuse"?{audioSourceId}:{})});setState(r.chat);if(r.project&&!reviewImages&&!court)await onProduction(r.project);}catch(e){setError(e.message+" Actualiza antes de volver a intentar.");try{setState(await api());}catch{}}finally{working.current=false;setPending("");}}
 async function makeTemplates(){
  if(!confirm("¿Crear una sola vez las cuatro imágenes base del juzgado? Se autorizan hasta cuatro generaciones de imagen, sin video ni audio."))return;
  setPending("Creando las vistas base del juzgado…");setError("");working.current=true;
  try{for(let i=templates?.files?.length??0;i<4;i++){const r=await api({action:"court-templates",confirmed:true});setTemplates(r);if(r.ready)break;}}
  catch(e){setError(e.message);}finally{setPending("");working.current=false;}
 }
 async function continueImages(){
  if(referenceIssues.length||incompleteImages)return;
  if(audioMode==="reuse"&&!audioSourceId){setError("Selecciona el audio anterior.");return;}
  const mode=audioMode;if(!productionPlan?.length||planBusy)return;if(!confirm("¿Aprobar las imágenes y generar "+productionPlan.length+" video(s): "+productionPlan.map(c=>c.duration+" s").join(" + ")+" = "+productionPlan.reduce((s,c)=>s+c.duration,0)+" s? "+(mode==="none"?"Sin generar voz.":mode==="reuse"?"Con el audio existente, sin regenerar.":"Con audio de ElevenLabs.")))return;
  setPending("Iniciando producción aprobada…");try{const p=await api({action:"approve-images",id:preview.id,confirmed:true,audioMode,productionPlan,...(audioMode==="reuse"?{audioSourceId}:{})});setPreview(p);await onProduction(p);}catch(e){setError(e.message);}finally{setPending("");}
 }
 async function completePendingImages(){
  if(referenceIssues.length||!incompleteImages||!confirm("¿Generar solo las imágenes pendientes? Las ya guardadas no se repetirán."))return;
  setPending("Completando imágenes pendientes…");try{await api({action:"complete-images",id:preview.id,confirmed:true});setPreview(await api(null,"?preview="+encodeURIComponent(preview.id)));}catch(e){setError(e.message);}finally{setPending("");}
 }
 async function revise(){
  if(referenceIssues.length)return;
  if(!correction?.text.trim()||!confirm("¿Generar una corrección de esta imagen? No se regenerarán las demás."))return;
  setError("");setPending("Corrigiendo solamente esta imagen…");try{setPreview(await api({action:"revise-image",id:preview.id,index:correction.index,prompt:correction.text,confirmed:true}));setCorrection(null);}catch(e){setError(e.message);try{setPreview(await api(null,"?preview="+encodeURIComponent(preview.id)));}catch{}}finally{setPending("");}
 }
 async function characterAction(action,key,extra){
  if(working.current||!state?.draft||state.busy)return;
  working.current=true;setPending(action==="generateCharacter"?"Creando referencia de personaje…":"Guardando personaje…");setError("");
  try{
   const result=await api({action,key,revision:state.draft.id,...extra});setState(result);
   if(action==="attachCharacter"){if(inReview)setPreview(await api(null,"?preview="+encodeURIComponent(preview.id)));await onCharactersChanged?.();}
  }catch(e){setError(e.message);try{setState(await api());}catch{}}
  finally{working.current=false;setPending("");}
 }
 async function findVoices(filters){
  setPending("Buscando voces reales…");setError("");try{const r=await api({action:"voices",filters});setVoiceResults(r.voices);if(!r.voices.length)setError("No hay coincidencias. Quita filtros o busca en la biblioteca compartida.");}catch(e){setError(e.message);}finally{setPending("");}
 }
 async function chooseVoice(v){
  if(v.ownerId&&!confirm("¿Agregar esta voz compartida a tu cuenta de ElevenLabs? Puede ocupar un espacio de tu plan."))return;
  setPending("Guardando voz…");try{const updated=await api({action:"voice",revision:state.draft.id,key:voicePicker.key,selected:v,confirmed:true});setState(updated);setPreview(prev=>prev?.phase==="images-review"?{...prev,cast:updated.draft.script.cast}:prev);setVoicePicker(null);setVoiceResults([]);}catch(e){setError(e.message);}finally{setPending("");}
 }
 async function retryVoices(){
  if(working.current||!draft||!canEditVoices)return;
  working.current=true;setPending("Buscando voces para el elenco…");setError("");
  try{const updated=await api({action:"retryVoices",revision:draft.id});setState(updated);setPreview(prev=>prev?.phase==="images-review"?{...prev,cast:updated.draft.script.cast}:prev);}
  catch(e){setError(e.message);try{setState(await api());}catch{}}
  finally{setPending("");working.current=false;}
 }
 async function saveEdit(){
  if(!editing||working.current||state?.busy)return;
  working.current=true;setPending("Guardando cambio…");setEditError("");
  try{const d=await api({action:"edit",revision:editing.revision,field:editing.field,index:editing.index,text:editing.text,voice:editing.voice});setState(d);setEditing(null);}
  catch(e){setEditError(e.message);}finally{working.current=false;setPending("");}
 }
 async function remember(text,remove=false){
  if(!text.trim()||working.current||state?.busy||editing)return;
  if(remove&&!confirm("¿Eliminar esta regla de la memoria del director?"))return;
  working.current=true;setPending("Guardando memoria…");setError("");
  try{const d=await api({action:"remember",rule:text,remove});setState(d);if(!remove)setRule("");}
  catch(e){setError(e.message);}finally{working.current=false;setPending("");}
 }
 const draft=state?.draft,cast=(preview?.phase==="images-review"?preview.cast:null)??draft?.script?.cast??[],court=draft?.script?.format==="court",speakerNames=cast.length?Object.fromEntries(cast.map(c=>[c.key,c.name])):names,project=draft&&data.projects.find(p=>p.id===draft.id),locked=Boolean(pending||state?.busy||!state||editing);
 const issues=voiceProblems(cast,draft?.script?.dialogue??[]);
 const referenceIssues=referenceProblems(cast,draft?.script?.referenceIds,data.characters);
 const inReview=(preview?.phase??project?.phase)==="images-review";
 const incompleteImages=preview?.totalImages>preview?.files?.length;
 const canEditVoices=Boolean(draft&&((!project&&state.approval?.status!=="started")||(preview?.phase??project?.phase)==="images-review"));
 function openVoice(c){setVoicePicker({key:c.key,gender:c.gender??"",language:c.language??"es",accent:c.accent??"",age:c.age??"",search:"",shared:false});setVoiceResults([]);setTimeout(()=>document.getElementById("director-voice-picker")?.scrollIntoView({behavior:"smooth",block:"center"}),0);}
 function audioSelector(){return <>     <label>Audio de la historia<select value={audioMode} disabled={locked} onChange={e=>setAudioMode(e.target.value)}><option value="generate">Generar voces con ElevenLabs</option><option value="none">Sin generar voz (editaré el audio yo)</option><option value="reuse">Reutilizar audio de otro proyecto</option></select></label>
     {audioMode==="generate"&&issues.length>0&&<div className={styles.resumeBox} role="status"><strong>Faltan voces para continuar</strong><p>Asigna una voz a: {issues.map(v=>v.name+" ("+v.reason+")").join(", ")}.</p>{canEditVoices&&<><button type="button" className={styles.secondary} disabled={locked} onClick={retryVoices}>Buscar voces automáticamente</button>{issues.map(issue=>{const c=cast.find(v=>v.key===issue.key);return c&&!fixedVoice(c)?<button key={issue.key} type="button" className={styles.secondary} disabled={locked} onClick={()=>openVoice(c)}>Elegir voz de {issue.name}</button>:null;})}</>}</div>}
     {audioMode==="none"&&<p className={styles.muted}>Recibirás el video sin audio, el guion y las imágenes. No necesitas asignar voces ni gastar créditos de ElevenLabs.</p>}
     {audioMode==="reuse"&&<label>Audio existente<select value={audioSourceId} disabled={locked} onChange={e=>setAudioSourceId(e.target.value)}><option value="">Selecciona el proyecto</option>{data.projects.filter(p=>p.audioDuration>0&&p.id!==draft.id&&p.files?.some(f=>f.name==="Dialogo_ElevenLabs.mp3")).map(p=><option key={p.id} value={p.id}>{p.title} · {Math.round(p.audioDuration)} s</option>)}</select><small>Se reutiliza el MP3 si el guion coincide con el anterior. Si cambiaste el diálogo, elige Sin generar voz.</small></label>}
</>;}
 function editable(field,label,text,index,voice){
  const selected=editing?.field===field&&editing?.index===index;
  if(selected)return <div className={styles.inlineEdit}>
    <label>{label}{field==="dialogue"&&<select aria-label="Personaje" value={editing.voice} disabled={Boolean(pending)} onChange={e=>setEditing(v=>({...v,voice:e.target.value}))}>{Object.entries(speakerNames).map(([id,name])=><option key={id} value={id}>{name}</option>)}</select>}
    {field==="title"?<input autoFocus value={editing.text} maxLength={100} disabled={Boolean(pending)} onChange={e=>setEditing(v=>({...v,text:e.target.value}))}/>:<textarea autoFocus rows={field==="setting"?5:3} value={editing.text} maxLength={field==="ending"?1000:field==="dialogue"?1600:3000} disabled={Boolean(pending)} onChange={e=>setEditing(v=>({...v,text:e.target.value}))}/>}</label>
    <div className={styles.editActions}><button type="button" disabled={Boolean(pending)||(!editing.text.trim()&&field!=="ending")} onClick={saveEdit}>Guardar</button><button type="button" className={styles.secondary} disabled={Boolean(pending)} onClick={()=>{setEditing(null);setEditError("");}}>Cancelar</button></div>
    {editError&&<p role="alert" className={styles.error}>{editError}</p>}
  </div>;
  return <div className={styles.editableSection}><div className={styles.editableBody}>{field==="title"?<h4>{text}</h4>:field==="dialogue"?<><strong>{label}</strong><p>{text}</p></>:<p className={styles.muted}><strong>{label}: </strong>{text||"Sin definir"}</p>}</div>
   <button type="button" className={styles.pencil} disabled={locked||Boolean(project)||state.approval?.status==="started"} title={"Editar "+label} aria-label={"Editar "+label+(index!==undefined?" "+(index+1):"")} onClick={()=>{setEditError("");setEditing({field,index,text,voice,revision:draft.id});}}>✎</button></div>;
 }
 return <section className={styles.card+" "+styles.chatCard}>
  <header className={styles.chatHeader}><div><h2>Proyecto creativo</h2></div><button className={styles.secondary} disabled={Boolean(pending)||Boolean(editing)} onClick={()=>Promise.all([api(),api(null,"?templates=1"),refreshProjects()]).then(([s,t])=>{setState(s);setTemplates(t);setError("");}).catch(e=>setError(e.message))}>Actualizar</button></header>
  <div className={styles.editActions} style={{marginBottom:16}}>
  <select aria-label="Proyecto creativo" value={scope} disabled={Boolean(pending)||state?.busy} onChange={e=>openProject(e.target.value)}><option value={scope}>{projects.find(p=>p.id===scope)?.title??"Proyecto nuevo"}</option>{projects.filter(p=>p.id!==scope).map(p=><option key={p.id} value={p.id}>{p.title}{p.id==="legacy"?" (historial anterior)":""}</option>)}</select>
  <button type="button" className={styles.secondary} disabled={Boolean(pending)||state?.busy} onClick={newProject}>+ Nuevo proyecto</button>
  </div><details className={styles.directorMemory}><summary>Herramientas del proyecto</summary><button type="button" className={styles.secondary} disabled={Boolean(pending)||!templates||templates.ready||!data.paidEnabled} onClick={makeTemplates}>{templates?.ready?"✓ Juzgado base listo":`Crear 4 vistas del juzgado (${templates?.files?.length??0}/4)`}</button>
  {templates?.files?.length>0&&<details className={styles.directorMemory}><summary>Vistas base del juzgado</summary><div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(100px,1fr))",gap:8}}>{templates.files.map(f=><figure key={f.path} style={{margin:0}}><img src={f.url} alt={f.name} style={{width:"100%",borderRadius:8}}/><figcaption>{f.name}</figcaption></figure>)}</div></details>}
  <StudioSupplements api={api} projects={data.projects} preferredId={state?.approval?.projectId} scope={scope}/></details>
  <div className={styles.mobileTabs}><button type="button" aria-pressed={mobilePane==="chat"} onClick={()=>setMobilePane("chat")}>Conversación</button><button type="button" aria-pressed={mobilePane==="draft"} onClick={()=>setMobilePane("draft")}>Guion y producción</button></div>
  <div className={styles.chatLayout}>
   <div className={styles.chatMain+" "+(mobilePane==="draft"?styles.mobilePaneHidden:"")}>
    <div className={styles.chatMessages} role="log" aria-live="polite">
    {!state?.messages?.length&&<div className={styles.chatWelcome}><h3>¿Qué historia hacemos hoy?</h3><p>Pídeme una idea, cambia cualquier diálogo y aprueba el guion cuando estés conforme.</p><div className={styles.chatSuggestions}>{["Hagamos un guion de Leo y Luna","Hagamos un juicio de 30–40 segundos","Quiero un final inesperado"].map(s=><button key={s} className={styles.secondary} onClick={()=>setInput(s)} disabled={locked}>{s}</button>)}</div></div>}
    {state?.messages.map((m,i)=><div key={i} className={m.role==="user"?styles.chatUser:styles.chatAssistant}><small>{m.role==="user"?"Tú":"Director"}</small><div>{m.text}</div></div>)}
    {(pending||state?.busy)&&<p className={styles.muted} role="status">{pending||"Solicitud en proceso…"}</p>}<div ref={bottom}/>
    </div>
    <form className={styles.chatComposer} onSubmit={send}><textarea aria-label="Mensaje al director creativo" placeholder="Hagamos un guion…" value={input} maxLength={3000} rows={3} onChange={e=>setInput(e.target.value)} onKeyDown={e=>{if(e.key==="Enter"&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();send();}}}/><button disabled={locked||!input.trim()} type="submit">Enviar ↑</button></form>
    <p className={styles.muted}>Usa tu AI Gateway, no tus créditos de ChatGPT. El chat aprende de tus correcciones; los medios solo se generan al aprobar.</p>
    {state&&<details className={styles.directorMemory}><summary>Memoria del director · {state.memory?.length??0} reglas aprendidas</summary><p className={styles.muted}>Las correcciones generales se conservan para futuras historias. Añade o elimina reglas sin consultar a la IA.</p><ul>{(state.memory||[]).map(r=><li key={r}><span>{r}</span><button type="button" className={styles.secondary} disabled={locked} aria-label={"Eliminar regla: "+r} onClick={()=>remember(r,true)}>Eliminar</button></li>)}</ul><div className={styles.memoryInput}><textarea rows={2} maxLength={400} placeholder="Ej.: Mantener las herramientas fuera de cuadro hasta el remate." aria-label="Nueva regla del director" value={rule} onChange={e=>setRule(e.target.value)}/><button type="button" disabled={locked||!rule.trim()} onClick={()=>remember(rule)}>Guardar regla</button></div></details>}{(error||state?.error)&&<p className={styles.error} role="alert">{error||state.error}</p>}
   </div>
   <aside className={styles.chatDraft+" "+(mobilePane==="chat"?styles.mobilePaneHidden:"")}>
    <h3>Guion actual</h3>
    {!draft?<p className={styles.muted}>Tu guion aparecerá aquí. Podrás pedir todos los cambios necesarios antes de producirlo.</p>:<>
     {editable("title","Título",draft.script.title)}
     {editable("setting","Escena",draft.script.setting)}
     {referenceIssues.length>0&&<p role="alert" className={styles.error}>Faltan referencias visuales: {referenceIssues.map(c=>c.name).join(", ")}. Selecciona o crea cada personaje antes de generar imágenes o video.</p>}{cast.length>0&&<details open className={styles.directorMemory}><summary>Elenco · personajes y voces</summary>{cast.map(c=><div key={c.key} style={{borderBottom:"1px solid #ddd",padding:"8px 0"}}><strong>{c.name}</strong>{court&&<> · {c.slot==="judge"?"Jueza":c.slot==="left"?"Podio izquierdo":"Podio derecho"}</>}<p>{c.voiceName||"Sin voz"} · {c.voiceMatch||""}</p><small>{[c.gender,c.language,c.accent,c.age].filter(Boolean).join(" · ")}</small>{c.preview&&<audio controls preload="none" src={c.preview} style={{width:"100%",height:34}}/>}{((!project&&state.approval?.status!=="started")||inReview)&&<DirectorCharacter key={draft.id+"-"+c.key} actor={c} characters={data.characters} candidate={state.characterCandidate?.key===c.key?state.characterCandidate:null} locked={locked} paidEnabled={data.paidEnabled} onGenerate={extra=>characterAction("generateCharacter",c.key,{...extra,confirmed:true,requestId:crypto.randomUUID()})} onAttach={extra=>characterAction("attachCharacter",c.key,extra)}/>}{!fixedVoice(c)&&canEditVoices&&<button type="button" className={styles.secondary} disabled={locked} onClick={()=>openVoice(c)}>Buscar / cambiar voz</button>}{c.suggestedVoice&&canEditVoices&&<button type="button" disabled={locked} onClick={()=>{openVoice(c);setVoiceResults([c.suggestedVoice]);}}>Revisar voz sugerida</button>}</div>)}
     {voicePicker&&<div id="director-voice-picker" style={{padding:8}}><strong>Buscar voz</strong>{["gender","language","accent","age","search"].map(k=><label key={k}>{({gender:"Género (male/female)",language:"Idioma (es/en)",accent:"Acento (mexican/cuban)",age:"Edad (young/middle_aged/old)",search:"Nombre"})[k]}<input value={voicePicker[k]||""} onChange={e=>setVoicePicker(v=>({...v,[k]:e.target.value}))}/></label>)}<label><input type="checkbox" checked={voicePicker.shared} onChange={e=>setVoicePicker(v=>({...v,shared:e.target.checked}))}/> Biblioteca compartida</label><button type="button" disabled={locked} onClick={()=>findVoices(voicePicker)}>Buscar</button><button type="button" className={styles.secondary} onClick={()=>setVoicePicker(null)}>Cerrar</button>{voiceResults.map(v=><div key={v.id} style={{padding:8,borderBottom:"1px solid #ddd"}}><strong>{v.name}</strong><p>{[v.gender,v.language,v.accent,v.age].filter(Boolean).join(" · ")}</p>{v.preview&&<audio controls preload="none" src={v.preview} style={{width:"100%"}}/>}<button type="button" disabled={locked} onClick={()=>chooseVoice(v)}>Usar voz</button></div>)}</div>}
     </details>}
     <div className={styles.chatLines}>{draft.script.dialogue.map((line,i)=><div key={i}>{editable("dialogue",speakerNames[line.voice]||line.voice,line.text,i,line.voice)}</div>)}</div>
     {editable("ending","Final",draft.script.ending)}
     <p className={styles.muted}>Pulsa el lápiz para corregir cualquier sección sin consultar a la IA.</p>
     <details className={styles.directorMemory}><summary>Pauta de retención</summary><ul>{RETENTION_BEATS.map(([time,description])=><li key={time}><strong>{time}</strong><span>{description}</span></li>)}</ul><p className={styles.muted}>Ritmo flexible según el diálogo real. Efectos discretos solo cuando aportan al chiste.</p></details>
     <p className={styles.muted}>9:16 · {productionPlan?.length?productionPlan.map(c=>c.duration+" s").join(" + "):court?"2 fuentes de 15 s · juicio":"1 fuente de 15 s"} · {preview?.audioMode==="none"||!preview&&audioMode==="none"?"sin voz":preview?.audioMode==="reuse"||!preview&&audioMode==="reuse"?"audio reutilizado":"audio completo"} · 768p</p>
     {project||state.approval?.status==="started"&&state.approval.revision===draft.id?<>{(preview?.phase??project?.phase)==="images-review"?<div><h4>Revisar imágenes antes del video</h4><p className={styles.muted}>Video detenido hasta que apruebes. {audioMode==="none"?"No se generará voz.":audioMode==="reuse"?"Se conservará el audio anterior.":"El audio se generará después."}</p>{preview?.imageRevision&&<p role="status" className={styles.muted}>{preview.imageRevision.status==="generating"?"Generando corrección de "+(preview.imageRevision.name||"imagen")+"…":preview.imageRevision.status==="ready"?"Nueva versión guardada: "+preview.imageRevision.name+". Comprueba que la posición sea correcta.":preview.imageRevision.status==="uncertain"?"Corrección sin confirmar. Se conserva la última imagen guardada; no se repite automáticamente.":preview.imageRevision.error}</p>}<div style={{display:"grid",gridTemplateColumns:"repeat(2,minmax(0,1fr))",gap:8}}>{preview?.files?.map((f,i)=><figure key={f.path} style={{margin:0}}><img src={f.url} alt={f.name} style={{width:"100%",borderRadius:10}}/><button type="button" className={styles.secondary} disabled={locked||referenceIssues.length>0||preview.imageRevision?.status==="generating"} onClick={()=>setCorrection({index:Number(f.name.match(/Imagen_(\d+)/)?.[1])-1,text:""})}>Corregir imagen {Number(f.name.match(/Imagen_(\d+)/)?.[1])||i+1}</button><a href={f.url} target="_blank" rel="noreferrer" style={{display:"block",fontSize:12}}>Abrir imagen actual ↗</a>{f.prompt&&<details className={styles.directorMemory}><summary>{f.promptRecorded?"Prompt enviado":"Prompt original del plan"}</summary><p style={{fontSize:12,whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{f.prompt}</p></details>}{f.path?.includes("/revision-")&&<small style={{display:"block"}}>{f.path.split("/").pop().split("-Imagen_")[0].replace("revision-","Revisión ")} guardada · pendiente de tu revisión</small>}</figure>)}</div>{preview?.warning&&<p role="status" className={styles.muted}>{preview.warning}</p>}{incompleteImages&&<button type="button" disabled={locked||referenceIssues.length>0} onClick={completePendingImages}>Completar imágenes pendientes</button>}{correction&&<div><textarea value={correction.text} onChange={e=>setCorrection(c=>({...c,text:e.target.value}))} placeholder="¿Qué debe cambiar en esta imagen?"/><button type="button" disabled={locked||referenceIssues.length>0||preview?.imageRevision?.status==="generating"||!correction.text.trim()} onClick={revise}>Generar corrección</button><button type="button" className={styles.secondary} onClick={()=>setCorrection(null)}>Cancelar</button></div>}<div className={styles.directorMemory} style={{margin:"14px 0",padding:12}}>
 <h4>Duración y cantidad de videos</h4><p className={styles.muted}>Usa las imágenes existentes. Elige el material que necesitas para CapCut; cada fuente admite 5–15 segundos.</p>
 <div style={{display:"flex",flexWrap:"wrap",gap:6}}>{[[5],[10],[15],[15,15]].map(ds=><button key={ds.join(",")} type="button" className={styles.secondary} disabled={locked} onClick={()=>prepareClips(ds)}>{ds.length===2?"30 s (2 × 15)":ds[0]+" s"}</button>)}</div>
 <p><strong>{clipDurations.length} video(s) · {clipDurations.reduce((a,b)=>a+b,0)} s en total</strong></p>
 {clipDurations.map((duration,i)=><div key={i} style={{display:"flex",alignItems:"center",gap:8,marginBottom:8}}><label style={{flex:1}}>Video {i+1}<select value={duration} disabled={locked} onChange={e=>prepareClips(clipDurations.map((x,j)=>i===j?Number(e.target.value):x))}>{Array.from({length:11},(_,j)=>j+5).map(n=><option key={n} value={n}>{n} s</option>)}</select></label>{clipDurations.length>1&&<button type="button" className={styles.secondary} disabled={locked} onClick={()=>prepareClips(clipDurations.filter((_,j)=>i!==j))}>Quitar</button>}</div>)}
 <button type="button" className={styles.secondary} disabled={locked||clipDurations.length>=4||!clipDurations.length} onClick={()=>prepareClips([...clipDurations,15])}>+ Añadir video</button>
 {planBusy&&<p className={styles.muted}>Preparando prompts sin generar video…</p>}
 {productionPlan?.map((clip,i)=><details key={i} style={{marginTop:8}}><summary>Video {i+1} · {clip.duration} s · {clip.references.length} referencias</summary><p className={styles.muted}>Selecciona las imágenes en el orden original y ajusta el prompt si necesitas otra acción.</p>{preview?.files?.map((f,j)=><label key={f.name} className={styles.check}><input type="checkbox" checked={clip.references.includes(j)} disabled={locked} onChange={e=>changeClip(i,{references:e.target.checked?[...clip.references,j].sort((a,b)=>a-b):clip.references.filter(n=>n!==j)})}/> Imagen {j+1}</label>)}<textarea aria-label={"Prompt del video "+(i+1)} rows={7} value={clip.prompt} onChange={e=>changeClip(i,{prompt:e.target.value})}/></details>)}
 </div>{audioSelector()}<button type="button" disabled={locked||referenceIssues.length>0||incompleteImages||preview?.imageRevision?.status==="generating"||planBusy||!productionPlan?.length||productionPlan.some(v=>!v.references.length||!v.prompt.trim())||!preview?.files?.length||Boolean(correction)||(audioMode==="reuse"&&!audioSourceId)||(audioMode==="generate"&&issues.length>0)} onClick={continueImages}>Aprobar y continuar</button></div>:<><p className={styles.muted}>{preview?.phase==="image-start"?"Generando imágenes para revisión…":""}</p><button type="button" onClick={()=>onProduction(project||{id:draft.id})}>Ver producción ↗</button></>}</>:<>
     {audioSelector()}
     <label className={styles.check}><input type="checkbox" checked={drive} disabled={!data.driveConnected||locked} onChange={e=>setDrive(e.target.checked)}/> Guardar en Google Drive</label>
     {state.approval?.revision===draft.id&&state.approval.status==="needs-correction"&&<p role="alert" className={styles.error}>La revisión creativa encontró un problema de coherencia o retención. Corrige el guion con el lápiz o el chat antes de producir.</p>}
     <button className={styles.chatApprove} disabled={locked||referenceIssues.length>0||(audioMode==="generate"&&issues.length>0)||(audioMode==="reuse"&&!audioSourceId)||!data.paidEnabled||!data.configured||(state.approval?.revision===draft.id&&state.approval.status==="needs-correction")} onClick={()=>approve(false)}>{state.approval?.revision===draft.id&&state.approval.status==="paused"?"Continuar producción":court?"Aprobar y revisar imágenes":"Aprobar y producir"}</button>
     {!court&&<button type="button" className={styles.secondary} disabled={locked||referenceIssues.length>0||(audioMode==="generate"&&issues.length>0)||(audioMode==="reuse"&&!audioSourceId)||!data.paidEnabled||!data.configured} onClick={()=>approve(true)}>Aprobar y revisar imágenes</button>}
     {(!data.paidEnabled||!data.configured)&&<p className={styles.muted}>Producción de pago desactivada.</p>}</>}
    </>}
   </aside>
  </div>
 </section>;
}
