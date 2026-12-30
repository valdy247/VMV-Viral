import {NextResponse} from "next/server";
import {authorized,configured,oauthStart,channelStatus,reply,COOKIE,SITE} from "../../../lib/youtube-oauth.mjs";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export const maxDuration=60;
const message=e=>({invalid_grant:"La autorización caducó o fue revocada. Conecta de nuevo.",wrong_channel:"La autorización no corresponde al canal de Miami Fruti Drama.",grant_unreadable:"La autorización no puede descifrarse. Conecta de nuevo."}[e.message]||"No se pudo consultar YouTube. Revisa la configuración o vuelve a intentarlo.");
export async function GET(req){if(!authorized(req))return reply({error:"Acceso privado requerido"},401);if(!configured())return reply({error:"Configura las credenciales de YouTube en producción."},503);try{return reply(await channelStatus());}catch(e){return reply({error:message(e)},502);}}
export async function POST(req){if(!authorized(req))return reply({error:"Acceso privado requerido"},401);if(!configured())return reply({error:"Configura las credenciales de YouTube en producción."},503);if(req.headers.get("origin")!==SITE)return reply({error:"Origen no autorizado"},403);try{const {url,cookie}=oauthStart(new URL(req.url).searchParams.get("mode")==="upload");const r=NextResponse.json({url},{headers:{"Cache-Control":"no-store","Referrer-Policy":"no-referrer"}});r.cookies.set(COOKIE,cookie,{httpOnly:true,secure:true,sameSite:"lax",path:"/api/youtube",maxAge:600});return r;}catch{return reply({error:"No se pudo preparar OAuth."},503);}}
