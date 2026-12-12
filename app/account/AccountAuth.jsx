"use client";
import {useEffect,useState} from "react";
const endpoint="/api/commercial-auth";
const linkStyle={background:"transparent",border:0,textDecoration:"underline",font:"inherit",color:"#211d32",cursor:"pointer",padding:0};
const secondary={...linkStyle,textDecoration:"none",border:"1px solid #d8d2df",borderRadius:14,padding:"12px 16px",fontWeight:700};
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
 {user&&mode!=="reset"?<>
 {verified&&<div role="status" style={{background:"#e9f8ed",color:"#1a5833",borderRadius:14,padding:14,margin:"12px 0"}}>Correo verificado correctamente. Ya tienes acceso a tu cuenta.</div>}
 <h2>¡Bienvenido a VMV Viral!</h2><p>{user.email}</p><p>Identidad verificada. La biblioteca, los créditos y las redes sociales aún no están habilitados.</p><button className="cta" disabled={busy} onClick={()=>submit("logout")}>Cerrar sesión</button>
 </>:waiting?<>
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
