"use client";
import {useEffect,useRef,useState} from "react";
import css from "./WorldAI.module.css";
const DEFAULT="Keep the exact original 2D stickman character designs, clothing, proportions and living room. Luna turns toward Leo, frowns slightly, raises one hand and shakes her head once as if speaking. Leo blinks, looks surprised, raises both hands gently in a defensive gesture and leans back slightly. Natural expressive timing, subtle head and arm motion, both seated, fixed camera, stable sofa and background. No new objects, no text, no character changes, no morphing, vertical 9:16.";
const STATE={pending:"Generando",submitting:"Enviando",ready:"Listo",failed:"No completado",uncertain:"Envío sin confirmar"};
export default function SeedanceStudio(){
 const [token,T]=useState(""),[auth,A]=useState("checking"),[error,E]=useState(""),[prompt,P]=useState(DEFAULT),[ref,R]=useState(null),[consent,C]=useState(false),[sending,S]=useState(false),[jobs,J]=useState([]),[enabled,B]=useState(false),[show,H]=useState(null);
 const inFlight=useRef(false),request=useRef(null),checking=useRef(false);
 const headers={};
 async function refresh(quiet=false){
  if(checking.current)return;checking.current=true;
  try{const r=await fetch("/api/videos/seedance",{headers,cache:"no-store"}), d=await r.json();
   if(r.status===401){A("required");B(false);return} if(!r.ok)throw Error(d.error||"No conectado");A("ok");B(true);let rows=d.jobs||[];
   for(const j of rows.filter(x=>x.state==="pending").slice(0,1)){try{const s=await fetch("/api/videos/seedance?id="+j.id,{headers,cache:"no-store"}),a=await s.json();if(s.ok&&a.job)rows=rows.map(x=>x.id===j.id?a.job:x)}catch{}}
   J(rows);if(!quiet)E("");
  }catch(e){if(!quiet)E(e.message);B(false)}finally{checking.current=false;}
 }
 useEffect(()=>{void refresh();const i=setInterval(()=>void refresh(true),8000);return()=>clearInterval(i)},[]);
 async function login(e){e.preventDefault(); try{const r=await fetch("/api/videos/session",{method:"POST",headers:{authorization:"Bearer "+token}});if(!r.ok)throw Error("Token incorrecto.");T("");A("ok");void refresh()}catch(e){E(e.message)}}
 async function imageChange(e){const f=e.target.files?.[0];C(false);request.current=null;R(null);if(!f)return;
  if(!["image/png","image/jpeg","image/webp"].includes(f.type)||f.size>15*1024*1024){E("Selecciona PNG, JPG o WEBP de hasta 15 MB.");return}
  let bmp;try{bmp=await createImageBitmap(f);const s=Math.min(1,1280/Math.max(bmp.width,bmp.height));const c=document.createElement("canvas");c.width=Math.round(bmp.width*s);c.height=Math.round(bmp.height*s);const context=c.getContext("2d");context.fillStyle="white";context.fillRect(0,0,c.width,c.height);context.drawImage(bmp,0,0,c.width,c.height);const data=c.toDataURL("image/jpeg",.84);if(data.length>1400050||Math.min(c.width,c.height)<300)throw Error("Selecciona una imagen de al menos 300 píxeles por lado.");R({data,name:f.name});E("")}catch(e){E(e.message||"No se pudo leer la imagen")}finally{bmp?.close()}
 }
 const active=jobs.some(j=>["pending","submitting","uncertain"].includes(j.state));
 async function submit(e){e.preventDefault();if(inFlight.current||!enabled||!ref||!consent||active)return;inFlight.current=true;S(true);E("");request.current??=crypto.randomUUID();const id=request.current;
  try{const r=await fetch("/api/videos/seedance",{method:"POST",headers:{...headers,"content-type":"application/json"},body:JSON.stringify({id,prompt,reference:ref.data,confirmCost:true})}),j=await r.json();if(!r.ok)throw Error(j.error);J(old=>[j.job,...old.filter(x=>x.id!==j.job.id)]);C(false);request.current=null;H(j.job.id)}
  catch(e){E(e.message+" · No se repetirá automáticamente. Actualiza el historial antes de reenviar.");await refresh(true)}finally{S(false);inFlight.current=false}
 }
 const selected=jobs.find(j=>j.id===show);
 return <main className={css.shell}><header className={css.header}><a className={css.secondary} href="/">← VMV Viral</a><strong>SEEDANCE FAST</strong><span className={css.status}>AI Gateway</span></header><section className={css.content}>
 <h1>Leo y Luna.<br/>En movimiento.</h1><p>Convierte una imagen de referencia en un clip animado.</p>
 {auth==="required"?<form className={css.panel} onSubmit={login}><label className={css.label}>Acceso privado<input type="password" className={css.input} value={token} onChange={e=>T(e.target.value)} autoComplete="current-password" placeholder="Token de VMV Viral"/></label><button className={css.generate} type="submit">Entrar</button></form>:<p className={css.notice}>{auth==="ok"?"✓ Acceso privado activo":"Comprobando acceso privado..."}</p>}
 {error&&<p className={css.notice} role="alert">{error}</p>}
 <form className={css.panel} onSubmit={submit}>
 <label className={css.label}>Imagen de referencia<input type="file" accept="image/png,image/jpeg,image/webp" onChange={imageChange} disabled={sending}/></label>
 {ref&&<div className={css.reference}><img src={ref.data} alt="Imagen de referencia"/><span>{ref.name}</span></div>}
 <label className={css.label} htmlFor="seed-prompt">Describe la acción</label><textarea id="seed-prompt" value={prompt} rows={5} maxLength={2000} onChange={e=>{P(e.target.value);C(false);request.current=null}} disabled={sending}/>
 <div className={css.settings}><div><small>Modelo</small><b>1.0 Pro Fast</b></div><div><small>Duración</small><b>5 s</b></div><div><small>Formato</small><b>720p · 9:16</b></div></div>
 <p className={css.notice}>Estimado: US$0.103 por clip. Sin GPU alquilada ni voz nativa. Máximo cinco pruebas diarias. Descarga el resultado antes de que expire su enlace.</p>
 <label className={css.check}><input type="checkbox" checked={consent} onChange={e=>C(e.target.checked)} disabled={sending}/> Autorizo el costo de esta generación.</label>
 <button className={css.generate} disabled={!enabled||!ref||!consent||!prompt.trim()||sending||active} type="submit">{sending?"Enviando…":active?"Trabajo en curso o sin confirmar":"Generar video"}</button>
 </form>
 <div className={css.panel}><h2>Historial de pruebas</h2><button className={css.secondary} onClick={()=>refresh()}>Actualizar</button>{jobs.length===0&&<p>No hay pruebas todavía.</p>}
 {jobs.map(j=><article key={j.id} className={css.item}><div><strong>{j.prompt.slice(0,110)}{j.prompt.length>110?"…":""}</strong><span> {STATE[j.state]||j.state}</span></div><small>{new Date(j.createdAt).toLocaleString("es")}</small>{j.error&&<p role="status">{j.error}</p>}{j.state==="ready"&&<button className={css.secondary} onClick={()=>H(j.id)}>Ver video</button>}</article>)}
 {selected?.state==="ready"&&<><video key={selected.id} src={selected.video} controls playsInline style={{maxWidth:"100%",maxHeight:"70vh",display:"block",margin:"16px auto"}}/><a className={css.secondary} href={selected.video} target="_blank" rel="noreferrer">Abrir MP4 / descargar</a></>}
 </div></section></main>
}
