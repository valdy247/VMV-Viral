import {NextResponse} from "next/server";
import {readRaw} from "../../../lib/paddle-sandbox.mjs";
import {workerConfig,authorized,validAction,workerAction} from "../../../lib/commercial-worker.mjs";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const reply=(data,status=200)=>NextResponse.json(data,{status,headers:{"Cache-Control":"no-store","Referrer-Policy":"no-referrer"}});
export async function POST(req){
 const c=workerConfig();
 if(!c.enabled)return reply({error:"worker_disabled"},503);
 if(!authorized(c,req.headers.get("authorization"),req.headers.get("host")))return reply({error:"unauthorized"},401);
 let action;try{action=JSON.parse((await readRaw(req,4096)).toString("utf8"));}catch{return reply({error:"invalid_request"},400);}
 if(!validAction(action))return reply({error:"invalid_action"},400);
 try{return reply(await workerAction(action,c));}catch{return reply({error:"worker_request_failed"},503);}
}
