import {relayWorldAI} from "../../../../lib/world-ai-relay.mjs";
export const dynamic="force-dynamic";
export const maxDuration=60;
// This route lives under the existing scoped, HttpOnly library session cookie.
export const GET=req=>relayWorldAI(req,"GET",{allowLibrarySession:true});
export const POST=req=>relayWorldAI(req,"POST",{allowLibrarySession:true});
