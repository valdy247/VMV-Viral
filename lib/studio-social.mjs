import {createHash} from "node:crypto";
import {get,create,cas,sign,upload,bytes} from "./studio-service.mjs";
import {chatFileUrl,chatFileSchema} from "./studio-chat-files.mjs";
import {getGrant,tokenRequest,matchingChannel,channelStatus,UPLOAD_SCOPE} from "./youtube-oauth.mjs";
import {validateSessionUrl} from "./youtube-upload.mjs";
import {analyticsSnapshot} from "./youtube-analytics.mjs";
import {readFacebookInsights} from "./studio-facebook-insights.mjs";
const MAX=50*1024*1024, digest=b=>createHash("sha256").update(b).digest("hex");
const platform={type:"string",enum:["youtube","facebook"]},id={type:"string",pattern:"^social-[a-f0-9]{50}$"};
const bool={type:"boolean"};
const props={platform,title:{type:"string"},description:{type:"string"},visibility:{type:"string",enum:["public","private","unlisted","scheduled","draft"]},publishAt:{type:"string",description:"ISO 8601 fecha y hora con zona horaria explícita"},madeForKids:bool,synthetic:bool,notifySubscribers:bool,ai:bool,videoFile:chatFileSchema,projectId:{type:"string"},fileName:{type:"string"}};
export const socialTools=[
 {name:"vmv_social_stats",description:"Consulta estadísticas reales de la página Facebook o canal YouTube conectado; no publica.",inputSchema:{type:"object",properties:{platform},required:["platform"]},annotations:{readOnlyHint:true,openWorldHint:true}},
 {name:"vmv_social_schedule",description:"Consulta publicaciones programadas en Facebook o YouTube (últimos 20 videos de YouTube).",inputSchema:{type:"object",properties:{platform},required:["platform"]},annotations:{readOnlyHint:true,openWorldHint:true}},
 {name:"vmv_social_prepare",description:"Prepara la publicación SIN subirla a la red. Usa el MP4 final adjunto de CapCut o un archivo exacto del proyecto VMV. Muestra destino, título, descripción, visibilidad y fecha/hora al propietario para que apruebe explícitamente. No inventes archivo, fecha ni valores de audiencia o contenido sintético.",inputSchema:{type:"object",properties:props,required:["platform","title","description","visibility"]},_meta:{"openai/fileParams":["videoFile"]},annotations:{readOnlyHint:false,idempotentHint:true,openWorldHint:true}},
 {name:"vmv_social_publish",description:"Publica o programa SOLO tras aprobación explícita del propietario de la preparación exacta (video, plataforma, destino, texto, fecha y derechos). No reintentar una solicitud ambigua; consultar estado.",inputSchema:{type:"object",properties:{id,confirmed:{type:"boolean",const:true}},required:["id","confirmed"]},annotations:{readOnlyHint:false,idempotentHint:true,openWorldHint:true}},
 {name:"vmv_social_status",description:"Consulta el recibo persistente de una publicación. No reintenta ni publica.",inputSchema:{type:"object",properties:{id},required:["id"]},annotations:{readOnlyHint:true}}
];
export function validateSocial(a,now=Date.now()){
 if(!["youtube","facebook"].includes(a.platform)||typeof a.title!=="string"||!a.title.trim()||a.title.length>100||/[<>]/.test(a.title)||typeof a.description!=="string"||Buffer.byteLength(a.description)>5000||/[<>]/.test(a.description))throw Error("Plataforma, título o descripción inválidos.");
 const yt=a.platform==="youtube";
 if(!(yt?["public","private","unlisted","scheduled"]:["public","draft","scheduled"]).includes(a.visibility))throw Error("Visibilidad no admitida.");
 if(yt?["madeForKids","synthetic","notifySubscribers"].some(k=>typeof a[k]!=="boolean"):typeof a.ai!=="boolean")throw Error("Confirma audiencia y contenido IA antes de preparar.");
 let publishAt=null;
 if(a.visibility==="scheduled"){
  const t=Date.parse(a.publishAt);
  if(!/T.*(?:Z|[+-]\d{2}:\d{2})$/.test(a.publishAt||"")||!Number.isFinite(t)||t<now+(yt?5:20)*60000||t>now+75*86400000)throw Error("Fecha futura inválida; indica hora y zona horaria.");
  publishAt=new Date(t).toISOString();
 }else if(a.publishAt)throw Error("Fecha solo para programación.");
 return {platform:a.platform,title:a.title.trim(),description:a.description,visibility:a.visibility,publishAt,...(yt?{madeForKids:a.madeForKids,synthetic:a.synthetic,notifySubscribers:a.notifySubscribers}:{ai:a.ai})};
}
function fbConfig(){const token=process.env.FACEBOOK_PAGE_ACCESS_TOKEN,page=process.env.FACEBOOK_PAGE_ID,version=process.env.FACEBOOK_API_VERSION||"v27.0";if(!token||!/^\d+$/.test(page||"")||!/^v\d+\.\d+$/.test(version))throw Error("Facebook no configurado en Vercel.");return {token,page,version};}
async function checked(r){let d;try{d=await r.json();}catch{throw Error("Respuesta de plataforma inválida.");}if(!r.ok||d.error)throw Error("Plataforma rechazó solicitud ("+r.status+").");return d;}
async function graph(c,path,p={},method="GET"){const u=new URL("https://graph.facebook.com/"+c.version+"/"+path);const opts={method,headers:{Authorization:"Bearer "+c.token},redirect:"error",signal:AbortSignal.timeout(20000)};if(method==="GET")u.search=new URLSearchParams(p).toString();else{opts.headers["Content-Type"]="application/x-www-form-urlencoded";opts.body=new URLSearchParams(p);}return checked(await fetch(u,opts));}
async function ytAuth(){const g=await getGrant();if(!g?.scopes?.includes(UPLOAD_SCOPE))throw Error("Autoriza publicación en YouTube Studio de VMV.");const t=await tokenRequest({grant_type:"refresh_token",refresh_token:g.refreshToken});if(!t.access_token||t.scope&&!t.scope.split(/\s+/).includes(UPLOAD_SCOPE))throw Error("Permiso de publicación insuficiente.");const c=await matchingChannel(t.access_token);if(c.id!==g.channelId)throw Error("Canal incorrecto.");return {token:t.access_token,destination:{id:c.id,name:c.snippet?.title}};}
async function target(p){if(p==="youtube")return ytAuth();const c=fbConfig(),d=await graph(c,c.page,{fields:"id,name"});if(d.id!==c.page)throw Error("Página incorrecta.");return {...c,destination:{id:d.id,name:d.name}};}
async function readNative(f){if(!f?.file_id||!f.download_url)throw Error("Adjunta el video final.");let u=chatFileUrl(f.download_url),r;for(let i=0;i<4;i++){r=await fetch(u,{redirect:"manual",signal:AbortSignal.timeout(60000)});if(![301,302,303,307,308].includes(r.status))break;const loc=r.headers.get("location");await r.body?.cancel();if(!loc||i===3)throw Error("Archivo no disponible.");u=chatFileUrl(new URL(loc,u).href);}if(!r.ok||!r.body||Number(r.headers.get("content-length"))>MAX)throw Error("Archivo no disponible o mayor a 50 MB.");let n=0;const chunks=[],reader=r.body.getReader();try{for(;;){const {done,value}=await reader.read();if(done)break;n+=value.length;if(n>MAX)throw Error("Archivo mayor a 50 MB.");chunks.push(value);}}finally{await reader.cancel().catch(()=>{});}return Buffer.concat(chunks);}
function validMp4(b){if(b.length<16||b.subarray(4,8).toString()!=="ftyp")throw Error("Selecciona un MP4 válido.");}
function receipt(r){const {path,...d}=r.data;return {id:r.id,...d,...(d.state==="sending"&&Date.now()-Date.parse(d.startedAt)>300000?{state:"review_required",note:"No reintentar sin verificar plataforma."}:{})};}
async function prepare(a){
 const spec=validateSocial(a),auth=await target(spec.platform);
 if(Boolean(a.videoFile)===Boolean(a.projectId||a.fileName))throw Error("Selecciona un MP4 adjunto o proyecto y nombre de archivo exactos.");
 let b;
 if(a.videoFile)b=await readNative(a.videoFile);else{const r=await get("project",a.projectId),f=r?.data?.files?.find(f=>f.name===a.fileName);if(!f||!f.name.endsWith(".mp4"))throw Error("No se encontró ese MP4.");b=await bytes(await sign(f.path),MAX);}
 validMp4(b);const sha256=digest(b),id="social-"+digest(spec.platform+":"+auth.destination.id+":"+sha256).slice(0,50);
 const path="projects/"+id+"/approved.mp4",data={spec,destination:auth.destination,sha256,size:b.length,path,state:"prepared",preparedAt:new Date().toISOString()};
 const existing=await get("drive",id);if(existing){if(JSON.stringify(existing.data.spec)!==JSON.stringify(spec))throw Error("Este video ya tiene una preparación para esta cuenta. No se duplicará.");return receipt(existing);}
 await upload(path,b,"video/mp4");
 try{await create("drive",id,data);}catch(e){if(!await get("drive",id))throw e;}
 const saved=await get("drive",id);if(!saved||JSON.stringify(saved.data.spec)!==JSON.stringify(spec))throw Error("Preparación en conflicto.");
 return receipt(saved);
}
async function sendYT(c,s,b){
 const h={Authorization:"Bearer "+c.token};
 const init=await fetch("https://youtube.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet%2Cstatus&notifySubscribers="+s.notifySubscribers,{method:"POST",headers:{...h,"Content-Type":"application/json","X-Upload-Content-Length":String(b.length),"X-Upload-Content-Type":"video/mp4"},body:JSON.stringify({snippet:{title:s.title,description:s.description,categoryId:"24"},status:{privacyStatus:s.visibility==="scheduled"?"private":s.visibility,selfDeclaredMadeForKids:s.madeForKids,containsSyntheticMedia:s.synthetic,...(s.publishAt?{publishAt:s.publishAt}:{})}}),redirect:"error",signal:AbortSignal.timeout(20000)});
 const loc=init.headers.get("location");if(!init.ok||!validateSessionUrl(loc))throw Error("YouTube no confirmó sesión de carga.");
 const d=await checked(await fetch(loc,{method:"PUT",headers:{...h,"Content-Type":"video/mp4","Content-Length":String(b.length),"Content-Range":"bytes 0-"+(b.length-1)+"/"+b.length},body:b,redirect:"error",signal:AbortSignal.timeout(90000)}));
 if(!/^[A-Za-z0-9_-]{11}$/.test(d.id||"")||d.snippet?.channelId!==c.destination.id)throw Error("YouTube no confirmó destino.");
 return {providerId:d.id,url:"https://www.youtube.com/watch?v="+d.id,visibility:d.status?.privacyStatus,publishAt:d.status?.publishAt??null,processing:d.status?.uploadStatus};
}
async function sendFB(c,s,b,recordId){
 const started=await graph(c,c.page+"/video_reels",{upload_phase:"start"},"POST");
 if(!/^\d+$/.test(started.video_id||""))throw Error("Facebook no confirmó ID.");
 const u=new URL(started.upload_url);if(u.origin!=="https://rupload.facebook.com"||u.username||u.password||!u.pathname.startsWith("/video-upload/"))throw Error("Destino de carga inválido.");
 await recordId(started.video_id);
 const sent=await checked(await fetch(u,{method:"POST",headers:{Authorization:"OAuth "+c.token,offset:"0",file_size:String(b.length),"Content-Length":String(b.length),"Content-Type":"application/octet-stream"},body:b,redirect:"error",signal:AbortSignal.timeout(120000)}));if(sent.success!==true)throw Error("Facebook no confirmó carga.");
 const d=await graph(c,c.page+"/video_reels",{upload_phase:"finish",video_id:started.video_id,video_state:s.visibility==="scheduled"?"SCHEDULED":s.visibility==="draft"?"DRAFT":"PUBLISHED",description:s.description,title:s.title,is_ai_generated:String(s.ai),...(s.publishAt?{scheduled_publish_time:String(Math.floor(Date.parse(s.publishAt)/1000))}:{})},"POST");
 if(d.success!==true)throw Error("Facebook no confirmó publicación.");
 return {providerId:started.video_id,requestedVisibility:s.visibility,requestedPublishAt:s.publishAt,note:"Solicitud aceptada; comprobar procesamiento y programación en Meta."};
}
async function publish(a,schedule){
 if(a.confirmed!==true||!/^social-[a-f0-9]{50}$/.test(a.id||""))throw Error("Se requiere confirmación explícita e ID válido.");
 let r=await get("drive",a.id);if(!r)throw Error("Preparación no encontrada.");if(r.data.state!=="prepared")return receipt(r);
 const s=r.data.spec;validateSocial(s.publishAt?s:{...s,publishAt:undefined});const c=await target(s.platform);if(c.destination.id!==r.data.destination.id)throw Error("Destino cambiado; no se publica.");
 const claim={...r.data,state:"sending",startedAt:new Date().toISOString()};
 const claimed=await cas(r,claim);if(!claimed)throw Error("La publicación ya fue reclamada.");
 // Read exactly the version claimed by this invocation, never retry.
 r=claimed; if(r.data?.state!=="sending")throw Error("No se confirmó la reserva.");
 schedule(async()=>{try{const b=await bytes(await sign(r.data.path),MAX);if(digest(b)!==r.data.sha256)throw Error("El archivo cambió.");const recordId=async providerId=>{const next=await cas(r,{...r.data,providerId});if(!next)throw Error("No se guardó ID de Facebook.");r=next;};const result=s.platform==="youtube"?await sendYT(c,s,b):await sendFB(c,s,b,recordId);await cas(r,{...r.data,state:"accepted",result,finishedAt:new Date().toISOString()});}catch{await cas(r,{...r.data,state:"review_required",error:"Resultado no confirmado; verifica la red antes de intentar nuevamente."}).catch(()=>{});}});
 return receipt(r);
}
export async function socialCall(name,a,schedule){
 if(name==="vmv_social_prepare")return prepare(a);
 if(name==="vmv_social_publish")return publish(a,schedule);
 if(name==="vmv_social_status"){if(!/^social-[a-f0-9]{50}$/.test(a.id||""))throw Error("ID inválido.");const r=await get("drive",a.id);if(!r)throw Error("Preparación no encontrada.");return receipt(r);}
 if(!["youtube","facebook"].includes(a.platform))throw Error("Plataforma inválida.");
 if(name==="vmv_social_stats")return a.platform==="youtube"?analyticsSnapshot():readFacebookInsights();
 if(name==="vmv_social_schedule"){
  if(a.platform==="youtube"){const x=await channelStatus();return {connected:x.connected,channel:x.channel,scheduled:(x.recent||[]).filter(v=>v.privacy==="private"&&v.publishAt),coverage:"Últimos 20 videos",available:x.recentAvailable};}
  const c=fbConfig(),d=await graph(c,c.page+"/scheduled_posts",{fields:"id,message,scheduled_publish_time",limit:"100"});return {scheduled:d.data||[],hasMore:!!d.paging?.next,note:"Meta puede omitir ciertos Reels programados."};
 }
 throw Error("Herramienta desconocida.");
}
