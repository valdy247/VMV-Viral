"use client";
import {useEffect,useRef,useState} from "react";
import styles from "./studio.module.css";
import {RETENTION_BEATS} from "../../lib/studio-retention.mjs";
const names={leo:"Leo",luna:"Luna",doctor:"Doctor / secundario"};
export default function StudioChat({token,data,onProduction}){
 const [state,setState]=useState(null),[input,setInput]=useState(""),[pending,setPending]=useState(""),[error,setError]=useState(""),[drive,setDrive]=useState(data.driveConnected);
 const [editing,setEditing]=useState(null),[editError,setEditError]=useState(""),[rule,setRule]=useState("");
 const bottom=useRef(null),working=useRef(false);
 async function api(body){const r=await fetch("/api/studio/chat",{method:body?"POST":"GET",headers:{authorization:"Bearer "+token,"content-type":"application/json"},...(body?{body:JSON.stringify(body)}:{})});const d=await r.json();if(!r.ok)throw Error(d.error||"No se pudo comunicar con el director.");return d;}
 useEffect(()=>{let live=true;api().then(s=>live&&setState(s)).catch(e=>live&&setError(e.message));return()=>{live=false;};},[token]);
 useEffect(()=>{if(state?.busy&&!pending){const t=setInterval(()=>api().then(setState).catch(()=>{}),4000);return()=>clearInterval(t);}},[state?.busy,pending,token]);
 useEffect(()=>{if(state?.messages?.length)bottom.current?.scrollIntoView({block:"nearest"});},[state?.messages?.length,pending]);
 useEffect(()=>setDrive(data.driveConnected),[data.driveConnected]);
 async function send(e){e?.preventDefault();const text=input.trim();if(!text||working.current||state?.busy||editing)return;working.current=true;setPending("Escribiendo el guion…");setError("");setInput("");
 try{const d=await api({action:"message",text,requestId:crypto.randomUUID()});setState(d);}catch(e){setError(e.message+" Actualiza el chat antes de reenviar.");setInput(text);try{setState(await api());}catch{}}finally{setPending("");working.current=false;}}
 async function approve(){if(!state?.draft||working.current||state.busy||editing)return;
 if(!confirm("¿Aprobar este guion y producirlo? Presupuesto orientativo de medios: hasta $2.46, más el costo variable del chat y la edición IA. Si hay un defecto visual concreto, se permite una sola ronda extra: hasta dos tomas de 5 s o una regeneración de 15 s, con hasta dos imágenes adicionales y costo variable. No se repetirá un proyecto ya creado."))return;
 working.current=true;setPending("Revisando coherencia y preparando producción…");setError("");
 try{const r=await api({action:"approve",revision:state.draft.id,confirmed:true,drive});setState(r.chat);if(r.project)await onProduction(r.project);}catch(e){setError(e.message+" Actualiza antes de volver a intentar.");try{setState(await api());}catch{}}finally{working.current=false;setPending("");}}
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
 const draft=state?.draft,project=draft&&data.projects.find(p=>p.id===draft.id),locked=Boolean(pending||state?.busy||!state||editing);
 function editable(field,label,text,index,voice){
  const selected=editing?.field===field&&editing?.index===index;
  if(selected)return <div className={styles.inlineEdit}>
    <label>{label}{field==="dialogue"&&<select aria-label="Personaje" value={editing.voice} disabled={Boolean(pending)} onChange={e=>setEditing(v=>({...v,voice:e.target.value}))}>{Object.entries(names).map(([id,name])=><option key={id} value={id}>{name}</option>)}</select>}
    {field==="title"?<input autoFocus value={editing.text} maxLength={100} disabled={Boolean(pending)} onChange={e=>setEditing(v=>({...v,text:e.target.value}))}/>:<textarea autoFocus rows={field==="setting"?5:3} value={editing.text} maxLength={field==="ending"?1000:field==="dialogue"?1600:3000} disabled={Boolean(pending)} onChange={e=>setEditing(v=>({...v,text:e.target.value}))}/>}</label>
    <div className={styles.editActions}><button type="button" disabled={Boolean(pending)||(!editing.text.trim()&&field!=="ending")} onClick={saveEdit}>Guardar</button><button type="button" className={styles.secondary} disabled={Boolean(pending)} onClick={()=>{setEditing(null);setEditError("");}}>Cancelar</button></div>
    {editError&&<p role="alert" className={styles.error}>{editError}</p>}
  </div>;
  return <div className={styles.editableSection}><div className={styles.editableBody}>{field==="title"?<h4>{text}</h4>:field==="dialogue"?<><strong>{label}</strong><p>{text}</p></>:<p className={styles.muted}><strong>{label}: </strong>{text||"Sin definir"}</p>}</div>
   <button type="button" className={styles.pencil} disabled={locked} title={"Editar "+label} aria-label={"Editar "+label+(index!==undefined?" "+(index+1):"")} onClick={()=>{setEditError("");setEditing({field,index,text,voice,revision:draft.id});}}>✎</button></div>;
 }
 return <section className={styles.card+" "+styles.chatCard}>
  <header className={styles.chatHeader}><div><h2>Director creativo</h2><p>Guion, cambios y producción desde un solo chat.</p></div><button className={styles.secondary} disabled={Boolean(pending)||Boolean(editing)} onClick={()=>api().then(s=>{setState(s);setError("");}).catch(e=>setError(e.message))}>Actualizar</button></header>
  <div className={styles.chatLayout}>
   <div className={styles.chatMain}>
    <div className={styles.chatMessages} role="log" aria-live="polite">
    {!state?.messages?.length&&<div className={styles.chatWelcome}><h3>¿Qué historia hacemos hoy?</h3><p>Pídeme una idea, cambia cualquier diálogo y aprueba el guion cuando estés conforme.</p><div className={styles.chatSuggestions}>{["Hagamos un guion de Leo y Luna","Dame una historia picante y graciosa","Quiero un final inesperado"].map(s=><button key={s} className={styles.secondary} onClick={()=>setInput(s)} disabled={locked}>{s}</button>)}</div></div>}
    {state?.messages.map((m,i)=><div key={i} className={m.role==="user"?styles.chatUser:styles.chatAssistant}><small>{m.role==="user"?"Tú":"Director"}</small><div>{m.text}</div></div>)}
    {(pending||state?.busy)&&<p className={styles.muted} role="status">{pending||"Solicitud en proceso…"}</p>}<div ref={bottom}/>
    </div>
    <form className={styles.chatComposer} onSubmit={send}><textarea aria-label="Mensaje al director creativo" placeholder="Hagamos un guion…" value={input} maxLength={3000} rows={3} onChange={e=>setInput(e.target.value)} onKeyDown={e=>{if(e.key==="Enter"&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();send();}}}/><button disabled={locked||!input.trim()} type="submit">Enviar ↑</button></form>
    <p className={styles.muted}>Usa tu AI Gateway, no tus créditos de ChatGPT. El chat aprende de tus correcciones; los medios solo se generan al aprobar.</p>
    {state&&<details className={styles.directorMemory}><summary>Memoria del director · {state.memory?.length??0} reglas aprendidas</summary><p className={styles.muted}>Las correcciones generales se conservan para futuras historias. Añade o elimina reglas sin consultar a la IA.</p><ul>{(state.memory||[]).map(r=><li key={r}><span>{r}</span><button type="button" className={styles.secondary} disabled={locked} aria-label={"Eliminar regla: "+r} onClick={()=>remember(r,true)}>Eliminar</button></li>)}</ul><div className={styles.memoryInput}><textarea rows={2} maxLength={400} placeholder="Ej.: Mantener las herramientas fuera de cuadro hasta el remate." aria-label="Nueva regla del director" value={rule} onChange={e=>setRule(e.target.value)}/><button type="button" disabled={locked||!rule.trim()} onClick={()=>remember(rule)}>Guardar regla</button></div></details>}{(error||state?.error)&&<p className={styles.error} role="alert">{error||state.error}</p>}
   </div>
   <aside className={styles.chatDraft}>
    <h3>Guion actual</h3>
    {!draft?<p className={styles.muted}>Tu guion aparecerá aquí. Podrás pedir todos los cambios necesarios antes de producirlo.</p>:<>
     {editable("title","Título",draft.script.title)}
     {editable("setting","Escena",draft.script.setting)}
     <div className={styles.chatLines}>{draft.script.dialogue.map((line,i)=><div key={i}>{editable("dialogue",names[line.voice]||line.voice,line.text,i,line.voice)}</div>)}</div>
     {editable("ending","Final",draft.script.ending)}
     <p className={styles.muted}>Pulsa el lápiz para corregir cualquier sección sin consultar a la IA.</p>
     <details className={styles.directorMemory}><summary>Pauta de retención</summary><ul>{RETENTION_BEATS.map(([time,description])=><li key={time}><strong>{time}</strong><span>{description}</span></li>)}</ul><p className={styles.muted}>Ritmo flexible según el diálogo real. Efectos discretos solo cuando aportan al chiste.</p></details>
     <p className={styles.muted}>9:16 · 15 s · 768p · edición automática y risa final</p>
     {project||state.approval?.status==="started"&&state.approval.revision===draft.id?<button type="button" onClick={()=>onProduction(project||{id:draft.id})}>Ver producción ↗</button>:<>
     <label className={styles.check}><input type="checkbox" checked={drive} disabled={!data.driveConnected||locked} onChange={e=>setDrive(e.target.checked)}/> Guardar en Google Drive</label>
     {state.approval?.revision===draft.id&&state.approval.status==="needs-correction"&&<p role="alert" className={styles.error}>La revisión creativa encontró un problema de coherencia o retención. Corrige el guion con el lápiz o el chat antes de producir.</p>}
     <button className={styles.chatApprove} disabled={locked||!data.paidEnabled||!data.configured||(state.approval?.revision===draft.id&&state.approval.status==="needs-correction")} onClick={approve}>{state.approval?.revision===draft.id&&state.approval.status==="paused"?"Continuar producción":"Aprobar y producir"}</button>
     {(!data.paidEnabled||!data.configured)&&<p className={styles.muted}>Producción de pago desactivada.</p>}</>}
    </>}
   </aside>
  </div>
 </section>;
}
