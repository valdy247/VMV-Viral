import {createCipheriv,createDecipheriv,createHash,randomBytes,timingSafeEqual} from "node:crypto";
import {EXPECTED_CHANNEL_ID} from "./youtube-channel.mjs";
export const SITE="https://vmv-viral.vercel.app";
export const REDIRECT=SITE+"/api/youtube/callback";
export const SCOPES=["https://www.googleapis.com/auth/youtube.readonly","https://www.googleapis.com/auth/yt-analytics.readonly"];
export const UPLOAD_SCOPE="https://www.googleapis.com/auth/youtube.upload";
export const COOKIE="vmv_youtube_oauth";
export function authorized(req){const expected=process.env.VMV_ACCESS_TOKEN;if(!expected)return false;const a=Buffer.from(req.headers.get("authorization")||""),b=Buffer.from("Bearer "+expected);return a.length===b.length&&timingSafeEqual(a,b);}
export function configured(){return Boolean(process.env.YOUTUBE_CLIENT_ID&&process.env.YOUTUBE_CLIENT_SECRET&&process.env.VMV_VIRAL_SECRET);}
function key(){if(!configured())throw Error("not_configured");return createHash("sha256").update("vmv-youtube-v1\0"+process.env.VMV_VIRAL_SECRET+"\0"+process.env.YOUTUBE_CLIENT_SECRET).digest();}
export function seal(value,purpose){const iv=randomBytes(12),cipher=createCipheriv("aes-256-gcm",key(),iv);cipher.setAAD(Buffer.from(purpose));const data=Buffer.concat([cipher.update(JSON.stringify(value),"utf8"),cipher.final()]);return ["v1",iv.toString("base64url"),cipher.getAuthTag().toString("base64url"),data.toString("base64url")].join(".");}
export function unseal(value,purpose){if(typeof value!=="string"||value.length>16000)return null;try{const [v,i,t,d,...rest]=value.split(".");if(v!=="v1"||rest.length)return null;const iv=Buffer.from(i,"base64url"),tag=Buffer.from(t,"base64url");if(iv.length!==12||tag.length!==16)return null;const cipher=createDecipheriv("aes-256-gcm",key(),iv);cipher.setAAD(Buffer.from(purpose));cipher.setAuthTag(tag);return JSON.parse(Buffer.concat([cipher.update(Buffer.from(d,"base64url")),cipher.final()]).toString("utf8"));}catch{return null;}}
export function oauthStart(enableUpload=false){const scopes=enableUpload?[...SCOPES,UPLOAD_SCOPE]:SCOPES;const state=randomBytes(32).toString("base64url"),verifier=randomBytes(48).toString("base64url");const url=new URL("https://accounts.google.com/o/oauth2/v2/auth");url.search=new URLSearchParams({client_id:process.env.YOUTUBE_CLIENT_ID,redirect_uri:REDIRECT,response_type:"code",scope:scopes.join(" "),access_type:"offline",prompt:"consent select_account",state,code_challenge:createHash("sha256").update(verifier).digest("base64url"),code_challenge_method:"S256"}).toString();return {url:url.href,cookie:seal({state,verifier,enableUpload,expires:Date.now()+600000},"oauth-state")};}
export function validateState(cookie,state){const x=unseal(cookie,"oauth-state");if(!x||typeof state!=="string"||state.length!==43||x.expires<Date.now()||typeof x.state!=="string"||x.state.length!==state.length)return null;return timingSafeEqual(Buffer.from(state),Buffer.from(x.state))?x:null;}
async function request(url,opts={}){const r=await fetch(url,{...opts,cache:"no-store",redirect:"error",signal:AbortSignal.timeout(15000)});let d;try{d=await r.json();}catch{throw Error("invalid_response");}if(!r.ok){if(d?.error==="invalid_grant")throw Error("invalid_grant");throw Error("provider_unavailable");}return d;}
export async function tokenRequest(params){return request("https://oauth2.googleapis.com/token",{method:"POST",headers:{"content-type":"application/x-www-form-urlencoded"},body:new URLSearchParams({client_id:process.env.YOUTUBE_CLIENT_ID,client_secret:process.env.YOUTUBE_CLIENT_SECRET,...params})});}
export async function google(path,params,access){const url=new URL("https://www.googleapis.com/youtube/v3/"+path);url.search=new URLSearchParams(params).toString();return request(url,{headers:{Authorization:"Bearer "+access}});}
function assertTarget(id) {
 if (id !== EXPECTED_CHANNEL_ID) throw Error("wrong_channel");
}

