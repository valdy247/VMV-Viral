import {CHANNEL_HANDLE,EXPECTED_CHANNEL_ID} from "../../../../lib/youtube-channel.mjs";
import {analyticsSnapshot} from "../../../../lib/youtube-analytics.mjs";
import {configured,getGrant,UPLOAD_SCOPE,reply} from "../../../../lib/youtube-oauth.mjs";
import {uploadVideo} from "../../../../lib/youtube-upload.mjs";
import {signedConnector} from "../../../../lib/youtube-connector-auth.mjs";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export const maxDuration=180;
const allowed=(req,body)=>signedConnector(req.method,body,req.headers.get("x-vmv-timestamp"),req.headers.get("x-vmv-signature"));
export async function GET(req){if(!allowed(req,""))return reply({error:"Unauthorized"},401);if(!configured())return reply({connected:false,canUpload:false});try{const grant=await getGrant();return reply({connected:Boolean(grant),canUpload:grant?.scopes?.includes(UPLOAD_SCOPE)===true,channel:CHANNEL_HANDLE,channelId:EXPECTED_CHANNEL_ID});}catch(e){return e.message==="wrong_channel"?reply({error:"wrong_channel"},403):reply({error:"grant_unavailable"},503);}}
export async function POST(req){let body;try{if(Number(req.headers.get("content-length")||0)>16000)return reply({error:"invalid_input"},413);body=await req.text();}catch{return reply({error:"invalid_input"},400);}if(!allowed(req,body))return reply({error:"Unauthorized"},401);if(!configured())return reply({error:"not_configured"},503);try{const x=JSON.parse(body);if(x?.action==="analytics"){if(Object.keys(x).length!==1)return reply({error:"invalid_input"},400);return reply(await analyticsSnapshot());}return reply(await uploadVideo(x));}catch(e){const errors=["invalid_input","invalid_time","upload_permission","invalid_grant","wrong_channel","existing_attempt","invalid_media","upload_unconfirmed","backend_unavailable"];return reply({error:errors.includes(e.message)?e.message:"upload_unconfirmed"},e.message==="existing_attempt"?409:502);}}
