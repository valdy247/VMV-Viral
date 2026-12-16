"use client";
import {useEffect,useRef,useState} from "react";
import css from "./WorldAI.module.css";
const states={queued:"En cola",starting:"Encendiendo GPU",generating:"Generando video",saving:"Guardando y verificando",ready:"Listo",failed:"No completado",shutdown_attention:"Verificando apagado"};
const active=new Set(["queued","starting","generating","saving","shutdown_attention"]);
const errors={world_ai_not_configured:"Falta configurar el generador.",world_ai_busy:"Ya existe una generación en curso.",invalid_prompt_or_reference:"Revisa el texto o la imagen.",request_conflict:"La solicitud ya existe con otros datos.",world_ai_unavailable:"Servicio temporalmente no disponible."};
export default function WorldAI({token,setToken,onExit}){
 const [prompt,P]=useState(""),[reference,R]=useState(null),[mode,M]=useState("create"),[data,D]=useState(null),[error,E]=useState(""),[sending,S]=useState(false),[confirmed,C]=useState(false),[playing,V]=useState(null),[access,A]=useState("checking"),[connectionError,CE]=useState("");
 const busy=useRef(false),requestId=useRef(null);
 const running=data?.jobs?.some(j=>active.has(j.status));
 useEffect(()=>{D(null);A("checking");CE("");const ctrl=new AbortController();let inflight=false;
 async function poll(){if(inflight||ctrl.signal.aborted)return;inflight=true;try{const r=await fetch("/api/videos/world-ai",{headers:token?{authorization:"Bearer "+token}:{},credentials:"same-origin",cache:"no-store",signal:ctrl.signal});const j=await r.json();if(ctrl.signal.aborted)return;if(r.status===401){D(null);A("required");CE("");return;}if(!r.ok)throw Error(j.error||"No conectado");D(j);A("authenticated");CE("");}catch(e){if(!ctrl.signal.aborted){D(null);A("unavailable");CE(e.message)}}finally{inflight=false;}}
 void poll();const timer=setInterval(poll,5000);return()=>{clearInterval(timer);ctrl.abort()};
 },[token]);
 async function fileChange(e){E("");requestId.current=null;const f=e.target.files?.[0];if(!f){R(null);return;}if(!["image/jpeg","image/png"].includes(f.type)||f.size>2000000){R(null);E("Selecciona una imagen PNG o JPG de hasta 2 MB.");e.target.value="";return;}const reader=new FileReader();reader.onload=()=>R({name:f.name,data:reader.result});reader.onerror=()=>{R(null);E("No se pudo leer la imagen.");};reader.readAsDataURL(f);}
 async function submit(e){e.preventDefault();if(busy.current||!confirmed||!data?.enabled||running||!prompt.trim())return;
  busy.current=true;S(true);E("");requestId.current??=crypto.randomUUID();
  try{const r=await fetch("/api/videos/world-ai",{method:"POST",credentials:"same-origin",headers:{...(token?{authorization:"Bearer "+token}:{}),"content-type":"application/json"},body:JSON.stringify({id:requestId.current,prompt,reference:reference?.data??null,confirmCost:true})});const j=await r.json();if(!r.ok)throw Error(errors[j.error]||j.error||"No se pudo iniciar");if(!j.job?.id)throw Error("Respuesta de trabajo inválida");D(old=>({...old,jobs:[j.job,...(old?.jobs||[]).filter(x=>x.id!==j.job.id)]}));M("history");C(false);requestId.current=null;}catch(e){E(e.message);}finally{busy.current=false;S(false);}
 }
 const gpu=data?.gpu==="RUNNING"?"GPU encendida":data?.gpu==="EXITED"?"GPU apagada":data?.gpu==="ERROR"?"GPU detenida con error":"GPU sin verificar";
 return <main className={css.shell}><header className={css.header}><button className={css.secondary} onClick={onExit}>← VMV Viral</button><strong>VMV / WORLD AI</strong><span className={css.status}>{gpu}</span></header><section className={css.content}>
 <div className={css.eyebrow}>ESTUDIO DE ANIMACIÓN · 2.5D</div><h1>Tu imaginación.<br/>En movimiento.</h1>
 <div className={css.tabs}><button aria-pressed={mode==="create"} onClick={()=>M("create")}>Crear</button><button aria-pressed={mode==="history"} onClick={()=>M("history")}>Historial {data?.jobs?.length||""}</button></div>
 {access==="authenticated"?<p className={css.notice} role="status">✓ Acceso privado activo</p>:<><label className={css.label}>Acceso privado<input className={css.input} type="password" autoComplete="current-password" value={token} onChange={e=>{setToken(e.target.value);E("");C(false);requestId.current=null}} placeholder="El mismo token de tu biblioteca"/></label>{access==="required"&&<p className={css.notice} role="status">{token?"Token no válido. Comprueba tu acceso de VMV Viral.":"Inicia sesión en la biblioteca o introduce tu token de VMV Viral."}</p>}{access==="checking"&&<p className={css.notice} role="status">Comprobando acceso privado…</p>}</>}
 {connectionError&&<p className={css.notice} role="alert">{connectionError}</p>}
 {data&&!data.enabled&&<p className={css.notice} role="status">Generador desactivado. Faltan configuraciones seguras; no se encenderá la GPU.</p>}
 {error&&<p className={css.notice} role="alert">{error}</p>}
 {mode==="create"?<form className={css.panel} onSubmit={submit}>
 <label className={css.label} htmlFor="world-prompt">Describe tu escena</label><textarea id="world-prompt" value={prompt} onChange={e=>{P(e.target.value);C(false);requestId.current=null}} maxLength={2000} rows={5} placeholder="Un perro conduce un automóvil por una ciudad..." disabled={sending}/>
 <small>{prompt.length}/2000</small>
 <label className={css.upload}>＋ Imagen de referencia (opcional, beta)<input type="file" accept="image/png,image/jpeg" onChange={fileChange} disabled={sending}/></label>{reference&&<div className={css.reference}><img src={reference.data} alt="Referencia seleccionada"/><span>{reference.name}</span><button type="button" onClick={()=>{R(null);C(false);requestId.current=null}}>Quitar</button></div>}
 <div className={css.settings}><div><small>Estilo</small><b>2.5D</b></div><div><small>Duración</small><b>5 s</b></div><div><small>Formato</small><b>9:16</b></div></div>
 <div className={css.notice}>Referencia medida: $0,04 por clip en inferencia. El arranque, la transferencia y el almacenamiento pueden aumentar el costo. Límite de sesión: 15 minutos de GPU a tarifa máxima de $1/h, más almacenamiento.</div>
 <label className={css.check}><input type="checkbox" checked={confirmed} onChange={e=>C(e.target.checked)}/> Autorizo el costo de esta generación.</label>
 <button className={css.generate} disabled={access!=="authenticated"||!data?.enabled||running||sending||!confirmed||!prompt.trim()}>{sending?"Solicitando…":running?"Generación en curso":"Generar video"}</button>
 </form>:<div className={css.panel}>{!data?.jobs?.length?<p>No hay generaciones todavía.</p>:data.jobs.map(j=><article key={j.id} className={css.item}><div className={css.itemhead}><strong>{j.prompt}</strong><span>{states[j.status]||j.status}</span></div><small>{new Date(j.createdAt).toLocaleString()} · {j.gpuOff?"Apagado confirmado":"Apagado aún no confirmado"}</small>{j.status==="ready"&&j.videoUrl&&<><button className={css.secondary} onClick={()=>V(playing===j.id?null:j.id)}>{playing===j.id?"Cerrar":"Reproducir"}</button>{playing===j.id&&<video controls playsInline preload="metadata" src={j.videoUrl}/>}<a className={css.secondary} href={j.videoUrl} target="_blank" rel="noreferrer">Abrir MP4</a></>}{j.error&&<p className={css.notice}>{j.status==="shutdown_attention"?"La GPU necesita confirmación de apagado. No se aceptan más trabajos.":"La generación no terminó. Revisa el estado de la GPU."}</p>}</article>)}</div>}
 </section></main>
}
