"use client";
import {useEffect,useState,useRef} from "react";
const format=t=>new Intl.DateTimeFormat("es-US",{timeZone:"America/New_York",dateStyle:"medium",timeStyle:"short"}).format(new Date(t*1000))+" ET";
const names={queued:"En cola",sending:"Enviando",accepted:"Aceptado por Facebook",failed:"Falló",unknown:"Requiere verificar en Facebook",blocked:"Detenido"};
export default function GPTPlan({token}){
 const [info,Info]=useState(null),[selected,Selected]=useState([]),[busy,Busy]=useState(false),[error,ErrorText]=useState(""),[notice,Notice]=useState("");
 const requestId=useRef(0),locked=useRef(false);
 async function request(method="GET",body){const r=await fetch("/api/gpt-plan",{method,headers:{authorization:"Bearer "+token,"content-type":"application/json"},body:body?JSON.stringify(body):undefined,cache:"no-store"});const d=await r.json();if(!r.ok)throw Error(d.error||"No se pudo consultar el plan");return d;}
 async function refresh(preserve=false){if(!token)return;const seq=++requestId.current;try{const d=await request();if(seq!==requestId.current)return;Info(d);ErrorText("");Selected(old=>preserve?old.filter(id=>d.items.some(x=>x.videoId===id)):d.items.map(x=>x.videoId));}catch(e){if(seq===requestId.current){ErrorText(e.message);Info(null);}}}
 useEffect(()=>{Info(null);Selected([]);ErrorText("");Notice("");if(token)refresh();return()=>{requestId.current++;};},[token]);
 useEffect(()=>{if(!info?.active||info?.interrupted)return;const id=setInterval(()=>refresh(true),6000);return()=>clearInterval(id);},[info?.active,info?.interrupted,token]);
 async function start(){if(locked.current||busy||!info?.previewToken||!selected.length||info.stop||info.active)return;
 const chosen=info.items.filter(v=>selected.includes(v.videoId));
 // The labeled button is the explicit authorization for the displayed batch.
 locked.current=true;Busy(true);ErrorText("");Notice("");
 try{const r=await request("POST",{previewToken:info.previewToken,videoIds:chosen.map(v=>v.videoId),confirm:true});Notice(r.message);await refresh();}
 catch(e){Notice(e.message+" Consulta el estado antes de reintentar.");await refresh(true);}
 finally{Busy(false);locked.current=false;}}
 const items=info?.items||[],history=info?.history||[];
 return <section style={{border:"2px solid #211d32",borderRadius:20,padding:18,background:"#fff",marginTop:20}}>
 <div className="tag">AUTOPILOT / CHATGPT</div><h3 style={{margin:"8px 0"}}>GPT Plan</h3>
 <p className="muted">Programa los MP4 terminados que llegan desde ChatGPT, sin generar otros videos.</p>
 <div className="languagechips">{["9:00 AM","12:00 PM","8:00 PM"].map(h=><span key={h} className="pill">{h}</span>)}</div>
 {!token?<p>Introduce tu token privado de VMV Viral.</p>:<button type="button" className="languagechip" disabled={busy} onClick={()=>refresh()}>Actualizar GPT Plan</button>}
 {error&&<p role="alert" style={{color:"#9d211b"}}>{error}</p>}
 {info?.profile&&<p><b>Página de destino:</b> {info.profile.name} · Hora del Este</p>}
 {info?.stop&&<p role="alert">Parada de emergencia activa. No se puede iniciar un plan.</p>}
 {info?.interrupted&&<p role="alert">Hay un lote interrumpido. Comprueba los IDs y el planificador de Facebook antes de volver a enviar. No se reintenta automáticamente.</p>}
 {info?.active&&<p role="status"><b>Plan en ejecución o pendiente de revisión.</b> Los resultados se guardan en la base de datos.</p>}
 {!!items.length&&<><h4>{selected.length} de {items.length} videos seleccionados</h4>
 {items.map(v=><label key={v.videoId} style={{display:"flex",gap:10,alignItems:"flex-start",padding:"12px 0",borderBottom:"1px solid #e8e4ef"}}><input type="checkbox" disabled={busy} checked={selected.includes(v.videoId)} onChange={e=>Selected(old=>e.target.checked?[...old,v.videoId]:old.filter(id=>id!==v.videoId))}/><span><b>{v.title}</b><br/><small>{v.category||"ChatGPT"} · {format(v.scheduledAt)}</small></span></label>)}
 <p className="note">{info.notice} Al pulsar Iniciar GPT Plan autorizas la programación de los videos seleccionados en la página y fechas indicadas.</p><button className="primary" type="button" disabled={busy||!selected.length||info.stop||info.active} onClick={start}>{busy?"Autorizando…":"Iniciar GPT Plan ("+selected.length+")"}</button></>}
 {info&&!items.length&&!info.active&&<p>No hay videos de ChatGPT pendientes de programar.</p>}
 {info?.more&&<p className="note">Se muestran hasta 30 videos por lote. Los demás seguirán pendientes.</p>}
 {!!info?.excluded?.length&&<details><summary>Excluidos por posible duplicado ({info.excluded.length})</summary>{info.excluded.map(v=><p key={v.videoId}>{v.title} — {v.reason}</p>)}</details>}
 {notice&&<p role="status">{notice}</p>}
 {!!history.length&&<><h4>Historial de programación</h4>{history.map(v=><article key={v.id} style={{padding:"12px 0",borderBottom:"1px solid #e8e4ef"}}><b>{v.title}</b><div className="muted">{format(v.scheduledAt)} · {names[v.state]||v.state}</div>{v.facebookId&&<small>ID Facebook: {v.facebookId}</small>}{v.error&&<p role="alert">{v.error}</p>}</article>)}</>}
 <p className="note">GPT Plan es una autorización puntual, independiente del modo autónomo pausado. <a href="https://business.facebook.com/latest/planner" target="_blank" rel="noreferrer">Ver calendario de Meta</a>.</p>
 </section>;
}
