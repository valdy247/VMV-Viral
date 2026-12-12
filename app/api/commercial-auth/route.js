import { NextResponse } from "next/server";
import { config, allowed, emailOf, validEmail, trustedOrigin, authRequest, verifiedUser, newFlow, encodeFlow, tokenLifetime, CALLBACK, COOKIE, FLOW, RECOVERY } from "../../../lib/commercial-auth.mjs";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const cookieOptions={httpOnly:true,secure:true,sameSite:"lax",path:"/"};
const reply=(data,status=200)=>NextResponse.json(data,{status,headers:{"Cache-Control":"no-store","Referrer-Policy":"no-referrer"}});
const clear=(res,name)=>res.cookies.set(name,"",{...cookieOptions,maxAge:0});
function clearSession(res){clear(res,COOKIE);clear(res,RECOVERY);return res;}
async function userFor(cfg,token){if(!token||token.length>12000)return null;const r=await authRequest(cfg,"user",{token});return r.ok&&verifiedUser(cfg,r.data)?r.data:null;}
export async function GET(req){
 const cfg=config();
 if(!cfg.enabled||req.headers.get("host")!=="viral.valdyweb.com")return reply({enabled:false},403);
 try{const user=await userFor(cfg,req.cookies.get(COOKIE)?.value);return reply({enabled:true,user:user?{email:user.email}:null,recovery:Boolean(user&&req.cookies.get(RECOVERY)?.value==="1")});}catch{return reply({error:"No se pudo verificar la sesión."},503);}
}
export async function POST(req){
 const cfg=config();
 if(!cfg.enabled||!trustedOrigin(req))return reply({error:"Acceso de pruebas no habilitado."},403);
 if(!req.headers.get("content-type")?.startsWith("application/json"))return reply({error:"Solicitud inválida."},415);
 try{
  if(Number(req.headers.get("content-length")||0)>4096)return reply({error:"Solicitud demasiado grande."},413);
  const reader=req.body?.getReader();if(!reader)return reply({error:"Solicitud inválida."},400);
  let size=0;const chunks=[];while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>4096){await reader.cancel();return reply({error:"Solicitud demasiado grande."},413);}chunks.push(Buffer.from(value));}
  const a=JSON.parse(Buffer.concat(chunks).toString("utf8"));const token=req.cookies.get(COOKIE)?.value;
  if(a.action==="logout"){if(token)await authRequest(cfg,"logout?scope=local",{method:"POST",token}).catch(()=>{});const res=clearSession(reply({ok:true}));clear(res,FLOW);return res;}
  if(a.action==="reset"){
   if(req.cookies.get(RECOVERY)?.value!=="1"||!await userFor(cfg,token))return reply({error:"Abre el enlace de recuperación nuevamente."},401);
   if(typeof a.password!=="string"||a.password.length<12||a.password.length>128)return reply({error:"Usa entre 12 y 128 caracteres."},400);
   const r=await authRequest(cfg,"user",{method:"PUT",token,payload:{password:a.password}});
   if(!r.ok)return reply({error:"No se pudo actualizar la contraseña."},400);
   await authRequest(cfg,"logout?scope=local",{method:"POST",token}).catch(()=>{});
   return clearSession(reply({ok:true,message:"Contraseña actualizada. Inicia sesión nuevamente."}));
  }
  const email=emailOf(a.email);
  if(!validEmail(email)||!allowed(cfg,email))return reply({error:"Acceso reservado a correos de prueba autorizados."},403);
  if(a.action==="login"){
   if(typeof a.password!=="string"||a.password.length<1||a.password.length>128)return reply({error:"Credenciales inválidas."},400);
   const r=await authRequest(cfg,"token?grant_type=password",{method:"POST",payload:{email,password:a.password}});
   if(!r.ok||!verifiedUser(cfg,r.data.user)||emailOf(r.data.user.email)!==email||typeof r.data.access_token!=="string"||!tokenLifetime(r.data))return reply({error:"No se pudo iniciar sesión. Revisa tus credenciales y confirma tu correo."},401);
   const res=reply({ok:true});res.cookies.set(COOKIE,r.data.access_token,{...cookieOptions,maxAge:tokenLifetime(r.data)});clear(res,RECOVERY);clear(res,FLOW);return res;
  }
  if(a.action==="resend"){
   const r=await authRequest(cfg,"resend?redirect_to="+encodeURIComponent(CALLBACK),{method:"POST",payload:{type:"signup",email}});
   if(!r.ok)return reply({error:r.status===429?"Espera un momento antes de solicitar otro correo.":"No se pudo reenviar el correo. Inténtalo más tarde."},r.status===429?429:400);
   return reply({ok:true,message:"Si tu cuenta está pendiente de verificación, recibirás un nuevo correo."});
  }
  if(a.action==="signup"||a.action==="recover"){
   if(a.action==="signup"&&(typeof a.password!=="string"||a.password.length<12||a.password.length>128))return reply({error:"Usa entre 12 y 128 caracteres."},400);
   const flow=newFlow(a.action,email);
   const r=await authRequest(cfg,(a.action==="signup"?"signup":"recover")+"?redirect_to="+encodeURIComponent(CALLBACK),{method:"POST",payload:{email,...(a.action==="signup"?{password:a.password}:{}),code_challenge:flow.challenge,code_challenge_method:"s256"}});
   if(!r.ok)return reply({error:"No se pudo enviar el correo. Inténtalo más tarde."},r.status===429?429:400);
   if(r.data.access_token)return reply({error:"La verificación de correo no está configurada para esta prueba. Contacta soporte."},503);
   const res=clearSession(reply({ok:true,message:"Si corresponde, recibirás un correo. Abre el enlace en este mismo navegador."}));res.cookies.set(FLOW,encodeFlow(flow),{...cookieOptions,maxAge:900});return res;
  }
  return reply({error:"Solicitud inválida."},400);
 }catch{return reply({error:"No se pudo completar la solicitud."},400);}
}
