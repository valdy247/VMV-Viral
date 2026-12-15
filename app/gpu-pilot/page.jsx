"use client";
import {useEffect,useRef,useState} from "react";
const API="/api/videos/gpu-pilot",KEY="vmv-gpu-pilot-job";
const terminal=s=>["COMPLETED","FAILED","CANCELLED","TIMED_OUT"].includes(s);
export default function GpuPilot(){
 const [access,Access]=useState("checking"),[token,Token]=useState(""),[job,Job]=useState(null),[busy,Busy]=useState(false),[error,ErrorText]=useState(""),[video,Video]=useState(""),[elapsed,Elapsed]=useState(null);
 const guard=useRef(false),blob=useRef(""),started=useRef(0);
 async function check(){
  try{const r=await fetch(API,{cache:"no-store"});if(r.status===401){Access("login");return}const d=await r.json();if(!r.ok)throw Error(d.error);Access(d.configured?"ready":"unconfigured");
   if(d.configured){try{const saved=JSON.parse(sessionStorage.getItem(KEY)||"null");if(saved?.id&&Date.now()-saved.started<600000){started.current=saved.started;Job({id:saved.id,status:"IN_QUEUE"})}}catch{}}
  }catch(e){ErrorText(e.message);Access("error")}
 }
 useEffect(()=>{void check();return()=>{if(blob.current)URL.revokeObjectURL(blob.current)}},[]);
 async function login(e){e.preventDefault();Busy(true);ErrorText("");try{const r=await fetch("/api/videos/session",{method:"POST",headers:{authorization:"Bearer "+token},cache:"no-store"});if(!r.ok)throw Error("Token privado incorrecto.");Token("");await check()}catch(e){ErrorText(e.message)}finally{Busy(false)}}
 async function submit(){
  if(guard.current||busy||(job&&!terminal(job.status)))return;
  if(!window.confirm("Ejecutar una sola prueba de GPU en RunPod. Puede consumir saldo. No se publicará nada."))return;
  guard.current=true;Busy(true);ErrorText("");Elapsed(null);
  try{if(blob.current){URL.revokeObjectURL(blob.current);blob.current="";Video("")}started.current=Date.now();
   const r=await fetch(API,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({confirm:true,preset:"toilet"}),cache:"no-store"});const d=await r.json();if(!r.ok)throw Error(d.error);Job(d);try{sessionStorage.setItem(KEY,JSON.stringify({id:d.id,started:started.current}))}catch{}
  }catch(e){ErrorText(e.message+" No vuelvas a enviar sin comprobar Jobs en RunPod.");Access("check")}
  finally{guard.current=false;Busy(false)}
 }
 useEffect(()=>{if(!job?.id||terminal(job.status)||access!=="ready")return;let canceled=false,timer;const controller=new AbortController();
  async function poll(){try{const r=await fetch(API+"?id="+encodeURIComponent(job.id),{cache:"no-store",signal:controller.signal});const d=await r.json();if(!r.ok)throw Error(d.error);if(canceled)return;Job(d);ErrorText("");if(terminal(d.status)){Elapsed((Date.now()-started.current)/1000);return}}catch(e){if(!canceled)ErrorText(e.message)}if(!canceled)timer=setTimeout(poll,1600)}
  void poll();return()=>{canceled=true;controller.abort();clearTimeout(timer)}
 },[job?.id,job?.status,access]);
 async function loadVideo(){if(busy||!job?.videoReady)return;Busy(true);ErrorText("");try{const r=await fetch(API+"?id="+encodeURIComponent(job.id)+"&download=1",{cache:"no-store"});if(!r.ok)throw Error("No se pudo recuperar el MP4.");if(blob.current)URL.revokeObjectURL(blob.current);blob.current=URL.createObjectURL(await r.blob());Video(blob.current)}catch(e){ErrorText(e.message)}finally{Busy(false)}}
 const m=job?.metrics;
 return <main style={{maxWidth:760,margin:"auto",padding:"32px 18px",fontFamily:"system-ui,sans-serif",color:"#211b32"}}>
 <style>{".gpu-box{padding:20px;background:white;border:1px solid #e8e2f0;border-radius:20px}.gpu-btn{border:0;border-radius:12px;padding:13px 18px;background:#6d43ed;color:white;font:inherit;font-weight:700;cursor:pointer}.gpu-btn:disabled{opacity:.5;cursor:not-allowed}.gpu-field{box-sizing:border-box;width:100%;padding:13px;border-radius:10px;border:1px solid #d6cfe1;font:inherit;margin:10px 0}.gpu-metrics{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px;margin:18px 0}.gpu-stat{background:#f6f2fc;padding:12px;border-radius:12px}.gpu-stat strong{display:block;font-size:21px}.gpu-stat small{color:#62586d}.gpu-note{color:#6d6379;line-height:1.5;font-size:14px}"}</style>
 <a href="/?library=1" style={{color:"#6d43ed"}}>← Biblioteca</a>
 <p style={{fontSize:12,fontWeight:800,letterSpacing:2,color:"#6d43ed",marginTop:30}}>VMV / LABORATORIO GPU</p>
 <h1 style={{fontSize:32,letterSpacing:-1,margin:"8px 0"}}>Ciencia en 3D</h1>
 <p className="gpu-note">Prueba privada · Inodoro, corte de tubería y cámara interior. 15 s · 720 × 1280 · 24 fps.</p>
 <section className="gpu-box">
 {access==="checking"&&<p role="status">Comprobando conexión…</p>}
 {access==="login"&&<form onSubmit={login}><label htmlFor="gpu-token">Token privado de VMV</label><input id="gpu-token" className="gpu-field" type="password" autoComplete="current-password" value={token} onChange={e=>Token(e.target.value)}/><button className="gpu-btn" disabled={busy||!token}>Entrar</button></form>}
 {access==="unconfigured"&&<><h2>GPU pendiente de conexión</h2><p>El piloto necesita un endpoint RunPod Serverless y sus credenciales privadas configuradas en Vercel.</p></>}
 {access==="check"&&<><h2>Envío no confirmado</h2><p>Comprueba el estado del trabajo en RunPod antes de repetirlo. No se hará otro envío automáticamente.</p></>}
 {access==="ready"&&<><button type="button" className="gpu-btn" onClick={submit} disabled={busy||Boolean(job&&!terminal(job.status))}>{busy?"Procesando…":job&&!terminal(job.status)?"Prueba en curso":"Generar prueba 3D"}</button><p className="gpu-note">Solo un envío por pulsación. Objetivo: menos de 30 segundos de ejecución, todavía por verificar. La cola y el arranque se miden aparte.</p></>}
 {job&&<div aria-live="polite"><h3>{job.status==="IN_QUEUE"?"En cola":job.status==="IN_PROGRESS"?"Renderizando":job.status==="COMPLETED"?(job.videoReady?"Video listo":"Prueba terminada"):"Estado: "+job.status}</h3><small style={{overflowWrap:"anywhere"}}>Job {job.id}</small>{job.error&&<p role="alert">{job.error}</p>}
 {m&&<><div className="gpu-metrics">{[["Render",m.renderSeconds+" s"],["Trabajo completo",m.workerSeconds+" s"],["Espera",job.delayTime==null?"—":(job.delayTime/1000).toFixed(1)+" s"],["Desde la solicitud",elapsed==null?"—":elapsed.toFixed(1)+" s"]].map(([k,v])=><div className="gpu-stat" key={k}><small>{k}</small><strong>{v}</strong></div>)}</div><p className="gpu-note">{m.renderer} · {m.encoder} · {m.frames} fotogramas<br/>{m.targetUnder30Seconds?"Objetivo de ejecución cumplido":"Objetivo de ejecución no cumplido"}</p></>}
 {job.videoReady&&!video&&<button className="gpu-btn" disabled={busy} onClick={loadVideo}>Ver video</button>}
 {video&&<><video controls playsInline src={video} style={{display:"block",maxWidth:320,width:"100%",margin:"18px auto",borderRadius:14}}/><a href={video} download="VMV-3D-GPU-Inodoro.mp4">Descargar MP4</a></>}
 </div>}
 {error&&<p role="alert" style={{color:"#a42b24"}}>{error}</p>}
 </section>
 <p className="gpu-note">Piloto aislado. Sin publicación ni cambios en los procesos de producción actuales.</p></main>
}
