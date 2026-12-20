import {after} from "next/server";
import {handleMcp} from "../../../../lib/studio-oauth.mjs";
import {audioContext} from "../../../../lib/dialogue-gateway.mjs";
import {createStudioService} from "../../../../lib/studio-mcp-tools.mjs";
export const runtime="nodejs",dynamic="force-dynamic",maxDuration=300;
const service=createStudioService(fn=>after(fn));
const handle=req=>handleMcp(req,"/mcp",audioContext,service);
export const GET=handle;
export const POST=handle;