export async function matchingChannel(access) {
 const mine = await google("channels", {part:"snippet,statistics,contentDetails", mine:"true", maxResults:"50"}, access);
 // Uploads use the active YouTube identity. Do not choose from ambiguous results.
 if (!Array.isArray(mine?.items) || mine.items.length !== 1 || mine.nextPageToken) throw Error("wrong_channel");
 const [channel] = mine.items;
 assertTarget(channel?.id);
 return channel;
}
async function vault(method,encryptedGrant){
 const {get,create,cas}=await import("./studio-service.mjs");
 const id="youtube-social-grant",row=await get("drive",id);
 if(method==="GET")return {encryptedGrant:row?.data?.encryptedGrant||null};
 if(method==="DELETE"&&!row)return {saved:true};
 const data={encryptedGrant:method==="DELETE"?null:encryptedGrant};
 const saved=row?await cas(row,data):await create("drive",id,data);
 if(!saved)throw Error("vault_unavailable");
 return {saved:true};
}
export async function saveGrant(grant){assertTarget(grant?.channelId);const out=await vault("POST",seal(grant,"youtube-grant"));if(!out.saved)throw Error("vault_unavailable");}
export async function getGrant(){const out=await vault("GET");if(!out.encryptedGrant)return null;const grant=unseal(out.encryptedGrant,"youtube-grant");if(!grant)throw Error("grant_unreadable");assertTarget(grant.channelId);return grant;}
export async function deleteGrant(){return vault("DELETE");}
export async function channelStatus(){const grant=await getGrant();if(!grant)return {connected:false};const t=await tokenRequest({grant_type:"refresh_token",refresh_token:grant.refreshToken});if(!t.access_token)throw Error("invalid_grant");const c=await matchingChannel(t.access_token);const channel={id:c.id,title:c.snippet?.title,handle:c.snippet?.customUrl,views:c.statistics?.viewCount,subscribers:c.statistics?.hiddenSubscriberCount?null:c.statistics?.subscriberCount,videos:c.statistics?.videoCount};let recent=[],recentAvailable=false;try{const playlist=c.contentDetails?.relatedPlaylists?.uploads;if(playlist){const p=await google("playlistItems",{part:"contentDetails",playlistId:playlist,maxResults:"20"},t.access_token);const ids=(p.items||[]).map(v=>v.contentDetails?.videoId).filter(Boolean);if(ids.length){const v=await google("videos",{part:"snippet,statistics,status,contentDetails",id:ids.join(",")},t.access_token);recent=(v.items||[]).map(x=>({id:x.id,title:x.snippet?.title,publishedAt:x.snippet?.publishedAt,views:x.statistics?.viewCount,likes:x.statistics?.likeCount,comments:x.statistics?.commentCount,privacy:x.status?.privacyStatus,publishAt:x.status?.publishAt??null,duration:x.contentDetails?.duration}));}recentAvailable=true;}}catch{}return {connected:true,channel,recent,recentAvailable,scope:grant.scopes?.includes(UPLOAD_SCOPE)?"upload":"read-only",canUpload:grant.scopes?.includes(UPLOAD_SCOPE)===true};}
export const reply=(data,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"no-store","Referrer-Policy":"no-referrer"}});
