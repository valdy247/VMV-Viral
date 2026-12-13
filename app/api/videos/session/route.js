import {checkAccessToken,issueSession,libraryCookie,validLibrarySession} from "../../../../lib/library-session.mjs";
export const dynamic="force-dynamic";
export const runtime="nodejs";
function allowed(req){const origin=req.headers.get("origin");return req.headers.get("sec-fetch-site")!=="cross-site"&&(!origin||origin===new URL(req.url).origin);}
function respond(body,status=200,cookie){return Response.json(body,{status,headers:{"Cache-Control":"private, no-store",...(cookie?{"Set-Cookie":cookie}:{})}});}
export async function POST(req){if(!allowed(req)||!checkAccessToken(req))return respond({error:"Acceso privado requerido"},401);return respond({authenticated:true},200,libraryCookie(issueSession()));}
export async function GET(req){return respond({authenticated:validLibrarySession(req)});}
export async function DELETE(req){if(!allowed(req))return respond({error:"Acceso no autorizado"},403);return respond({authenticated:false},200,libraryCookie("",0));}
