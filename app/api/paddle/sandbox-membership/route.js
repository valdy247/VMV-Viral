import {NextResponse} from "next/server";
import {config,authRequest,verifiedUser,trustedOrigin,COOKIE,RECOVERY} from "../../../../lib/commercial-auth.mjs";
import {paddleConfig,paddleApi,adminDb} from "../../../../lib/paddle-sandbox.mjs";
import {resolveSandboxMembership,publicMembership,createSandboxPortal} from "../../../../lib/paddle-sandbox-membership.mjs";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const reply=(data,status=200)=>NextResponse.json(data,{status,headers:{"Cache-Control":"no-store","Referrer-Policy":"no-referrer"}});
async function handle(req,portal){
 if(req.headers.get("host")!=="viral.valdyweb.com"||(portal&&!trustedOrigin(req)))return reply({error:"Solicitud no permitida."},403);
 const p=paddleConfig(),cfg=config(),token=req.cookies.get(COOKIE)?.value;
 if(!p.enabled)return reply({error:"Sandbox no disponible."},503);
 if(!cfg.enabled||!token||token.length>12000||req.cookies.get(RECOVERY)?.value==="1")return reply({error:"Inicia sesión."},401);
 try{
  const u=await authRequest(cfg,"user",{token});if(!u.ok||!verifiedUser(cfg,u.data))return reply({error:"Inicia sesión."},401);
  const api=(path,options)=>paddleApi(p,path,options);
  const membership=await resolveSandboxMembership({db:(path,options)=>adminDb(p,path,options),api,userId:u.data.id});
  if(!portal)return reply({membership:publicMembership(membership)});
  if(!membership.canManage)return reply({error:"No hay una membresía de prueba que administrar."},409);
  try{return reply({url:await createSandboxPortal({api,membership,verifiedEmail:u.data.email})});}catch(e){
   if(e?.message==="customer_identity_mismatch")return reply({error:"El correo de la compra de Paddle no coincide con el correo verificado de VMV Viral. Por seguridad no podemos abrir este portal. Contacta con soporte."},409);
   if(e?.message==="portal_url_invalid"||e?.message==="portal_identity_mismatch")return reply({error:"Paddle devolvió un enlace que no pudimos verificar. No se abrió el portal."},502);
   return reply({error:"Paddle no pudo generar el acceso al portal. Revisa los permisos de facturación con soporte o reintenta."},502);
  }
 }catch{return reply({error:"No pudimos verificar el estado de tu membresía. Reintenta."},503);}
}
export async function GET(req){return handle(req,false);}
export async function POST(req){return handle(req,true);}
