"use client";
import {useState} from "react";
import styles from "./studio.module.css";
export default function GPTDirect({token,data,api,onProduction}){
 const [title,T]=useState(""),[files,F]=useState([]),[dialogue,D]=useState("[]"),[audio,A]=useState("generate"),[source,S]=useState(""),[quantity,Q]=useState(1),[clips,C]=useState([{duration:15,references:"1,2",prompt:""},{duration:15,references:"1,2",prompt:""},{duration:15,references:"1,2",prompt:""},{duration:15,references:"1,2",prompt:""}]),[drive,G]=useState(true),[busy,B]=useState(false),[error,E]=useState(""),[draft,H]=useState(null);
 const setClip=(i,patch)=>C(old=>old.map((c,j)=>i===j?{...c,...patch}:c));
 function choose(list){if(draft)return;F(Array.from(list).slice(0,4));}
 async function prepare(){
  B(true);E("");try{
   const images=await Promise.all(files.map(async f=>({label:f.name,sha256:Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",await f.arrayBuffer())),v=>v.toString(16).padStart(2,"0")).join("")})));
   const spec={id:crypto.randomUUID(),title,images,clips:clips.slice(0,quantity).map(c=>({duration:Number(c.duration),references:c.references.split(",").map(n=>Number(n.trim())-1),prompt:c.prompt})),dialogue:JSON.parse(dialogue),audioMode:audio,audioSourceId:source,drive,resolution:"768p"};
   const result=await api({action:"direct-prepare",project:spec});H({...result,uploaded:false});await sendFiles(result);
  }catch(e){E(e.message);}finally{B(false);}
 }
 async function sendFiles(result){
  for(let i=0;i<files.length;i++){const form=new FormData();form.append("id",result.id);form.append("index",String(i));form.append("image",files[i]);const r=await fetch("/api/studio",{method:"POST",headers:{authorization:"Bearer "+token},body:form});if(!r.ok){const j=await r.json();throw Error(j.error||"Error subiendo imagen "+(i+1));}}
  H({...result,uploaded:true});
 }
 async function enqueue(){
  if(!draft?.uploaded||!confirm("Autorizar la producción exacta indicada, con cargos de ModelsLab y/o ElevenLabs según la selección."))return;
  B(true);E("");try{const r=await api({action:"direct-enqueue",id:draft.id,confirmed:true});await onProduction(r);H(null);T("");F([]);}catch(e){E(e.message);}finally{B(false);}
 }
 const locked=!!draft;
 return <section className={styles.card}><p>Sube imágenes ya aprobadas. VMV no crea imágenes, no modifica los prompts ni edita los videos.</p>
 <fieldset disabled={locked||busy} style={{border:0,padding:0,margin:0,display:"grid",gap:12}}><label>Título<input value={title} onChange={e=>T(e.target.value)}/></label>
 <label>Imágenes PNG (hasta 4)<div onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();choose(e.dataTransfer.files);}} style={{border:"2px dashed #9d8ac4",padding:14,borderRadius:10}}>Arrastra aquí o selecciona<input type="file" accept="image/png" multiple onChange={e=>choose(e.target.files)}/></div></label>
 {files.map((f,i)=><p key={i}>{i+1}. {f.name}</p>)}
 <label>Videos<select value={quantity} onChange={e=>Q(Number(e.target.value))}>{[0,1,2,3,4].map(n=><option key={n} value={n}>{n===0?"Sin video":n+" video"+(n===1?"":"s")}</option>)}</select></label>
 {clips.slice(0,quantity).map((c,i)=><div key={i}><strong>Video {i+1}</strong><label>Duración (segundos)<select value={c.duration} onChange={e=>setClip(i,{duration:Number(e.target.value)})}>{Array.from({length:11},(_,j)=>j+5).map(n=><option key={n}>{n}</option>)}</select></label><label>Imágenes de referencia (números separados por coma)<input value={c.references} onChange={e=>setClip(i,{references:e.target.value})}/></label><label>Prompt maestro exacto<textarea rows={5} value={c.prompt} onChange={e=>setClip(i,{prompt:e.target.value})}/></label></div>)}
 <label>Audio<select value={audio} onChange={e=>A(e.target.value)}><option value="generate">ElevenLabs por separado</option><option value="none">Sin generar voces</option><option value="reuse">Reutilizar audio guardado</option></select></label>
 {audio==="reuse"&&<label>Proyecto de audio<select value={source} onChange={e=>S(e.target.value)}><option value="">Selecciona</option>{data.projects.filter(p=>p.audioDuration).map(p=><option key={p.id} value={p.id}>{p.title}</option>)}</select></label>}
 <label>Guion exacto (JSON: speaker, voice, text)<textarea rows={6} value={dialogue} onChange={e=>D(e.target.value)}/></label>
 <label className={styles.check}><input type="checkbox" checked={drive} onChange={e=>G(e.target.checked)}/> Guardar en Google Drive</label></fieldset>
 {error&&<p role="alert">{error}</p>}
 {!draft?<button disabled={busy||!title.trim()} onClick={prepare}>Guardar material sin generar</button>:<><p>{draft.uploaded?"Material guardado y listo para autorizar.":"Carga pendiente. No se generó ningún medio."}</p>{!draft.uploaded&&<button disabled={busy} onClick={async()=>{B(true);E("");try{await sendFiles(draft);}catch(e){E(e.message);}finally{B(false);}}}>Reintentar carga</button>}<button disabled={busy||!draft.uploaded||!data.paidEnabled} onClick={enqueue}>Autorizar y poner en cola</button></>}
 </section>;
}
