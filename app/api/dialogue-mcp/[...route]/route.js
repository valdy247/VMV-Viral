import {after} from "next/server";
import {handleMcp} from "../../../../lib/dialogue-mcp.mjs";
import {audioContext} from "../../../../lib/dialogue-gateway.mjs";
import {createDialogueService} from "../../../../lib/dialogue-audio.mjs";
export const dynamic="force-dynamic";
export const maxDuration=300;
const service=createDialogueService({schedule:fn=>after(fn)});
async function handle(req,{params}){
 const {route}=await params;
 let path="/"+route.join("/");
 if(path==="/metadata/resource")path="/.well-known/oauth-protected-resource/mcp";
 if(path==="/metadata/server")path="/.well-known/oauth-authorization-server";
 return handleMcp(req,path,audioContext,service);
}
export const GET=handle;
export const POST=handle;
