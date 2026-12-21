"use client";
import {useEffect,useState,useRef} from "react";
import styles from "./studio.module.css";
const terminal=p=>["ready","failed","uncertain","images-review","supplement-draft"].includes(p);
export default function StudioSupplements({api,projects,preferredId,scope}){
 const [open,Open]=useState(false),[parent,Parent]=useState(""),[assets,Assets]=useState(null),[selected,Selected]=useState([]),[duration,Duration]=useState(5),[mode,Mode]=useState("existing"),[request,Request]=useState(""),[plan,Plan]=useState(null),[busy,Busy]=useState(""),[error,ErrorText]=useState(""),[revision,Revision]=useState(null),[promptEdits,PromptEdits]=useState({});
 const pendingId=useRef(null),activeParent=useRef("");
 const eligible=projects.filter(p=>p.phase==="ready"&&!p.parentProjectId&&!p.supplement);
 useEffect(()=>{const next=eligible.some(p=>p.id===preferredId)?preferredId:"";Parent(next);activeParent.current=next;Assets(null);Selected([]);Plan(null);pendingId.current=null;},[scope,preferredId]);
 const load=async(id=parent)=>{if(!id)return;const result=await api(null,"?supplements="+encodeURIComponent(id));if(activeParent.current===id)Assets(result);};
 useEffect(()=>{activeParent.current=parent;if(!parent||!open)return;load(parent).catch(e=>ErrorText(e.message));},[parent,open]);
 useEffect(()=>{if(!parent||!open||!assets?.jobs.some(j=>!terminal(j.phase)))return;const t=setInterval(()=>load(parent).catch(()=>{}),6000);return()=>clearInterval(t);},[parent,open,assets?.jobs.some(j=>!terminal(j.phase))]);
 function resetForm(){Selected([]);Request("");Plan(null);pendingId.current=null;}
 function changeParent(id){activeParent.current=id;Parent(id);Assets(null);resetForm();ErrorText("");}
 function toggle(f){const key=f.projectId+"/"+f.name;Selected(old=>old.some(x=>x.projectId+"/"+x.name===key)?old.filter(x=>x.projectId+"/"+x.name!==key):old.length<4?[...old,{projectId:f.projectId,name:f.name}]:old);Plan(null);pendingId.current=null;}
 async function prepare(){
  if(!parent||!selected.length||!request.trim()||busy)return;
  Busy("Preparando instrucciones…");ErrorText("");pendingId.current=null;
  try{Plan(await api({action:"supplement-plan",parentId:parent,selected,duration,imageMode:mode,request}));}catch(e){ErrorText(e.message);}finally{Busy("");}
 }
 async function start(){
  if(!plan||busy||!selected.length)return;
  if(!confirm(mode==="existing"?`¿Generar una toma de ${duration} segundos sin voz, usando las imágenes seleccionadas?`:"¿Generar solo una imagen adicional? Podrás revisarla antes de autorizar el video."))return;
  const id=pendingId.current??crypto.randomUUID();pendingId.current=id;Busy("Enviando solicitud…");ErrorText("");
  try{await api({action:"supplement-start",id,parentId:parent,selected,duration,imageMode:mode,...plan,confirmed:true});resetForm();await load();}catch(e){ErrorText(e.message+" Conservamos la misma solicitud para evitar duplicados.");}finally{Busy("");}
 }
 async function approve(job){
  if(busy||!confirm(`¿Generar el video de ${job.clipDuration} segundos con esta imagen? No se generará voz.`))return;
  Busy("Generando video…");ErrorText("");try{await api({action:"supplement-approve",id:job.id,prompt:promptEdits[job.id]??job.prompt,confirmed:true});await load();}catch(e){ErrorText(e.message);}finally{Busy("");}
 }
 async function correct(){
  if(!revision?.text.trim()||busy||!confirm("¿Generar una corrección solo de esta imagen adicional? Las imágenes originales no se modificarán."))return;
  Busy("Corrigiendo imagen…");ErrorText("");try{await api({action:"revise-image",id:revision.id,index:0,prompt:revision.text,confirmed:true});Revision(null);await load();}catch(e){ErrorText(e.message);}finally{Busy("");}
 }
 const disabled=Boolean(busy),formLocked=disabled||Boolean(pendingId.current);
 return <details open={open} onToggle={e=>Open(e.currentTarget.open)} className={styles.directorMemory}>
  <summary>+ Tomas adicionales para CapCut</summary>
  <p className={styles.muted}>Crea una toma nueva sin cambiar el guion, las voces ni los videos originales.</p>
  <label>Proyecto terminado<select value={parent} disabled={disabled} onChange={e=>changeParent(e.target.value)}><option value="">Seleccionar proyecto</option>{eligible.map(p=><option key={p.id} value={p.id}>{p.title}</option>)}</select></label>
  {parent&&<>{!assets?<p>Consultando imágenes…</p>:<>
   <strong>Selecciona 1–4 imágenes de referencia</strong>
   <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(95px,1fr))",gap:8,maxHeight:340,overflowY:"auto"}}>{assets.images.map(f=>{const checked=selected.some(x=>x.projectId===f.projectId&&x.name===f.name);return <button title={f.label} aria-pressed={checked} key={f.projectId+"/"+f.name} type="button" disabled={formLocked||(!checked&&selected.length>=4)} onClick={()=>toggle(f)} style={{padding:4,border:checked?"3px solid #6744ba":"1px solid #ccc",borderRadius:8,background:checked?"#eee8ff":"white",color:"#282439"}}><img src={f.url} alt={f.label} style={{width:"100%",height:110,objectFit:"cover",borderRadius:5}}/><small>{checked?"✓ ":""}{f.label}</small></button>;})}</div>
   <div style={{display:"grid",gridTemplateColumns:"1fr 1.5fr",gap:8,marginTop:12}}><label>Duración<select value={duration} disabled={formLocked} onChange={e=>{Duration(+e.target.value);Plan(null);pendingId.current=null;}}>{Array.from({length:11},(_,i)=>i+5).map(n=><option key={n} value={n}>{n} segundos</option>)}</select></label><label>Imagen<select value={mode} disabled={formLocked} onChange={e=>{Mode(e.target.value);Plan(null);pendingId.current=null;}}><option value="existing">Reutilizar seleccionadas</option><option value="correct">Corregir una referencia</option><option value="new">Crear una imagen nueva</option></select></label></div>
   <label>¿Qué toma necesitas?<textarea rows={3} value={request} disabled={formLocked} onChange={e=>{Request(e.target.value);Plan(null);pendingId.current=null;}} placeholder="Ej.: Primer plano de Miguel molesto, mira a la jueza, cruza los brazos y respira fuerte. No habla."/></label>
   <button type="button" disabled={formLocked||!selected.length||!request.trim()} onClick={prepare}>Preparar prompt</button>
   {plan&&<div style={{marginTop:12}}><label>Título<input value={plan.title} maxLength={80} disabled={disabled||Boolean(pendingId.current)} onChange={e=>Plan({...plan,title:e.target.value})}/></label>{mode!=="existing"&&<label>Prompt de imagen<textarea rows={4} value={plan.imagePrompt} disabled={disabled||Boolean(pendingId.current)} onChange={e=>Plan({...plan,imagePrompt:e.target.value})}/></label>}<label>Prompt de video<textarea rows={5} value={plan.prompt} disabled={disabled||Boolean(pendingId.current)} onChange={e=>Plan({...plan,prompt:e.target.value})}/></label><button type="button" disabled={disabled||!plan.prompt.trim()||mode!=="existing"&&!plan.imagePrompt.trim()} onClick={start}>{mode==="existing"?`Generar toma de ${duration} s`:"Generar y revisar imagen"}</button><p className={styles.muted}>Una generación de video. Sin coste de voz. {mode!=="existing"?"Una imagen adicional antes del video.":""}</p></div>}
   {assets.jobs.length>0&&<h4>Tomas del proyecto</h4>}{assets.jobs.map(job=><div key={job.id} style={{border:"1px solid #ddd",borderRadius:10,padding:10,margin:"8px 0"}}><strong>{job.title} · {job.clipDuration} s</strong><p className={styles.muted}>{job.phase==="ready"?"Lista":job.phase==="images-review"?"Esperando aprobación de imagen":job.phase==="uncertain"?"Solicitud sin confirmar; no se repetirá":job.phase==="failed"?"Detenida":job.phase==="drive"?"Guardando en Drive":"En producción"}</p>{job.error&&<p className={styles.error}>{job.error}</p>}{job.phase==="images-review"&&<>{job.files.filter(f=>f.mime.startsWith("image/")).map(f=><img key={f.name} src={f.url} alt={f.name} style={{maxWidth:180,borderRadius:8}}/>)}<button disabled={disabled} type="button" className={styles.secondary} onClick={()=>Revision({id:job.id,text:""})}>Corregir imagen</button>{revision?.id===job.id&&<><textarea value={revision.text} onChange={e=>Revision({...revision,text:e.target.value})} placeholder="Cambio solicitado"/><button type="button" disabled={disabled||!revision.text.trim()} onClick={correct}>Corregir</button></>}<label>Prompt del video<textarea rows={4} value={promptEdits[job.id]??job.prompt} onChange={e=>PromptEdits(old=>({...old,[job.id]:e.target.value}))}/></label><button type="button" disabled={disabled} onClick={()=>approve(job)}>Aprobar imagen y generar video</button></>}{job.files.find(f=>f.name==="Video_sin_audio.mp4")?<a href={job.files.find(f=>f.name==="Video_sin_audio.mp4").url} download>Descargar toma sin audio</a>:job.files.find(f=>f.name==="Video_original.mp4")?<a href={job.files.find(f=>f.name==="Video_original.mp4").url} download>Descargar original (silenciar en CapCut)</a>:null}</div>)}
  </>}</>}
  {busy&&<p role="status">{busy}</p>}{error&&<p className={styles.error} role="alert">{error}</p>}
 </details>;
}
