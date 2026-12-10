"use client";
import {useEffect,useRef,useState} from "react";
const ZONE="America/New_York", CHUNK=2*1024*1024, LIMIT=100*1024*1024;
const formatDate=t=>Number.isFinite(Number(t))&&Number(t)>0?new Intl.DateTimeFormat("es-US",{timeZone:ZONE,dateStyle:"medium",timeStyle:"short"}).format(new Date(Number(t)*1000)):"Fecha no disponible";
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const states={receiving:"Recibiendo archivo",sending:"Enviando a Facebook",accepted:"Solicitud aceptada por Facebook",failed:"No se completó",unknown:"Estado no confirmado"};
function localValue(date){return new Date(date.getTime()-date.getTimezoneOffset()*60000).toISOString().slice(0,16);}
export default function FacebookStudio({token,refreshSignal}){
 const [view,View]=useState("schedule"),[info,Info]=useState(null),[loading,Loading]=useState(false),[error,ErrorText]=useState(""),[file,File]=useState(null),[preview,Preview]=useState(""),[title,Title]=useState(""),[description,Description]=useState(""),[mode,Mode]=useState("schedule"),[when,When]=useState(""),[ai,AI]=useState(true),[busy,Busy]=useState(false),[receipt,Receipt]=useState(null),[notice,Notice]=useState("");
 const pending=useRef(false),seq=useRef(0),input=useRef(null);
 async function request(action,params={},body,method="GET"){
  const p=new URLSearchParams({action,...params});
  const headers={authorization:"Bearer "+token};if(body!==undefined)headers["Content-Type"]=action==="chunk"?"application/octet-stream":"application/json";
  const r=await fetch("/api/facebook-studio?"+p.toString(),{method,headers,body:body===undefined?undefined:action==="chunk"?body:JSON.stringify(body),cache:"no-store"});
  const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||"No se pudo consultar Facebook");return d;
 }
 async function refresh(){if(!token)return;const n=++seq.current;Loading(true);ErrorText("");try{const d=await request("schedule");if(n===seq.current){Info(d);if(d.error)ErrorText(d.error);}}catch(e){if(n===seq.current){Info(null);ErrorText(e.message);}}finally{if(n===seq.current)Loading(false);}}
 useEffect(()=>{Info(null);ErrorText("");seq.current++;Loading(false);},[token]);
 useEffect(()=>{if(token&&refreshSignal)refresh();},[refreshSignal]);
 useEffect(()=>{if(!file){Preview("");return;}const url=URL.createObjectURL(file);Preview(url);return()=>URL.revokeObjectURL(url);},[file]);
 useEffect(()=>{if(!when)When(localValue(new Date(Date.now()+60*60000)));},[]);
 const scheduledAt=when?Math.floor(new Date(when).getTime()/1000):0;
 function setHour(hour){const date=when?new Date(when):new Date();date.setHours(hour,0,0,0);if(date.getTime()<Date.now()+10*60000)date.setDate(date.getDate()+1);When(localValue(date));}
 function choose(f){Notice("");Receipt(null);if(!f){File(null);return;}if(!/\.mp4$/i.test(f.name)||f.size<1024||f.size>LIMIT){File(null);Notice("Selecciona un MP4 de hasta 100 MB.");return;}File(f);}
 async function poll(id){let misses=0;for(let i=0;i<160;i++){try{const s=await request("status",{id});Receipt(s);misses=0;if(!["receiving","sending"].includes(s.state))return s;}catch(e){misses++;if(misses>=5)throw new Error("No se pudo confirmar el estado. Revisa el planificador de Facebook antes de volver a subir.");}await sleep(2000);}throw new Error("Facebook aún no confirmó el estado. Comprueba el ID del video antes de repetir.");}
 async function upload(e){e.preventDefault();if(pending.current||!token||!file||!info?.profile)return;
  if(mode==="schedule"&&(!Number.isFinite(scheduledAt)||scheduledAt<Date.now()/1000+600||scheduledAt>Date.now()/1000+180*86400)){Notice("Elige una fecha entre 10 minutos y 180 días en el futuro.");return;}
  const destination=info.profile.name, action=mode==="schedule"?"Programar para "+formatDate(scheduledAt)+" (hora del Este)":mode==="draft"?"Guardar como borrador":"Publicar ahora";
  if(!window.confirm(action+" en "+destination+"?"))return;
  pending.current=true;Busy(true);Notice("");Receipt(null);let id=null,submitted=false;
  try{
   const start=await request("start",{},{name:file.name,size:file.size,title,description,mode,scheduledAt,ai},"POST");id=start.id;Receipt(start);
   for(let offset=0;offset<file.size;){const part=file.slice(offset,offset+CHUNK);const next=await request("chunk",{id,offset:String(offset)},part,"POST");if(next.received!==offset+part.size)throw new Error("La carga no coincide con el tamaño esperado.");offset=next.received;Receipt(next);}
   submitted=true;
   try{const final=await request("finish",{id},undefined,"POST");Receipt(final);}catch{Notice("Comprobando si Facebook recibió la solicitud…");}
   const final=await poll(id);
   if(final.state==="accepted"){Notice(mode==="schedule"?"Facebook aceptó la solicitud de programación. Confirma su aparición en el planificador.":mode==="draft"?"Facebook aceptó el borrador.":"Facebook aceptó la solicitud de publicación. Puede seguir procesando el video.");File(null);if(input.current)input.current.value="";Title("");Description("");await refresh();}
   else Notice(final.error||"No se pudo confirmar la publicación. Revisa Facebook antes de repetir.");
  }catch(err){Notice(submitted?"Estado por confirmar: "+err.message:err.message);}
  finally{pending.current=false;Busy(false);}
 }
 const items=info?.items;
 return <div className="fb-studio" style={{marginTop:22,border:"2px solid #211d32",borderRadius:20,padding:18,background:"#fff"}}>
 <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:12,flexWrap:"wrap"}}><div><div className="tag">FACEBOOK / CONTENIDO</div><h3 style={{margin:"6px 0"}}>Planificador de Reels</h3><p className="muted" style={{margin:0}}>{info?.profile?.name||"Conecta con tu página"} · Hora del Este (Nueva York)</p></div><button type="button" className="languagechip" disabled={!token||loading||busy} onClick={refresh}>{loading?"Consultando…":"Actualizar planificador"}</button></div>
 <div className="languagechips"><button type="button" className={"languagechip "+(view==="schedule"?"chosen":"")} onClick={()=>View("schedule")}>Programados {Array.isArray(items)?"("+items.length+(info.hasMore?"+":"")+")":""}</button><button type="button" className={"languagechip "+(view==="upload"?"chosen":"")} onClick={()=>View("upload")}>+ Subir Reel</button></div>
 {!token&&<p className="muted">Introduce el token privado de VMV Viral arriba para consultar la página.</p>}
 {error&&<p role="alert" style={{color:"#a12f29"}}>{error}</p>}
 {view==="schedule"?<div style={{marginTop:20}}>
 {Array.isArray(items)?items.length?items.map(p=><article key={p.id} style={{display:"flex",gap:14,padding:"13px 0",borderBottom:"1px solid #e8e4ef",alignItems:"center"}}>{p.thumbnail&&/^https:\/\//.test(p.thumbnail)&&<img alt="" src={p.thumbnail} loading="lazy" style={{width:76,height:94,objectFit:"cover",borderRadius:9,flexShrink:0}}/>}<div style={{minWidth:0,overflowWrap:"anywhere"}}><div className="tag">{formatDate(p.scheduledAt)} ET</div><p style={{margin:"7px 0",whiteSpace:"pre-wrap"}}>{p.message||"Publicación sin descripción"}</p><small className="muted">{p.mediaType||"Contenido programado"} · ID {p.id}</small>{p.permalink&&/^https:\/\//.test(p.permalink)&&<div><a href={p.permalink} target="_blank" rel="noreferrer">Abrir en Facebook</a></div>}</div></article>):<p>No se encontraron publicaciones programadas en la consulta de Meta.</p>:<p className="muted">{loading?"Cargando publicaciones reales…":"Actualiza el planificador para consultar tus publicaciones programadas."}</p>}
 {info?.hasMore&&<p className="muted">Se muestran las primeras 100 publicaciones devueltas por Meta.</p>}
 <p className="note">{info?.notice||"La API puede no mostrar todos los Reels programados. Comprueba también el planificador original."} <a href="https://business.facebook.com/latest/planner" target="_blank" rel="noreferrer">Abrir Meta Business Suite</a></p></div>:
 <form onSubmit={upload} style={{display:"grid",gap:12,marginTop:20}}>
 {!info?.profile&&<p className="note">Actualiza el planificador primero para confirmar a qué página se enviará el Reel.</p>}
 <label><b>Archivo de video MP4</b><input ref={input} className="field" type="file" accept="video/mp4,.mp4" disabled={busy} onChange={e=>choose(e.target.files?.[0])}/></label>
 {file&&<small className="muted">{file.name} · {(file.size/1024/1024).toFixed(1)} MB</small>}
 {preview&&<video src={preview} controls playsInline preload="metadata" style={{maxWidth:"100%",width:220,maxHeight:370,borderRadius:12,background:"#181525"}}/>}
 <label><b>Título (opcional)</b><input className="field" value={title} maxLength={255} disabled={busy} onChange={e=>Title(e.target.value)} placeholder="Título del Reel"/></label>
 <label><b>Descripción y hashtags</b><textarea className="field" rows={5} value={description} maxLength={5000} disabled={busy} onChange={e=>Description(e.target.value)} placeholder="Escribe o pega la descripción…"/></label>
 <label><b>Publicación</b><select className="field" value={mode} disabled={busy} onChange={e=>Mode(e.target.value)}><option value="schedule">Programar</option><option value="publish">Publicar ahora</option><option value="draft">Guardar como borrador</option></select></label>
 {mode==="schedule"&&<div><label><b>Fecha y hora local del dispositivo</b><input className="field" type="datetime-local" value={when} disabled={busy} required onChange={e=>When(e.target.value)}/></label><div className="languagechips">{[9,12,20].map(h=><button type="button" key={h} className="languagechip" disabled={busy} onClick={()=>setHour(h)}>{h===9?"9:00 AM":h===12?"12:00 PM":"8:00 PM"}</button>)}</div><p className="muted">Facebook: {formatDate(scheduledAt)} ET. Los atajos usan la hora local del dispositivo.</p></div>}
 <label style={{display:"flex",gap:8,alignItems:"center"}}><input type="checkbox" checked={ai} disabled={busy} onChange={e=>AI(e.target.checked)}/> Video creado con IA</label>
 <button className="primary" disabled={busy||!token||!file||!info?.profile} type="submit">{busy?"Procesando…":mode==="schedule"?"Programar Reel":mode==="draft"?"Guardar borrador":"Publicar Reel ahora"}</button></form>}
 {receipt&&<div style={{padding:13,marginTop:16,background:"#f4efff",borderRadius:12}} role="status"><b>{states[receipt.state]||receipt.state}</b>{receipt.state==="receiving"&&<><progress style={{display:"block",width:"100%",marginTop:8}} value={receipt.received||0} max={receipt.size||1}/><small>{Math.round((receipt.received||0)/(receipt.size||1)*100)}% del archivo</small></>}{receipt.videoId&&<p className="muted">ID de video: {receipt.videoId}</p>}{receipt.mode==="schedule"&&<small>{formatDate(receipt.scheduledAt)} ET</small>}</div>}
 {notice&&<p role="status" style={{overflowWrap:"anywhere",lineHeight:1.5}}>{notice}</p>}
 </div>;
}
