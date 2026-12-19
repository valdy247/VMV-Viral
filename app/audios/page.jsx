"use client";
import {useEffect,useState,useCallback} from "react";
import styles from "./audios.module.css";

export default function AudioLibrary(){
 const [token,setToken]=useState(""),[draftToken,setDraftToken]=useState(""),[audios,setAudios]=useState([]),[error,setError]=useState(""),[busy,setBusy]=useState(false),[selected,setSelected]=useState(null);
 const call=useCallback(async(name,args={},auth=token)=>{
  const r=await fetch("/api/dialogue-library",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+auth},body:JSON.stringify({name,arguments:args}),cache:"no-store"});
  const data=await r.json();if(!r.ok||data.error)throw Error(data.error||"No se pudo conectar.");return data;
 },[token]);
 useEffect(()=>{try{const saved=sessionStorage.getItem("vmvAudioToken");if(saved)setToken(saved);}catch{}},[]);
 const refresh=useCallback(async()=>{if(!token)return;try{const r=await call("vmv_list_audios",{limit:30});setAudios(r.audios);setError("");}catch(e){setError(e.message);}},[call,token]);
 useEffect(()=>{if(!token)return;refresh();const timer=setInterval(refresh,5000);return()=>clearInterval(timer);},[token,refresh]);
 async function login(e){e.preventDefault();setBusy(true);setError("");try{const r=await call("vmv_list_audios",{limit:30},draftToken);sessionStorage.setItem("vmvAudioToken",draftToken);setToken(draftToken);setDraftToken("");setAudios(r.audios);}catch(e){setError(e.message);}finally{setBusy(false);}}
 function logout(){sessionStorage.removeItem("vmvAudioToken");setToken("");setAudios([]);setSelected(null);setError("");}
 async function download(id){setBusy(true);try{const r=await call("vmv_get_audio",{id});if(r.state!=="ready"||!r.audioUrl)throw Error("El MP3 aún no está listo.");setSelected(r);const a=document.createElement("a");a.href=r.audioUrl;a.target="_blank";a.rel="noopener noreferrer";a.click();}catch(e){setError(e.message);}finally{setBusy(false);}}
 return <main className={styles.shell}>
  <header className={styles.header}><a href="/" className={styles.brand}>VMV <span>VIRAL</span></a><a className={styles.back} href="/">Volver a VMV</a></header>
  <section className={styles.wrap}><div className={styles.hero}><div><div className={styles.kicker}>ELEVENLABS MULTIVOICE</div><h1>Biblioteca de audios</h1><p>Descarga tus diálogos de Leo, Luna y otros personajes en MP3.</p></div>{token&&<button onClick={logout} className={styles.secondary}>Cerrar sesión</button>}</div>
  {!token?<form className={styles.login} onSubmit={login}><h2>Acceso privado</h2><label htmlFor="owner-token">Token de VMV Viral</label><input id="owner-token" type="password" value={draftToken} onChange={e=>setDraftToken(e.target.value)} required autoComplete="current-password" placeholder="Introduce tu token"/><button disabled={busy}>{busy?"Conectando…":"Abrir biblioteca"}</button>{error&&<p role="alert" className={styles.error}>{error}</p>}</form>:<>
  <div className={styles.listHeader}><h2>Mis audios <span>{audios.length}</span></h2><button className={styles.secondary} onClick={refresh}>Actualizar</button></div>
  {error&&<p role="alert" className={styles.error}>{error}</p>}
  {selected&&<section className={styles.downloadNotice}><b>{selected.title}</b><span>Tu enlace privado de descarga es válido por una hora.</span><a href={selected.audioUrl} target="_blank" rel="noreferrer">Volver a descargar</a></section>}
  {!audios.length?<section className={styles.empty}><h3>Todavía no hay audios</h3><p>Cuando solicites un diálogo a ChatGPT mediante VMV Audio, aparecerá aquí.</p></section>:<div className={styles.grid}>{audios.map(a=><article className={styles.card} key={a.id}><div className={styles.icon} aria-hidden="true">♫</div><div className={styles.cardText}><h3>{a.title}</h3><p>{a.createdAt?new Date(a.createdAt).toLocaleString("es"):""}{a.durationSeconds?(" · "+a.durationSeconds.toFixed(1)+" s"):""}</p><span className={styles[a.state]||styles.state}>{a.state==="ready"?"Listo":a.state==="working"?"Generando…":a.state==="failed"?"No completado":a.state}</span>{a.state!=="ready"&&a.step&&<p>{a.step}</p>}</div>{a.state==="ready"&&<button disabled={busy} onClick={()=>download(a.id)}>Descargar MP3</button>}</article>)}</div>}
  </>}
  </section>
 </main>;
}
