import {handleMcp} from "../../../../lib/studio-oauth.mjs";
import {audioContext} from "../../../../lib/dialogue-gateway.mjs";
export const runtime="nodejs",dynamic="force-dynamic";
async function handle(req,{params}){
 const {route}=await params;
 let path="/"+route.join("/");
 if(path==="/metadata/resource")path="/.well-known/oauth-protected-resource/mcp";
 if(path==="/metadata/server")path="/.well-known/oauth-authorization-server";
 if(!path.startsWith("/oauth/")&&!path.startsWith("/.well-known/"))return new Response("Not found",{status:404});
 return handleMcp(req,path,audioContext,async()=>({error:"No disponible"}));
}
export const GET=handle;
export const POST=handle;
