import {createHash,randomUUID} from "node:crypto";
import {getGrant,tokenRequest,matchingChannel,UPLOAD_SCOPE} from "./youtube-oauth.mjs";
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX=50*1024*1024;
export function validateUpload(x,now=Date.now()){
 if(!UUID.test(x?.id||"")||x.confirmed!==true||typeof x.title!=="string"||!x.title.trim()||x.title.length>100||/[<>]/.test(x.title)||typeof x.description!=="string"||Buffer.byteLength(x.description,"utf8")>5000||/[<>]/.test(x.description)||!["public","unlisted","private","scheduled"].includes(x.visibility)||typeof x.madeForKids!=="boolean"||typeof x.synthetic!=="boolean"||typeof x.notifySubscribers!=="boolean")throw Error("invalid_input");
 let publishAt=null;
 if(x.visibility==="scheduled"){const when=Date.parse(x.publishAt);if(!Number.isFinite(when)||when<now+300000||when>now+90*86400000)throw Error("invalid_time");publishAt=new Date(when).toISOString();}
 return {id:x.id,title:x.title.trim(),description:x.description,privacy:x.visibility==="scheduled"?"private":x.visibility,publishAt,madeForKids:x.madeForKids,synthetic:x.synthetic,notifySubscribers:x.notifySubscribers};
}
async function backend(method,id,body){
 const u=new URL("/viral/youtube-uploads",process.env.VMV_RENDER_URL);
 if(u.protocol!=="https:"||u.username||u.password)throw Error("backend_unavailable");
 if(id)u.searchParams.set("id",id);
 const r=await fetch(u,{method,headers:{"x-vmv-viral-secret":process.env.VMV_VIRAL_SECRET,"content-type":"application/json"},...(body?{body:JSON.stringify(body)}:{}),cache:"no-store",redirect:"error",signal:AbortSignal.timeout(20000)});
 const d=await r.json();if(!r.ok)throw Error(r.status===409?"existing_attempt":"backend_unavailable");return d;
}
export async function uploadLibrary(){return backend("GET");}
export function validateMediaUrl(raw,id){
 try{const u=new URL(raw);return u.origin==="https://smartjob-sfv5.onrender.com"&&!u.username&&!u.password&&u.pathname==="/viral/jobs/"+id+"/video"&&/^[a-f0-9-]{36,100}$/i.test(u.searchParams.get("key")||"");}catch{return false;}
}
export function validateSessionUrl(raw){
 try{const u=new URL(raw);return ["https://www.googleapis.com","https://youtube.googleapis.com"].includes(u.origin)&&!u.username&&!u.password&&u.pathname==="/upload/youtube/v3/videos"&&u.searchParams.has("upload_id");}catch{return false;}
}
export async function uploadVideo(raw){
 const x=validateUpload(raw);
 const grant=await getGrant();
 if(!grant?.scopes?.includes(UPLOAD_SCOPE))throw Error("upload_permission");
 const access=await tokenRequest({grant_type:"refresh_token",refresh_token:grant.refreshToken});
 if(!access.access_token)throw Error("upload_permission");
 if(access.scope&&!access.scope.split(/\s+/).includes(UPLOAD_SCOPE))throw Error("upload_permission");
 const channel=await matchingChannel(access.access_token);if(channel.id!==grant.channelId)throw Error("wrong_channel");
 const source=await backend("GET",x.id);if(source.receipt)throw Error("existing_attempt");
 if(!validateMediaUrl(source.videoUrl,x.id)||!Number.isInteger(source.bytes)||source.bytes<1||source.bytes>MAX||!/^[a-f0-9]{64}$/.test(source.sha256||""))throw Error("invalid_media");
 const media=await fetch(source.videoUrl,{redirect:"error",cache:"no-store",signal:AbortSignal.timeout(45000)});
 if(!media.ok||!media.body||!String(media.headers.get("content-type")||"").includes("video/mp4")||Number(media.headers.get("content-length")||0)>MAX)throw Error("invalid_media");
 const chunks=[];let n=0;const reader=media.body.getReader();
 try{while(true){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>source.bytes||n>MAX)throw Error("invalid_media");chunks.push(Buffer.from(value));}}finally{await reader.cancel().catch(()=>{});}
 const bytes=Buffer.concat(chunks,n);if(n!==source.bytes||createHash("sha256").update(bytes).digest("hex")!==source.sha256)throw Error("invalid_media");
 const attemptId=randomUUID();
 await backend("POST",x.id,{action:"claim",attemptId,sha256:source.sha256,title:x.title,privacy:x.privacy,publishAt:x.publishAt});
 let youtubeId=null;
 try{
  const init=await fetch("https://youtube.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet%2Cstatus&notifySubscribers="+x.notifySubscribers,{method:"POST",headers:{Authorization:"Bearer "+access.access_token,"Content-Type":"application/json; charset=UTF-8","X-Upload-Content-Length":String(n),"X-Upload-Content-Type":"video/mp4"},body:JSON.stringify({snippet:{title:x.title,description:x.description,categoryId:"27"},status:{privacyStatus:x.privacy,selfDeclaredMadeForKids:x.madeForKids,containsSyntheticMedia:x.synthetic,...(x.publishAt?{publishAt:x.publishAt}:{})}}),redirect:"error",signal:AbortSignal.timeout(20000)});
  const location=init.headers.get("location");if(!init.ok||!validateSessionUrl(location))throw Error("upload_unconfirmed");
  const done=await fetch(location,{method:"PUT",headers:{Authorization:"Bearer "+access.access_token,"Content-Type":"video/mp4","Content-Length":String(n),"Content-Range":"bytes 0-"+(n-1)+"/"+n},body:bytes,redirect:"error",signal:AbortSignal.timeout(60000)});
  const result=await done.json();if(!done.ok||!/^[A-Za-z0-9_-]{11}$/.test(result.id||"")||result.snippet?.channelId!==grant.channelId)throw Error("upload_unconfirmed");
  youtubeId=result.id;
  const receipt=await backend("POST",x.id,{action:"finish",attemptId,state:"accepted",youtubeId});if(!receipt.saved)throw Error("upload_unconfirmed");
  return {accepted:true,id:youtubeId,privacy:result.status?.privacyStatus??null,publishAt:result.status?.publishAt??null,processing:result.status?.uploadStatus??null,url:"https://www.youtube.com/watch?v="+youtubeId};
 }catch{
  await backend("POST",x.id,{action:"finish",attemptId,state:"review_required"}).catch(()=>{});
  throw Error("upload_unconfirmed");
 }
}
