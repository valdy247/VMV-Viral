"use client";
import {useEffect,useState,useRef} from "react";
const format=t=>new Intl.DateTimeFormat("es-US",{timeZone:"America/New_York",dateStyle:"medium",timeStyle:"short"}).format(new Date(t*1000))+" ET";
const names={queued:"En cola",sending:"Enviando",accepted:"Aceptado por Facebook",failed:"Falló",unknown:"Requiere verificar en Facebook",blocked:"Detenido"};
export default function GPTPlan({token}){
 const [view,View]=useState("queue"),[info,Info]=useState(null),[selected,Selected]=useState([]),[busy,Busy]=useState(false),[error,ErrorText]=useState(""),[notice,Notice]=useState("");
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
 const now=Date.now()/1000;
 const upcoming=history.filter(v=>v.state==="accepted"&&Number(v.scheduledAt)>now).sort((a,b)=>a.scheduledAt-b.scheduledAt);
 const attention=history.filter(v=>["failed","unknown","blocked"].includes(v.state));
 const ordered=[...history].sort((a,b)=>Number(b.scheduledAt)-Number(a.scheduledAt));
 const shown=view==="upcoming"?upcoming:view==="attention"?attention:ordered;
 const allSelected=items.length>0&&selected.length===items.length;
 const state=info?.stop?"Parada de emergencia":info?.interrupted?"Revisión requerida":info?.active?"Plan activo":info?"Listo para revisión":"Sin consultar";
 return <section className="ap-center">
 <style>{`
 .ap-center{margin-top:24px;color:#242236;display:grid;gap:18px;min-width:0}
 .ap-center *{box-sizing:border-box}
 .ap-head{display:flex;justify-content:space-between;gap:16px;align-items:flex-start;flex-wrap:wrap}
 .ap-head h3{font-size:clamp(24px,4vw,34px);letter-spacing:-.055em;margin:5px 0 7px}
 .ap-head p,.ap-center .ap-sub{color:#646174;font-size:14px;margin:0;line-height:1.55}
 .ap-tag{font-size:11px;letter-spacing:.12em;font-weight:800;color:#7166ac;text-transform:uppercase}
 .ap-status{display:inline-flex;align-items:center;gap:7px;border-radius:100px;padding:8px 12px;background:#f1eefb;font-size:12px;font-weight:700;color:#514391}
 .ap-status:before{content:'';width:7px;height:7px;border-radius:50%;background:currentColor}
 .ap-status.warn{background:#fff2e3;color:#8a4e13}.ap-status.good{background:#e7f6ec;color:#216e45}
 .ap-center button{cursor:pointer;font:inherit}.ap-center button:disabled{cursor:not-allowed;opacity:.5}
 .ap-box{background:#fff;border:1px solid #e9e6f0;border-radius:17px;padding:18px;min-width:0}
 .ap-metrics{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
 .ap-metric{background:#f8f7fc;border:1px solid #efedf5;padding:16px;border-radius:15px;min-width:0}
 .ap-metric span{display:block;font-size:12px;color:#656174;font-weight:600;line-height:1.4}.ap-metric strong{font-size:30px;letter-spacing:-.05em;display:block;margin:4px 0}
 .ap-network{display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin-top:12px}
 .ap-platform{display:flex;align-items:center;gap:9px;font-size:13px;font-weight:700}.ap-platform i{font-style:normal;display:grid;place-items:center;width:32px;height:32px;border-radius:9px;background:#1877f2;color:white;font-size:22px}
 .ap-times{display:flex;gap:7px;flex-wrap:wrap;margin-top:12px}.ap-time{font-size:12px;background:#f3f1f9;padding:7px 10px;border-radius:8px;font-weight:600}
 .ap-sectionhead{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:14px}.ap-sectionhead h4{font-size:17px;margin:0;letter-spacing:-.02em}
 .ap-lightbtn{border:1px solid #e3dfee;background:#fff;border-radius:10px;padding:9px 12px;color:#454058;font-size:13px!important;font-weight:700!important}
 .ap-tabs{display:flex;flex-wrap:wrap;gap:6px;padding:5px;background:#f4f2f8;border-radius:13px;margin-bottom:14px}
 .ap-tab{flex:1;min-width:100px;border:0;background:transparent;color:#625e72;padding:9px 7px;border-radius:9px;font-size:13px!important;font-weight:700!important}.ap-tab.on{background:white;box-shadow:0 1px 4px #211d3215;color:#372c70}
 .ap-item{display:flex;gap:12px;align-items:flex-start;padding:15px 0;border-bottom:1px solid #eeecf3;min-width:0}.ap-item:last-child{border-bottom:0}
 .ap-item input{margin-top:3px;accent-color:#6d43ed;width:19px;height:19px;flex-shrink:0}
 .ap-item-main{flex:1;min-width:0;overflow-wrap:anywhere}.ap-item-main b{font-size:14px;line-height:1.4;display:block}.ap-item-main small{display:block;font-size:12px;color:#6c697a;margin-top:5px}
 .ap-state{font-size:11px;font-weight:700;background:#f0eef6;color:#5a5273;border-radius:7px;padding:5px 8px;display:inline-block;margin-top:7px}
 .ap-state.accepted{background:#e7f6ec;color:#216e45}.ap-state.failed,.ap-state.unknown,.ap-state.blocked{background:#fff0e6;color:#8a431b}
 .ap-alert{padding:13px 15px;background:#fff2e5;color:#813e15;border-radius:12px;font-size:13px;line-height:1.55;margin:0}
 .ap-action{border-top:1px solid #eeecf3;padding-top:16px;margin-top:10px;display:grid;gap:12px}
 .ap-start{width:100%;border:0;background:#27203f;color:#fff;padding:15px;border-radius:12px;font-weight:750!important;font-size:14px!important}
 .ap-empty{padding:26px 12px;text-align:center;color:#6b677c;font-size:14px}
 .ap-footer{font-size:12px;line-height:1.6;color:#696578;margin:0}
 .ap-center details summary{cursor:pointer;font-weight:650;font-size:13px}
 @media(max-width:520px){.ap-metric{padding:11px}.ap-metric strong{font-size:25px}.ap-metric span{font-size:11px}.ap-box{padding:14px}.ap-tab{min-width:80px}.ap-head h3{font-size:28px}}
 `}</style>
 <div className="ap-head"><div><div className="ap-tag">CENTRO DE PUBLICACIONES</div><h3>GPT Plan</h3><p>Programa tus videos revisados, sin volver a generarlos.</p></div><span className={"ap-status "+(info?.stop||info?.interrupted||error?"warn":info?"good":"")}>{error?"Error de consulta":state}</span></div>
 {!token?<div className="ap-box"><p className="ap-sub">Introduce tu token privado de VMV Viral para consultar el plan.</p></div>:<button type="button" className="ap-lightbtn" disabled={busy} onClick={()=>refresh(true)}>Actualizar estado del plan</button>}
 {error&&<p role="alert" className="ap-alert">{error}</p>}
 {info&&<div className="ap-metrics"><div className="ap-metric"><span>Por programar</span><strong>{items.length}</strong></div><div className="ap-metric"><span>Próximos aceptados</span><strong>{upcoming.length}</strong></div><div className="ap-metric"><span>Requieren atención</span><strong>{attention.length}</strong></div></div>}
 <div className="ap-box"><div className="ap-sectionhead"><h4>Destino y horarios</h4></div><div className="ap-network"><div className="ap-platform"><i aria-hidden="true">f</i><div>Facebook<div className="ap-sub">{info?.profile?.name||"Destino del plan"}</div></div></div></div><div className="ap-times">{["9:00 AM","12:00 PM","8:00 PM"].map(h=><span key={h} className="ap-time">{h}</span>)}<span className="ap-time">Hora del Este</span></div><p className="ap-footer" style={{marginTop:12}}>Los horarios concretos se calculan con la disponibilidad del plan. <a href="https://business.facebook.com/latest/planner" target="_blank" rel="noreferrer">Ver calendario de Meta</a>.</p></div>
 {info?.stop&&<p role="alert" className="ap-alert">Parada de emergencia activa. No se puede iniciar un plan.</p>}
 {info?.interrupted&&<p role="alert" className="ap-alert">Hay un lote interrumpido. Comprueba los IDs y el planificador de Facebook antes de volver a enviar. No se reintenta automáticamente.</p>}
 {info?.active&&<p role="status" className="ap-alert">Plan en ejecución o pendiente de revisión. Los resultados se guardan en la base de datos.</p>}
 {info&&<div className="ap-box"><div className="ap-sectionhead"><h4>Videos pendientes</h4>{!!items.length&&<button className="ap-lightbtn" type="button" disabled={busy||info.active||info.stop} onClick={()=>Selected(allSelected?[]:items.map(v=>v.videoId))}>{allSelected?"Deseleccionar todos":"Seleccionar todos"}</button>}</div>
 {!!items.length?<><p className="ap-sub">{selected.length} de {items.length} seleccionados para programar</p>
 {items.map(v=><label key={v.videoId} className="ap-item"><input type="checkbox" disabled={busy||info.active||info.stop} checked={selected.includes(v.videoId)} onChange={e=>Selected(old=>e.target.checked?[...old,v.videoId]:old.filter(id=>id!==v.videoId))}/><span className="ap-item-main"><b>{v.title}</b><small>{v.category||"ChatGPT"} · {format(v.scheduledAt)}</small></span></label>)}
 <div className="ap-action"><p className="ap-footer">{info.notice} Al pulsar Iniciar GPT Plan autorizas la programación de los videos seleccionados en la página y fechas indicadas.</p><button className="ap-start" type="button" disabled={busy||!selected.length||info.stop||info.active||!info.previewToken} onClick={start}>{busy?"Autorizando…":"Iniciar GPT Plan ("+selected.length+")"}</button></div></>:<div className="ap-empty">{info.active?"El plan está procesando un lote.":"No hay videos de ChatGPT pendientes de programar."}</div>}
 {info.more&&<p className="ap-footer">Se muestran hasta 30 videos por lote. Los demás seguirán pendientes.</p>}
 {!!info.excluded?.length&&<details><summary>Excluidos por posible duplicado ({info.excluded.length})</summary>{info.excluded.map(v=><p key={v.videoId} className="ap-footer">{v.title} — {v.reason}</p>)}</details>}
 </div>}
 {notice&&<p role="status" className="ap-alert">{notice}</p>}
 {info&&<div className="ap-box"><div className="ap-sectionhead"><h4>Actividad del plan</h4></div><div className="ap-tabs" role="group" aria-label="Filtrar actividad">{[["queue","Historial"],["upcoming","Próximos"],["attention","Alertas"]].map(([key,label])=><button key={key} type="button" aria-pressed={view===key} className={"ap-tab "+(view===key?"on":"")} onClick={()=>View(key)}>{label}</button>)}</div>
 {shown.length?shown.map(v=><article key={v.id} className="ap-item"><div className="ap-item-main"><b>{v.title}</b><small>{format(v.scheduledAt)}</small><span className={"ap-state "+v.state}>{names[v.state]||v.state}</span>{v.facebookId&&<small>ID Facebook: {v.facebookId}</small>}{v.error&&<p role="alert" className="ap-alert" style={{marginTop:9}}>{v.error}</p>}</div></article>):<div className="ap-empty">{view==="upcoming"?"No hay próximas publicaciones aceptadas en el historial disponible.":view==="attention"?"No hay alertas en el historial disponible.":"Todavía no hay historial de programación."}</div>}
 <p className="ap-footer">Aceptado por Facebook no equivale a publicado. La publicación efectiva se verifica en Meta.</p></div>}
 <p className="ap-footer">GPT Plan es una autorización puntual, independiente del modo autónomo pausado.</p>
 </section>;
}
