import {NextResponse} from "next/server";
import {checkAccessToken} from "../../../../lib/library-session.mjs";
import {driveStart,exchange,driveConfigured} from "../../../../lib/studio-drive.mjs";
import {storeGrant} from "../../../../lib/studio-service.mjs";
export const runtime="nodejs",dynamic="force-dynamic";
const cookie="vmv_studio_drive_state";
export async function POST(req){if(!checkAccessToken(req)||req.headers.get("sec-fetch-site")==="cross-site")return Response.json({error:"Acceso privado requerido."},{status:401});if(!driveConfigured())return Response.json({error:"Configura Google Drive OAuth primero."},{status:503});const a=driveStart(),r=NextResponse.json({url:a.url});r.cookies.set(cookie,a.cookie,{httpOnly:true,secure:true,sameSite:"lax",path:"/api/studio/drive",maxAge:600});return r;}
export async function GET(req){let status="failed";try{const p=new URL(req.url).searchParams;const grant=await exchange(p.get("code"),p.get("state"),req.cookies.get(cookie)?.value);await storeGrant(grant);status="connected";}catch{}const r=NextResponse.redirect("https://vmv-viral.vercel.app/studio?drive="+status,303);r.cookies.set(cookie,"",{httpOnly:true,secure:true,sameSite:"lax",path:"/api/studio/drive",maxAge:0});return r;}
