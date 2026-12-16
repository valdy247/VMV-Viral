import {relayWorldAI} from "../../../lib/world-ai-relay.mjs";
export const dynamic="force-dynamic";
export const maxDuration=60;
export const GET=req=>relayWorldAI(req,"GET");
export const POST=req=>relayWorldAI(req,"POST");
