"use client";
import {useEffect,useRef,useState} from "react";
import CinemaForm from "./CinemaForm.jsx";
const endpoint="/api/commercial-auth";
const linkStyle={background:"transparent",border:0,textDecoration:"underline",font:"inherit",color:"#211d32",cursor:"pointer",padding:0};
const secondary={...linkStyle,textDecoration:"none",border:"1px solid #d8d2df",borderRadius:14,padding:"12px 16px",fontWeight:700};
const draftEndpoint="/api/commercial-drafts";
const studioEndpoint="/api/commercial-studio";
const dollars=cents=>new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"}).format(cents/100);
const sections=[["home","Inicio","M3 11 12 3l9 8v10H3z M9 21v-7h6v7"],["videos","Mis videos","M3 5h18v14H3z M10 9l5 3-5 3z"],["create","Crear","M12 3v18 M3 12h18"],["account","Mi cuenta","M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M4 21v-2a8 8 0 0 1 16 0v2"]];
const boxStyle={border:"2px solid #211d32",borderRadius:18,padding:18,background:"#fffdf8"};
const tileStyle={...boxStyle,boxShadow:"3px 3px 0 #211d32"};
function Dashboard({user,verified,busy,onLogout}){
 const [tab,T]=useState("home"),[drafts,D]=useState(null),[title,Title]=useState(""),[idea,Idea]=useState(""),[working,W]=useState(false),[notice,N]=useState(""),[failed,F]=useState(false);
 const [studio,Studio]=useState(null),[studioError,StudioError]=useState(false);
 const cinemaRequest=useRef(null);
 const cinema=studio?.cinemaAvailable&&studio.catalog.find(style=>style.code==="cinema-dialogue"&&style.generation_enabled);
 const hasPendingVideo=studio?.jobs.some(job=>job.state==="reserved");
 async function readStudio(){StudioError(false);try{const r=await fetch(studioEndpoint,{cache:"no-store"});const d=await r.json();if(!r.ok||!d.wallet||!Array.isArray(d.catalog)||!Array.isArray(d.packages)||!Array.isArray(d.jobs))throw Error("studio_unavailable");Studio(d);}catch{Studio(null);StudioError(true);}}
 const [checkoutBusy,CheckoutBusy]=useState(false),[checkoutError,CheckoutError]=useState("");
 const [membership,Membership]=useState(null),[membershipError,MembershipError]=useState(false),[portalBusy,PortalBusy]=useState(false);
 async function readMembership(){MembershipError(false);try{const r=await fetch("/api/paddle/sandbox-membership",{cache:"no-store"});const d=await r.json();if(!r.ok||!d.membership)throw Error();Membership(d.membership);}catch{Membership(null);MembershipError(true);}}
 useEffect(()=>{if(tab==="account"&&studio?.sandboxEnabled)readMembership();},[tab,studio?.sandboxEnabled]);
 const [portalLink,PortalLink]=useState(null),[portalError,PortalError]=useState("");
 useEffect(()=>{if(!portalLink)return;const timeout=setTimeout(()=>PortalLink(null),60000);return()=>clearTimeout(timeout);},[portalLink]);
 async function openPortal(){
  PortalBusy(true);PortalError("");PortalLink(null);
  const controller=new AbortController();const timeout=setTimeout(()=>controller.abort(),40000);
  try{
   const r=await fetch("/api/paddle/sandbox-membership",{method:"POST",cache:"no-store",signal:controller.signal});
   const d=await r.json().catch(()=>null);
   if(!r.ok)throw Error(d?.error||"El servidor no pudo preparar el portal. Inténtalo nuevamente.");
   const url=new URL(d?.url);
   if(url.origin!=="https://sandbox-customer-portal.paddle.com"||url.username||url.password||!url.searchParams.get("token"))throw Error("Portal no válido.");
   PortalLink(url.href);
  }catch(e){PortalError(e.name==="AbortError"?"Paddle tardó demasiado en responder. Inténtalo nuevamente.":e.message||"Portal no disponible.");}
  finally{clearTimeout(timeout);PortalBusy(false);}
 }
 const memberLabels={none:"Sin membresía de prueba",pending:"Compra de membresía pendiente",active:"Membresía de prueba activa",trialing:"Membresía de prueba en período inicial",past_due:"Pago de membresía pendiente",paused:"Membresía de prueba pausada",canceled:"Membresía de prueba cancelada"};
 async function sandboxCheckout(sku){CheckoutBusy(true);CheckoutError("");try{const r=await fetch("/api/paddle/sandbox-checkout",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({sku}),cache:"no-store"});const d=await r.json();if(!r.ok)throw Error(d.error||"No se pudo abrir el pago de prueba.");const url=new URL(d.checkout);if(url.origin!==location.origin||url.pathname!=="/account/paddle-checkout")throw Error("Enlace de prueba inválido.");location.assign(url.href);}catch(e){CheckoutError(e.message);CheckoutBusy(false);}}
 async function readDrafts(){
  N("");F(false);
  try{const r=await fetch(draftEndpoint,{cache:"no-store"});const d=await r.json();if(!r.ok||!Array.isArray(d.drafts))throw Error(d.error||"No se pudo cargar la biblioteca.");D(d.drafts);return true;}
  catch(e){D(null);N(e.message);F(true);return false;}
 }
 useEffect(()=>{if(new URLSearchParams(window.location.search).get("tab")==="account")T("account");readDrafts();readStudio();},[]);
 useEffect(()=>{if(!hasPendingVideo)return;const timer=setInterval(readStudio,10000);return()=>clearInterval(timer);},[hasPendingVideo]);
 function navigate(t){T(t);N("");F(false);readStudio();if(t==="videos"||t==="home")readDrafts();}
 async function change(payload){
  W(true);N("");F(false);
  try{const r=await fetch(draftEndpoint,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload),cache:"no-store"});const d=await r.json();if(!r.ok)throw Error(d.error||"No se pudo guardar.");
   if(payload.action==="create"){Title("");Idea("");T("videos");}const loaded=await readDrafts();if(loaded)N(payload.action==="create"?"Borrador guardado en tu cuenta.":"Borrador eliminado.");else N("El cambio se guardó, pero no pudimos actualizar la biblioteca. Vuelve a intentarlo desde Mis videos.");
  }catch(e){N(e.message);F(true);}finally{W(false);}
 }
 return <div style={{minWidth:0}}>
 {verified&&<p role="status" style={{background:"#e9f8ed",color:"#1a5833",borderRadius:14,padding:14}}>Correo verificado correctamente.</p>}
 <nav aria-label="Panel de clientes" style={{display:"grid",gridTemplateColumns:"repeat(2,minmax(0,1fr))",gap:10,margin:"8px 0 28px"}}>{sections.map(([id,label,path])=><button key={id} type="button" aria-current={tab===id?"page":undefined} onClick={()=>navigate(id)} style={{...tileStyle,display:"flex",alignItems:"center",gap:8,justifyContent:"center",padding:"12px 6px",fontWeight:800,fontSize:"clamp(13px, 3.4vw, 16px)",color:"#211d32",background:tab===id?"#ffe082":"#fffdf8",cursor:"pointer"}}><svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={path}/></svg>{label}</button>)}</nav>
 {tab==="home"&&<>
 <div className="eyebrow">Tu estudio personal</div><h2 style={{margin:"12px 0"}}>¡Vamos a crear!</h2><p>Organiza tus ideas y prepara tu próximo video.</p>
 <div style={{display:"grid",gridTemplateColumns:"repeat(2,minmax(0,1fr))",gap:12,margin:"20px 0"}}>
 <div style={{...tileStyle,background:"#ffe082"}}><div style={{fontSize:14,fontWeight:800}}>Borradores</div><h2 style={{margin:"6px 0"}}>{drafts===null?"—":drafts.length}</h2><button type="button" style={linkStyle} onClick={()=>navigate("videos")}>Ver biblioteca</button></div>
 <div style={{...tileStyle,background:"#f0e9ff"}}><div style={{fontSize:14,fontWeight:800}}>Créditos</div><h2 style={{margin:"6px 0"}}>{studio?studio.wallet.available:"—"}</h2><small>{studio?studio.wallet.reserved+" reservados":studioError?"No disponible":"Cargando…"}</small></div>
 </div>
 {studioError&&<p role="alert">No pudimos consultar tus créditos. <button style={linkStyle} type="button" onClick={readStudio}>Reintentar</button></p>}
 <div style={boxStyle}><h3>Tu próxima idea viral</h3><p>Guarda una idea para trabajarla después, sin ningún cargo.</p><button type="button" className="cta" onClick={()=>navigate("create")}>Crear borrador</button></div>
 </>}
 {tab==="videos"&&<>
 <div className="eyebrow">Biblioteca personal</div><h2>Mis videos</h2><p>Tu biblioteca personal de videos y borradores.</p>
 {studio&&<div style={{...boxStyle,marginBottom:18}}><h3>Videos producidos</h3>{studio.jobs.length===0?<p>Aún no has generado videos.</p>:studio.jobs.map(j=><div key={j.id} style={{padding:"12px 0",borderBottom:"1px solid #ddd5e3"}}><strong>{j.title}</strong><p>{j.state==="ready"?"Listo":j.state==="failed"?"No completado · créditos devueltos":"En preparación"} · {j.credit_cost} créditos</p>{j.state==="ready"&&<a style={linkStyle} href={`/api/commercial-video?id=${j.id}`}>Descargar MP4</a>}</div>)}</div>}
 {studioError&&<button type="button" style={secondary} onClick={readStudio}>Actualizar videos</button>}
 <button type="button" className="cta" onClick={()=>navigate("create")}>Nuevo borrador</button>
 <div style={{display:"grid",gap:12,marginTop:20}}>
 {drafts===null?<p role="status">{failed?"No se pudo cargar la biblioteca.":"Cargando tus borradores…"}</p>:drafts.length===0?<div style={{...boxStyle,textAlign:"center",padding:"28px 14px"}}><h3>Aún no tienes borradores</h3><p>Tu primera idea aparecerá aquí.</p></div>:drafts.map(d=><article key={d.id} style={tileStyle}><div className="eyebrow">Borrador</div><h3 style={{overflowWrap:"anywhere"}}>{d.title}</h3><p style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{d.idea}</p><small>{new Date(d.created_at).toLocaleDateString("es-US")}</small><div style={{marginTop:12}}><button type="button" style={linkStyle} disabled={working} onClick={()=>{if(window.confirm("¿Eliminar este borrador?"))change({action:"delete",id:d.id});}}>Eliminar borrador</button></div></article>)}
 </div>
 {failed&&<button type="button" style={secondary} onClick={readDrafts}>Reintentar</button>}
 </>}
 {tab==="create"&&<>
 <div className="eyebrow">Crea a tu ritmo</div><h2>Nuevo video</h2><p>Describe lo que quieres crear. Guarda el concepto sin consumir créditos.</p>
 {studio&&<div style={{...boxStyle,marginBottom:16,background:"#f0e9ff"}}><h3>Estilos de producción</h3>{studio.catalog.map(c=><div key={c.code} style={{marginTop:12}}><strong>{c.label}</strong><p>{c.duration_seconds} segundos · {c.credit_cost} créditos</p><small>{c.code===cinema?.code?"Disponible para tu cuenta":"Próximamente"}</small></div>)}</div>}
 {cinema&&<div style={{...boxStyle,marginBottom:16}}>{hasPendingVideo?<p>Tienes un video en preparación. Consulta su progreso en Mis videos.</p>:<CinemaForm cost={cinema.credit_cost} balance={studio.wallet.available} storyboard={studio.storyboardEnabled} request={cinemaRequest} onQueued={()=>{navigate("videos");N("Video en preparación.");}}/>}</div>}
 <form className="help-form" onSubmit={e=>{e.preventDefault();change({action:"create",title,idea});}}>
 <label>Título<input required maxLength={100} value={title} onChange={e=>Title(e.target.value)} placeholder="Ej. Un reto de matemáticas"/></label>
 <label>Tu idea<textarea required rows={5} maxLength={1000} value={idea} onChange={e=>Idea(e.target.value)} placeholder="¿Qué quieres que suceda en el video?"/></label>
 <small style={{textAlign:"right"}}>{idea.length}/1000 caracteres</small>
 <button type="submit" className="cta" disabled={working||!title.trim()||!idea.trim()}>{working?"Guardando…":"Guardar borrador"}</button>
 </form>
 </>}
 {tab==="account"&&<>
 <div className="eyebrow">Configuración</div><h2>Mi cuenta</h2><div style={{...boxStyle,marginBottom:14}}><h3>Mi perfil</h3><p style={{overflowWrap:"anywhere"}}>{user.email}</p><p>Correo verificado · Acceso privado de prueba</p></div>
 <div style={{...boxStyle,marginBottom:14}}><h3>Membresía y créditos</h3><p>Plan previsto: $4.99 USD al mes, más créditos de producción.</p><p><strong>{studio?studio.wallet.available:"—"} créditos disponibles</strong> · {studio?studio.wallet.reserved:"—"} reservados</p><p>Precios de lanzamiento previstos. Las compras reales no están habilitadas.</p>{studio?.sandboxEnabled&&<><p style={{fontWeight:800}}>Paddle Sandbox · Sin dinero real</p><div style={{...boxStyle,marginTop:10,background:"#ffe082"}}><strong>{membership?memberLabels[membership.state]||"Estado no disponible":membershipError?"No se pudo consultar la membresía":"Verificando membresía…"}</strong>{membership?.nextBilling&&<p>Próxima facturación de prueba: {new Date(membership.nextBilling).toLocaleDateString("es-US")}</p>}{membership?.scheduledChange==="cancel"&&<p>Cancelación programada{membership.changeEffectiveAt?" para el "+new Date(membership.changeEffectiveAt).toLocaleDateString("es-US"):""}.</p>}{membership?.scheduledChange==="pause"&&<p>Pausa programada.</p>}{membership?.scheduledChange==="resume"&&<p>Reactivación programada.</p>}{(membership?.canStart||membership?.canResume)&&<button className="cta" type="button" disabled={checkoutBusy} onClick={()=>sandboxCheckout("membership")}>{membership.canResume?"Continuar compra de prueba":"Probar membresía mensual"}</button>}{membership?.canManage&&<><button className="cta" type="button" disabled={portalBusy} onClick={openPortal}>{portalBusy?"Preparando acceso…":portalLink?"Generar otro acceso":"Administrar membresía"}</button>{portalLink&&<div style={{marginTop:12}}><p role="status">Tu acceso seguro está listo.</p><a className="cta" href={portalLink} rel="noreferrer noopener" referrerPolicy="no-referrer" onClick={()=>setTimeout(()=>PortalLink(null),1000)}>Abrir portal de Paddle ↗</a></div>}{portalError&&<p role="alert" style={{color:"#9d2626",fontWeight:700}}>{portalError}</p>}</>}{membership?.state==="pending"&&!membership.canResume&&<p>Esperamos confirmación de Paddle. No inicies otra compra; contacta con soporte si el estado no cambia.</p>}<div style={{marginTop:12}}><button style={linkStyle} type="button" onClick={readMembership}>Actualizar estado</button></div><small>Solo Sandbox. No activa acceso comercial real.</small></div></>}{studio?.packages.map(p=><div key={p.code} style={{...boxStyle,marginTop:10,display:"flex",justifyContent:"space-between",alignItems:"center",gap:12}}><strong>{p.credits} créditos</strong><div style={{display:"grid",gap:6,textAlign:"right"}}><strong>{dollars(p.price_cents)}</strong>{studio.sandboxEnabled&&<button type="button" style={secondary} disabled={checkoutBusy} onClick={()=>sandboxCheckout(p.code)}>Probar compra</button>}</div></div>)}{studio?.sandboxEnabled&&<div style={{marginTop:20}}><h3>Compras de prueba</h3><p>Créditos simulados de compras confirmadas no reembolsadas totalmente (últimas 50): {studio.sandboxOrders.filter(o=>o.state==="completed"&&o.refund_status!=="refunded").reduce((s,o)=>s+o.test_credits,0)}. No se suman al saldo real. Los ajustes parciales o contracargos requieren revisión.</p>{studio.sandboxOrders.map(o=><p key={o.id}>{o.sku==="membership"?"Membresía":o.test_credits+" créditos"} · {dollars(o.price_cents)} · {o.refund_status==="refunded"?"Reembolsada":o.refund_status==="pending"?"Reembolso pendiente":o.refund_status==="review"?"Ajuste en revisión":o.state==="completed"?"Confirmada":o.state==="canceled"?"Cancelada":"Pendiente"}</p>)}<button type="button" style={linkStyle} onClick={readStudio}>Actualizar compras</button></div>}{checkoutError&&<p role="alert">{checkoutError}</p>}{studioError&&<button type="button" style={linkStyle} onClick={readStudio}>Reintentar consulta</button>}</div>
 <div style={{...boxStyle,marginBottom:14}}><h3>Redes sociales</h3><p>YouTube y Facebook: conexiones aún no habilitadas.</p></div>
 <div style={{...boxStyle,marginBottom:14}}><h3>ChatGPT</h3><p>La conexión individual al estudio creativo todavía no está habilitada.</p></div>
 {studio?.isAdmin&&<p><a href="/admin/costs">Administración de videos y costos</a></p>}
 <p><a href="/support">Centro de ayuda</a> · <a href="/docs">Documentación</a></p>
 <button className="cta" disabled={busy} onClick={onLogout}>{busy?"Cerrando…":"Cerrar sesión"}</button>
 </>}
 {notice&&<p role={failed?"alert":"status"} style={{padding:12,background:failed?"#fff0ee":"#e9f8ed",color:failed?"#9d2626":"#1a5833",borderRadius:12}}>{notice}</p>}
 </div>;
}
export default function AccountAuth(){
 const [mode,M]=useState("login"),[user,U]=useState(null),[ready,R]=useState(false),[email,E]=useState(""),[password,P]=useState(""),[busy,B]=useState(false),[message,S]=useState(""),[error,X]=useState(false),[verified,V]=useState(false);
 async function refresh(){const r=await fetch(endpoint,{cache:"no-store"});const d=await r.json();if(!r.ok)throw Error(d.error||"Acceso no disponible.");U(d.user);M(d.recovery?"reset":"login");R(true);}
 useEffect(()=>{refresh().then(()=>{const q=new URLSearchParams(location.search).get("auth");if(q==="error")S("Si ya confirmaste tu correo, puedes iniciar sesión aquí. Si el enlace expiró, solicita otro.");if(q==="verified")V(true);if(q||location.hash)history.replaceState(null,"",location.pathname);}).catch(()=>{S("No se pudo verificar la sesión.");X(true);R(true);});},[]);
 async function submit(action){
  B(true);S("");X(false);
  try{
   const r=await fetch(endpoint,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action,email,password}),cache:"no-store"});
   const d=await r.json();if(!r.ok)throw Error(d.error||"Solicitud no disponible.");
   P("");
   if(action==="signup"){M("verify");V(false);}
   else if(action==="recover"){M("recover-sent");}
   else if(["login","logout","reset"].includes(action)){await refresh();V(false);}
   if(action!=="signup"&&action!=="recover")S(d.message||"");
  }catch(e){S(e.message||"No se pudo completar la solicitud.");X(true);}finally{B(false);}
 }
 function select(m){M(m);P("");S("");X(false);V(false);}
 if(!ready)return <p role="status">Verificando sesión…</p>;
 const waiting=mode==="verify"||mode==="recover-sent";
 const gmail=/@(gmail|googlemail)\.com$/i.test(email.trim());
 const outlook=/@(outlook|hotmail|live|msn)\.com$/i.test(email.trim());
 const mailUrl=gmail?"https://mail.google.com/":outlook?"https://outlook.live.com/mail/":null;
 return <section className="panel" style={{marginTop:20,background:"#fffdf8"}}>
 <div className="eyebrow">Acceso privado de prueba</div>
 {user&&mode!=="reset"?<Dashboard user={user} verified={verified} busy={busy} onLogout={()=>submit("logout")}/> :waiting?<>
 <div style={{textAlign:"center",maxWidth:520,margin:"18px auto 0"}}>
 <div aria-hidden="true" style={{width:82,height:82,display:"grid",placeItems:"center",margin:"0 auto 18px",borderRadius:26,background:"#f0e9ff",border:"2px solid #211d32",boxShadow:"4px 4px 0 #211d32",color:"#211d32"}}><svg width="46" height="46" viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="2.7" strokeLinecap="round" strokeLinejoin="round"><rect x="5" y="10" width="38" height="28" rx="5"/><path d="m7 13 17 13 17-13"/></svg></div>
 <div className="eyebrow">Un último paso</div>
 <h2 style={{marginBottom:12}}>Revisa tu bandeja de entrada</h2>
 <p>Busca nuestro correo {mode==="verify"?"de verificación":"de recuperación"} en:</p>
 <p style={{fontWeight:800,overflowWrap:"anywhere",background:"#f2edf7",padding:12,borderRadius:12}}>{email}</p>
 <p>{mode==="verify"?"Abre el enlace para confirmar tu correo y acceder a VMV Viral. Si ya verificaste tu cuenta, inicia sesión con tu contraseña.":"Abre el enlace desde este mismo navegador para crear una nueva contraseña."}</p>
 <div style={{display:"grid",gap:12,marginTop:22}}>
 {mailUrl&&<a className="cta" href={mailUrl} target="_blank" rel="noopener noreferrer" style={{textAlign:"center"}}>Abrir {gmail?"Gmail":"Outlook"}</a>}
 <button type="button" className={mailUrl?"":"cta"} style={mailUrl?secondary:undefined} disabled={busy} onClick={()=>select("login")}>{mode==="verify"?"Ya verifiqué, iniciar sesión":"Volver a iniciar sesión"}</button>
 <button type="button" style={linkStyle} disabled={busy} onClick={()=>submit(mode==="verify"?"resend":"recover")}>{busy?"Enviando…":"Reenviar correo"}</button>
 <button type="button" style={linkStyle} disabled={busy} onClick={()=>select(mode==="verify"?"signup":"recover")}>Cambiar correo</button>
 </div><p style={{fontSize:14,marginTop:20}}>¿No encuentras el mensaje? Revisa Spam o Correo no deseado.</p>
 </div>
 </>:<>
 {verified&&<p role="status">Tu correo está confirmado. Inicia sesión para continuar.</p>}
 <h2>{mode==="signup"?"Crea tu cuenta":mode==="recover"?"Recupera tu contraseña":mode==="reset"?"Nueva contraseña":"Inicia sesión"}</h2>
 <form className="help-form" onSubmit={e=>{e.preventDefault();submit(mode);}}>
 {mode!=="reset"&&<label>Correo electrónico<input type="email" required maxLength={254} value={email} autoComplete="email" onChange={e=>E(e.target.value)}/></label>}
 {mode!=="recover"&&<label>Contraseña<input type="password" required minLength={mode==="login"?1:12} maxLength={128} value={password} autoComplete={mode==="login"?"current-password":"new-password"} onChange={e=>P(e.target.value)}/></label>}
 <button className="cta" disabled={busy}>{busy?"Procesando…":mode==="signup"?"Crear cuenta":mode==="recover"?"Enviar enlace":mode==="reset"?"Guardar contraseña":"Entrar"}</button>
 </form>
 {mode!=="reset"&&<div style={{display:"flex",flexWrap:"wrap",gap:16,marginTop:20}}>{[["login","Iniciar sesión"],["signup","Crear cuenta"],["recover","Olvidé mi contraseña"]].filter(([m])=>m!==mode).map(([m,t])=><button key={m} type="button" disabled={busy} onClick={()=>select(m)} style={linkStyle}>{t}</button>)}</div>}
 </>}
 {message&&<p role={error?"alert":"status"} aria-live="polite" style={{padding:12,marginTop:16,borderRadius:12,background:error?"#fff0ee":"#edf4ff",color:error?"#9d2626":"#211d32"}}>{message}</p>}
 </section>;
}
