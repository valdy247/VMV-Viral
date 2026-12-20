"use client";
import {useEffect,useRef,useState} from "react";
import styles from "./studio.module.css";
const names={leo:"Leo",luna:"Luna",doctor:"Doctor / secundario"};
export default function StudioChat({token,data,onProduction}){
 const [state,setState]=useState(null),[input,setInput]=useState(""),[pending,setPending]=useState(""),[error,setError]=useState(""),[drive,setDrive]=useState(data.driveConnected);
 const bottom=useRef(null),working=useRef(false);
 async function api(body){const r=await fetch("/api/studio/chat",{method:body?"POST":"GET",headers:{authorization:"Bearer "+token,"content-type":"application/json"},...(body?{body:JSON.stringify(body)}:{})});const d=await r.json();if(!r.ok)throw Error(d.error||"No se pudo comunicar con el director.");return d;}
 useEffect(()=>{let live=true;api().then(s=>live&&setState(s)).catch(e=>live&&setError(e.message));return()=>{live=false;};},[token]);
 useEffect(()=>{if(state?.busy&&!pending){const t=setInterval(()=>api().then(setState).catch(()=>{}),4000);return()=>clearInterval(t);}},[state?.busy,pending,token]);
 useEffect(()=>{if(state?.messages?.length)bottom.current?.scrollIntoView({block:"nearest"});},[state?.messages?.length,pending]);
 useEffect(()=>setDrive(data.driveConnected),[data.driveConnected]);
 async function send(e){e?.preventDefault();const text=input.trim();if(!text||working.current||state?.busy)return;working.current=true;setPending("Escribiendo el guion…");setError("");setInput("");
 try{const d=await api({action:"message",text,requestId:crypto.randomUUID()});setState(d);}catch(e){setError(e.message+" Actualiza el chat antes de reenviar.");setInput(text);try{setState(await api());}catch{}}finally{setPending("");working.current=false;}}
 async function approve(){if(!state?.draft||working.current||state.busy)return;
 if(!confirm("¿Aprobar este guion y producirlo? Presupuesto orientativo de medios: hasta $2.46, más el costo variable del chat y la edición IA. No se repetirá un proyecto ya creado."))return;
 working.current=true;setPending("Preparando prompts y producción…");setError("");
 try{const r=await api({action:"approve",revision:state.draft.id,confirmed:true,drive});setState(r.chat);if(r.project)await onProduction(r.project);}catch(e){setError(e.message+" Actualiza antes de volver a intentar.");try{setState(await api());}catch{}}finally{working.current=false;setPending("");}}
 const draft=state?.draft,project=draft&&data.projects.find(p=>p.id===draft.id),locked=Boolean(pending||state?.busy||!state);
 return <section className={styles.card+" "+styles.chatCard}>
  <header className={styles.chatHeader}><div><h2>Director creativo</h2><p>Guion, cambios y producción desde un solo chat.</p></div><button className={styles.secondary} disabled={Boolean(pending)} onClick={()=>api().then(s=>{setState(s);setError("");}).catch(e=>setError(e.message))}>Actualizar</button></header>
  <div className={styles.chatLayout}>
   <div className={styles.chatMain}>
    <div className={styles.chatMessages} role="log" aria-live="polite">
    {!state?.messages?.length&&<div className={styles.chatWelcome}><h3>¿Qué historia hacemos hoy?</h3><p>Pídeme una idea, cambia cualquier diálogo y aprueba el guion cuando estés conforme.</p><div className={styles.chatSuggestions}>{["Hagamos un guion de Leo y Luna","Dame una historia picante y graciosa","Quiero un final inesperado"].map(s=><button key={s} className={styles.secondary} onClick={()=>setInput(s)} disabled={locked}>{s}</button>)}</div></div>}
    {state?.messages.map((m,i)=><div key={i} className={m.role==="user"?styles.chatUser:styles.chatAssistant}><small>{m.role==="user"?"Tú":"Director"}</small><div>{m.text}</div></div>)}
    {(pending||state?.busy)&&<p className={styles.muted} role="status">{pending||"Solicitud en proceso…"}</p>}<div ref={bottom}/>
    </div>
    <form className={styles.chatComposer} onSubmit={send}><textarea aria-label="Mensaje al director creativo" placeholder="Hagamos un guion…" value={input} maxLength={3000} rows={3} onChange={e=>setInput(e.target.value)} onKeyDown={e=>{if(e.key==="Enter"&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();send();}}}/><button disabled={locked||!input.trim()} type="submit">Enviar ↑</button></form>
    <p className={styles.muted}>Usa tu AI Gateway, no tus créditos de ChatGPT. El chat tiene un costo API variable; los medios solo se generan al aprobar.</p>{(error||state?.error)&&<p className={styles.error} role="alert">{error||state.error}</p>}
   </div>
   <aside className={styles.chatDraft}>
    <h3>Guion actual</h3>
    {!draft?<p className={styles.muted}>Tu guion aparecerá aquí. Podrás pedir todos los cambios necesarios antes de producirlo.</p>:<>
     <h4>{draft.script.title}</h4><p className={styles.muted}>{draft.script.setting}</p>
     <div className={styles.chatLines}>{draft.script.dialogue.map((line,i)=><div key={i}><strong>{names[line.voice]||line.voice}</strong><p>{line.text}</p></div>)}</div>
     {draft.script.ending&&<p className={styles.muted}><strong>Final:</strong> {draft.script.ending}</p>}
     <p className={styles.muted}>9:16 · 15 s · 768p · edición automática y risa final</p>
     {project||state.approval?.status==="started"&&state.approval.revision===draft.id?<button type="button" onClick={()=>onProduction(project||{id:draft.id})}>Ver producción ↗</button>:<>
     <label className={styles.check}><input type="checkbox" checked={drive} disabled={!data.driveConnected||locked} onChange={e=>setDrive(e.target.checked)}/> Guardar en Google Drive</label>
     <button className={styles.chatApprove} disabled={locked||!data.paidEnabled||!data.configured} onClick={approve}>{state.approval?.revision===draft.id&&state.approval.status==="paused"?"Continuar producción":"Aprobar y producir"}</button>
     {(!data.paidEnabled||!data.configured)&&<p className={styles.muted}>Producción de pago desactivada.</p>}</>}
    </>}
   </aside>
  </div>
 </section>;
}
