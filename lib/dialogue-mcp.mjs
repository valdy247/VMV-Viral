import {randomBytes,createHash,createHmac,timingSafeEqual} from "node:crypto";
import {dialogueToolDefinitions,isDialogueTool} from "./dialogue-audio.mjs";
const ROOT="https://vmv-viral.vercel.app",RESOURCE=ROOT+"/mcp/audio",SCOPE="vmv:audio",SUPPORTED_SCOPES=[SCOPE,"offline_access"],ALL_SCOPES=SCOPE+" offline_access",CALLBACK="https://chatgpt.com/connector_platform_oauth_redirect";
function requestedScope(raw){
 if(raw===undefined||raw==="")return ALL_SCOPES;
 if(typeof raw!=="string")return null;
 const parts=raw.trim().split(/\s+/);if(!parts.includes(SCOPE)||parts.some(x=>!SUPPORTED_SCOPES.includes(x)))return null;
 return SUPPORTED_SCOPES.filter(x=>parts.includes(x)).join(" ");
}
const validScope=s=>typeof s==="string"&&requestedScope(s)===s;
const URI="ui://vmv/audio-download.html";
const scheme=[{type:"oauth2",scopes:[SCOPE]}];
const widgetMeta={ui:{resourceUri:URI},"openai/outputTemplate":URI,"openai/widgetAccessible":true};
const tools=dialogueToolDefinitions.map(([name,title,description,inputSchema,readOnlyHint=false])=>({name,title,description,inputSchema:{type:"object",additionalProperties:false,...inputSchema},annotations:{readOnlyHint,destructiveHint:false,openWorldHint:false,idempotentHint:true},securitySchemes:scheme,_meta:{securitySchemes:scheme,...(["vmv_generate_dialogue","vmv_get_audio"].includes(name)?widgetMeta:{})}}));
const WIDGET=`<!doctype html><html lang="es"><meta charset="utf-8"><style>body{font:15px system-ui;color:inherit;margin:0}.card{padding:16px;border:1px solid #b7b7c444;border-radius:14px}a,button{display:inline-block;background:#6d43ed;color:white;border:0;border-radius:9px;text-decoration:none;padding:10px 14px;font:inherit;cursor:pointer}p{margin:10px 0}small{opacity:.8}</style><main class="card"><b id="title">Diálogo MultiVoice</b><p role="status" id="status">Consultando audio…</p><a id="download" target="_blank" rel="noopener noreferrer" hidden>Descargar MP3</a> <button id="refresh" hidden>Actualizar</button><p><a href="https://vmv-viral.vercel.app/audios" target="_blank" rel="noopener noreferrer">Abrir biblioteca de audios</a></p></main><script>
let current,timer,busy=false;const $=id=>document.getElementById(id);
function update(d){if(!d||!d.id)return;current=d; $("title").textContent=d.title||"Diálogo MultiVoice";$("status").textContent=d.state==="ready"?"MP3 listo"+(d.durationSeconds?" · "+d.durationSeconds.toFixed(1)+" s":""):d.state==="working"?"Generando audio…":d.step||d.state;$("download").hidden=true;if(d.audioUrl){try{const u=new URL(d.audioUrl);if(u.protocol==="https:"&&(u.hostname==="sxwxxnkjvtrscslcpudy.supabase.co"||u.hostname==="vmv-storage.vmv-valdy.workers.dev"&&u.pathname.startsWith("/media/vmv-cinema-refs/dialogue/"))){$("download").href=u.href;$("download").hidden=false;}}catch{}}$("refresh").hidden=d.state!=="working";clearTimeout(timer);if(d.state==="working")timer=setTimeout(poll,4000);}
async function poll(){if(!current?.id||busy||!window.openai?.callTool)return;busy=true;try{const r=await window.openai.callTool("vmv_get_audio",{id:current.id});update(r.structuredContent||r.result?.structuredContent||r);}catch{$("status").textContent="Consulta nuevamente en el chat o abre tu biblioteca.";}finally{busy=false;}}
$("refresh").onclick=poll;window.addEventListener("openai:set_globals",()=>update(window.openai?.toolOutput));update(window.openai?.toolOutput);
</script></html>`;
function result(data){return {structuredContent:data,content:[{type:"text",text:JSON.stringify(data)}],...(data.error?{isError:true}:{})};}
const b64=b=>Buffer.from(b).toString("base64url");
const random=()=>randomBytes(32).toString("base64url");
const hash=s=>createHash("sha256").update(s).digest("base64url");
function eq(a,b){if(typeof a!=="string"||typeof b!=="string")return false;const x=Buffer.from(a),y=Buffer.from(b);return x.length===y.length&&timingSafeEqual(x,y);}
function key(){const s=process.env.VMV_VIRAL_SECRET||"";if(s.length<32)throw Error("Bridge not configured");return createHmac("sha256",s).update("vmv-dialogue-mcp-auth-v1").digest();}
function mac(s){return createHmac("sha256",key()).update(s).digest("base64url");}
function seal(o){const p=b64(JSON.stringify(o));return p+"."+mac(p);}
function unseal(s){if(typeof s!=="string"||s.length>1500)return null;const parts=s.split(".");if(parts.length!==2||!eq(mac(parts[0]),parts[1]))return null;try{return JSON.parse(Buffer.from(parts[0],"base64url").toString("utf8"));}catch{return null;}}
function callback(s){return typeof s==="string"&&(s===CALLBACK||/^https:\/\/chatgpt\.com\/connector\/oauth\/[A-Za-z0-9_-]{1,160}$/.test(s));}
function client(id){const c=unseal(id);return c?.kind==="client"&&callback(c.redirect)&&["none","client_secret_post","client_secret_basic"].includes(c.method)?c:null;}
const clientSecret=id=>mac("client:"+id);
const rates=new Map();
function clean(){const n=Date.now();for(const [k,v] of rates)if(v.exp<=n)rates.delete(k);}
const validKey=k=>typeof k==="string"&&/^[A-Za-z0-9_-]{43}$/.test(k);
const iso=n=>new Date(n).toISOString();
function sessionQuery(kind,k){if(!["pending","code","access","refresh"].includes(kind)||!validKey(k))throw Error("Invalid session key");return "dialogue_oauth_sessions?kind=eq."+kind+"&token_hash=eq."+hash(k);}
async function saveSession(ctx,kind,k,payload,ttl){
 if(!validKey(k))throw Error("Invalid session key");
 await ctx.db("dialogue_oauth_sessions","POST",{kind,token_hash:hash(k),payload,expires_at:iso(Date.now()+ttl)});
}
async function readSession(ctx,kind,k){
 if(!validKey(k))return null;
 const rows=await ctx.db(sessionQuery(kind,k)+"&expires_at=gt."+encodeURIComponent(iso(Date.now()))+"&select=payload&limit=1");
 return rows[0]?.payload||null;
}
async function takeSession(ctx,kind,k){
 if(!validKey(k))return null;
 const rows=await ctx.db(sessionQuery(kind,k)+"&expires_at=gt."+encodeURIComponent(iso(Date.now())),"DELETE");
 return rows[0]?.payload||null;
}
async function purgeSessions(ctx){
 await ctx.db("dialogue_oauth_sessions?expires_at=lt."+encodeURIComponent(iso(Date.now())),"DELETE");
}
const cookieName=tx=>"vmv_mcp_"+hash(tx).slice(0,16);
function authorizationCookie(tx,value,maxAge){return cookieName(tx)+"="+value+"; Path=/oauth/dialogue/authorize; HttpOnly; Secure; SameSite=Lax; Max-Age="+maxAge;}

function limit(req,kind,max){clean();const ip=String(req.headers["x-forwarded-for"]||req.socket?.remoteAddress||"").split(",")[0].trim().slice(0,100);const now=Date.now();for(const k of [kind+":all",kind+":"+ip]){let r=rates.get(k);if(!r){if(rates.size>=1000)return false;r={n:0,exp:now+60000};rates.set(k,r);}if(++r.n>(k.endsWith(":all")?max*5:max))return false;}return true;}
const headers={"Cache-Control":"no-store","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer"};
function reply(res,status,data,extra={}){res.writeHead(status,{...headers,"Content-Type":"application/json; charset=utf-8",...extra});res.end(JSON.stringify(data));}
function empty(res,status,extra={}){res.writeHead(status,{...headers,...extra});res.end();}
function html(res,status,body,extra={}){res.writeHead(status,{...headers,"Content-Type":"text/html; charset=utf-8","Referrer-Policy":"same-origin","Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; form-action 'self' https://chatgpt.com; frame-ancestors 'none'; base-uri 'none'","X-Frame-Options":"DENY",...extra});res.end(body);}
function loginPage(id,message=""){return '<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Conectar VMV Audio</title><style>body{font:16px system-ui;background:#eef2ff;color:#171a32;padding:24px}main{max-width:440px;margin:8vh auto;background:white;border-radius:20px;padding:28px}input,button{box-sizing:border-box;width:100%;font:inherit;padding:13px;border-radius:10px;margin:8px 0}button{background:#5b46e8;color:white;border:0;cursor:pointer}</style><main><h1>VMV Audio</h1><p>Autoriza a ChatGPT a generar diálogos con ElevenLabs usando tu presupuesto y a descargar tus MP3 privados. No crea ni publica videos.</p><form method="post" action="/oauth/dialogue/authorize"><input type="hidden" name="transaction" value="'+id+'"><label>Token privado de VMV Viral<input type="password" name="owner_token" autocomplete="current-password" required maxlength="1024"></label><button>Autorizar conexión</button></form><p role="alert">'+message+'</p></main></html>';}
async function body(req,kind="json",max=64*1024){const chunks=[];let n=0;for await(const b of req){n+=b.length;if(n>max)throw Error("Request too large");chunks.push(b);}const s=Buffer.concat(chunks).toString("utf8");if(kind==="form")return Object.fromEntries(new URLSearchParams(s));return JSON.parse(s||"{}");}
function oauthAudit(stage){console.info("[vmv-oauth] "+stage);}
function oauthError(res,error,status=400){oauthAudit("error:"+error);return reply(res,status,{error});}
function codeForTransaction(tx){return mac("authorization-code:"+tx);}
function readCookie(req,tx){return validKey(tx)?String(req.headers.cookie||"").split(";").map(v=>v.trim()).find(v=>v.startsWith(cookieName(tx)+"="))?.split("=")[1]:null;}
function callbackURL(t,code){if(!callback(t.redirect))throw Error("Invalid registered callback");const dest=new URL(t.redirect);dest.searchParams.set("code",code);dest.searchParams.set("state",t.state);dest.searchParams.set("iss",ROOT);return dest.toString();}
function completionPage(dest){const escaped=dest.replace(/&/g,"&amp;").replace(/"/g,"&quot;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
return '<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>VMV Viral autorizado</title><style>body{font:16px system-ui;background:#f6f3ff;color:#211d32;padding:24px}main{max-width:440px;margin:8vh auto;background:white;border-radius:20px;padding:28px;border:1px solid #ded7ed}a{display:block;text-align:center;background:#6d43ed;color:white;font-weight:bold;padding:14px;border-radius:10px;text-decoration:none}p{line-height:1.6}</style><main><h1>Acceso autorizado</h1><p>VMV Viral ha validado tu acceso. Pulsa el botón para finalizar la conexión con ChatGPT en este mismo navegador.</p><a href="'+escaped+'" rel="noreferrer">Continuar a ChatGPT</a><p>Este enlace solo sirve durante cinco minutos. No vuelvas a introducir tu token.</p></main></html>';}
async function showCompletion(ctx,req,res,tx){
 const cookie=readCookie(req,tx),code=validKey(tx)?codeForTransaction(tx):null;
 const rec=code?await readSession(ctx,"code",code):null;
 if(!rec||!cookie||!eq(rec.cookieHash,hash(cookie)))return false;
 oauthAudit("callback_page_shown");
 html(res,200,completionPage(callbackURL(rec,code)),{"Referrer-Policy":"no-referrer"});return true;
}
function unauthorized(res){return reply(res,401,{error:"invalid_token"},{"WWW-Authenticate":'Bearer resource_metadata="'+ROOT+'/.well-known/oauth-protected-resource/mcp/audio", scope="'+SCOPE+'"'});}
async function issue(ctx,res,cid,scope=SCOPE){
 if(!validScope(scope))throw Error("Invalid scope");
 const token=random(),rt=random();
 await ctx.db("dialogue_oauth_sessions","POST",[
 {kind:"access",token_hash:hash(token),payload:{client:cid,scope,aud:RESOURCE},expires_at:iso(Date.now()+3600000)},
 {kind:"refresh",token_hash:hash(rt),payload:{client:cid,scope},expires_at:iso(Date.now()+30*86400000)}]);
 return reply(res,200,{access_token:token,token_type:"Bearer",expires_in:3600,refresh_token:rt,scope});
}
function tokenClient(req,d){let id=d.client_id,secret=d.client_secret;const h=String(req.headers.authorization||"");if(h.startsWith("Basic ")){try{const raw=Buffer.from(h.slice(6),"base64").toString("utf8"),n=raw.indexOf(":");if(n<0)return null;id=decodeURIComponent(raw.slice(0,n));secret=decodeURIComponent(raw.slice(n+1));}catch{return null;}}const c=client(id);if(!c)return null;if(c.method==="none"){if(secret||h)return null;}else if(!eq(secret,clientSecret(id))||(c.method==="client_secret_basic")!==h.startsWith("Basic "))return null;return {id,c};}
export function verifyOwner(secret){if(typeof secret!=="string")return false;const dedicated=process.env.VMV_AUDIO_ACCESS_TOKEN,original=process.env.VMV_ACCESS_TOKEN;return [original,dedicated].some(expected=>typeof expected==="string"&&expected.length>0&&(eq(secret,expected)||eq(secret.trim(),expected)));}
function createBridge(ctx,service){
 return async function(req,res){
  const u=new URL(req.url,"http://localhost"),p=u.pathname;
  if(!["/mcp","/oauth/register","/oauth/authorize","/oauth/token","/.well-known/oauth-authorization-server","/.well-known/oauth-protected-resource","/.well-known/oauth-protected-resource/mcp"].includes(p))return false;
  try{
   key();clean();
   if(p.startsWith("/.well-known/oauth-protected-resource")&&req.method==="GET"){reply(res,200,{resource:RESOURCE,authorization_servers:[ROOT],scopes_supported:SUPPORTED_SCOPES,bearer_methods_supported:["header"],resource_name:"VMV Audio"});return true;}
   if(p==="/.well-known/oauth-authorization-server"&&req.method==="GET"){reply(res,200,{issuer:ROOT,authorization_endpoint:ROOT+"/oauth/dialogue/authorize",token_endpoint:ROOT+"/oauth/dialogue/token",registration_endpoint:ROOT+"/oauth/dialogue/register",response_types_supported:["code"],grant_types_supported:["authorization_code","refresh_token"],token_endpoint_auth_methods_supported:["none","client_secret_post","client_secret_basic"],code_challenge_methods_supported:["S256"],authorization_response_iss_parameter_supported:true,scopes_supported:SUPPORTED_SCOPES});return true;}
   if(p==="/oauth/register"&&req.method==="POST"){
    if(!limit(req,"register",12)){oauthError(res,"temporarily_unavailable",429);return true;}
    const d=await body(req);const redirects=d.redirect_uris,method=d.token_endpoint_auth_method||"none",scope=requestedScope(d.scope);if(!scope){oauthError(res,"invalid_scope");return true;}
    if(!Array.isArray(redirects)||redirects.length!==1||!callback(redirects[0])){oauthError(res,"invalid_redirect_uri");return true;}
    if(!["none","client_secret_post","client_secret_basic"].includes(method)){oauthError(res,"invalid_client_metadata");return true;}
    const cid=seal({kind:"client",redirect:redirects[0],method,nonce:random()});
    reply(res,201,{client_id:cid,client_id_issued_at:Math.floor(Date.now()/1000),...(method==="none"?{}:{client_secret:clientSecret(cid),client_secret_expires_at:0}),redirect_uris:redirects,token_endpoint_auth_method:method,grant_types:["authorization_code","refresh_token"],response_types:["code"],scope});return true;
   }
   if(p==="/oauth/authorize"&&req.method==="GET"){
    if(u.searchParams.has("complete")){
     if(await showCompletion(ctx,req,res,u.searchParams.get("complete")))return true;
     html(res,400,"El enlace de autorización ya se utilizó o expiró. Regresa a ChatGPT para comprobar la conexión.");return true;
    }
    if(!limit(req,"authorize",20)){oauthError(res,"temporarily_unavailable",429);return true;}
    const d=Object.fromEntries(u.searchParams),c=client(d.client_id),scope=requestedScope(d.scope);
    if(!c||!eq(c.redirect,d.redirect_uri)||d.response_type!=="code"||d.code_challenge_method!=="S256"||!/^[A-Za-z0-9_-]{43}$/.test(d.code_challenge||"")||(d.resource&&d.resource!==RESOURCE)||!scope||typeof d.state!=="string"||d.state.length>1500){oauthError(res,"invalid_request");return true;}
    const tx=random(),cookie=random();
    await purgeSessions(ctx);
    await saveSession(ctx,"pending",tx,{client:d.client_id,redirect:c.redirect,state:d.state,challenge:d.code_challenge,cookieHash:hash(cookie),scope},1200000);
    oauthAudit("pending_created");html(res,200,loginPage(tx,"",scope),{"Set-Cookie":authorizationCookie(tx,cookie,1200)});return true;
   }
   if(p==="/oauth/authorize"&&req.method==="POST"){
    if(!limit(req,"login",8)){html(res,429,"Demasiados intentos. Abre la conexión de nuevo.");return true;}
    const d=await body(req,"form",8192);
    const tx=d.transaction,t=await readSession(ctx,"pending",tx);
    const cookie=readCookie(req,tx);
    const origin=req.headers.origin,site=req.headers["sec-fetch-site"];
    if(!t){
     if(await showCompletion(ctx,req,res,tx))return true;
     oauthAudit("pending_missing");html(res,400,"La sesión de autorización expiró o ya fue utilizada. Regresa a ChatGPT para comprobar la conexión.");return true;
    }
    if(!cookie||!eq(t.cookieHash,hash(cookie))){html(res,400,"No se recibió la cookie de seguridad. Abre la conexión desde ChatGPT en el mismo navegador y permite las cookies de este sitio.");return true;}
    if((origin&&origin!=="null"&&origin!==ROOT)||site==="cross-site"||site==="same-site"){html(res,403,"Origen de autorización no permitido. Inicia una conexión nueva desde ChatGPT.");return true;}
    const ok=verifyOwner(d.owner_token);if(!ok){html(res,401,loginPage(tx,"No se pudo verificar el acceso. Comprueba tu token.",t.scope||SCOPE));return true;}
    const claimed=await takeSession(ctx,"pending",tx);
    if(!claimed){if(await showCompletion(ctx,req,res,tx))return true;html(res,409,"La autorización ya se completó en otra ventana o expiró. Regresa a ChatGPT.");return true;}
    const code=codeForTransaction(tx);await saveSession(ctx,"code",code,{client:claimed.client,redirect:claimed.redirect,challenge:claimed.challenge,state:claimed.state,cookieHash:claimed.cookieHash,scope:claimed.scope||SCOPE},300000);
    oauthAudit("code_issued");empty(res,303,{Location:ROOT+"/oauth/dialogue/authorize?complete="+encodeURIComponent(tx)});return true;
   }
   if(p==="/oauth/token"&&req.method==="POST"){
    if(!limit(req,"token",30)){oauthError(res,"temporarily_unavailable",429);return true;}
    const d=await body(req,"form",16000),cc=tokenClient(req,d);oauthAudit("token_request");if(!cc){oauthError(res,"invalid_client",401);return true;}if(d.resource&&d.resource!==RESOURCE){oauthError(res,"invalid_target");return true;}
    if(d.grant_type==="authorization_code"){
     const c=await readSession(ctx,"code",d.code);
     if(!c||!eq(c.client,cc.id)||!eq(c.redirect,d.redirect_uri)||!/^[A-Za-z0-9._~-]{43,128}$/.test(d.code_verifier||"")||!eq(c.challenge,hash(d.code_verifier))){oauthAudit(!c?"code_missing":!eq(c.client,cc.id)?"client_mismatch":!eq(c.redirect,d.redirect_uri)?"redirect_mismatch":"pkce_mismatch");oauthError(res,"invalid_grant");return true;}
     if(!await takeSession(ctx,"code",d.code)){oauthError(res,"invalid_grant");return true;}await issue(ctx,res,cc.id,c.scope||SCOPE);oauthAudit("code_exchanged");return true;
    }
    if(d.grant_type==="refresh_token"){
     const r=await readSession(ctx,"refresh",d.refresh_token);if(!r||!eq(r.client,cc.id)){oauthError(res,"invalid_grant");return true;}if(!await takeSession(ctx,"refresh",d.refresh_token)){oauthError(res,"invalid_grant");return true;}await issue(ctx,res,cc.id,r.scope||SCOPE);return true;
    }
    oauthError(res,"unsupported_grant_type");return true;
   }
   if(p!=="/mcp"){empty(res,405,{Allow:"GET, POST"});return true;}
   if(req.headers.origin&&!["https://chatgpt.com",ROOT].includes(req.headers.origin)){reply(res,403,{error:"Origin not allowed"});return true;}
   const bearer=String(req.headers.authorization||"").match(/^Bearer ([A-Za-z0-9_-]{43})$/)?.[1],session=await readSession(ctx,"access",bearer);
   if(!session||session.aud!==RESOURCE||!validScope(session.scope)){unauthorized(res);return true;}
   if(req.method!=="POST"){empty(res,405,{Allow:"POST"});return true;}
   const d=await body(req),id=d.id;
   if(d.jsonrpc!=="2.0"||typeof d.method!=="string"||Array.isArray(d)){reply(res,400,{jsonrpc:"2.0",id:null,error:{code:-32600,message:"Invalid Request"}});return true;}
   if(id===undefined){empty(res,202);return true;}
   let out;
   if(d.method==="initialize"){const supported=["2025-03-26","2025-06-18","2025-11-25"];out={protocolVersion:supported.includes(d.params?.protocolVersion)?d.params.protocolVersion:"2025-11-25",capabilities:{tools:{listChanged:false},resources:{listChanged:false}},serverInfo:{name:"vmv-dialogue-audio",version:"1.0.0"},instructions:"Genera diálogo MultiVoice únicamente tras petición explícita. Nunca repite generaciones con otro ID tras resultado ambiguo. No crea ni publica videos. Devuelve enlace de descarga y consulta vmv_get_audio hasta listo."};}
   else if(d.method==="ping")out={};
   else if(d.method==="tools/list")out={tools};
   else if(d.method==="resources/list")out={resources:[{uri:URI,name:"Descargar MP3",mimeType:"text/html;profile=mcp-app"}]};
   else if(d.method==="resources/templates/list")out={resourceTemplates:[]};
   else if(d.method==="resources/read"&&d.params?.uri===URI)out={contents:[{uri:URI,mimeType:"text/html;profile=mcp-app",text:WIDGET,_meta:{ui:{prefersBorder:true,csp:{connectDomains:[],resourceDomains:[],redirectDomains:[ROOT,"https://sxwxxnkjvtrscslcpudy.supabase.co","https://vmv-storage.vmv-valdy.workers.dev"]}},"openai/widgetCSP":{connect_domains:[],resource_domains:[],redirect_domains:[ROOT,"https://sxwxxnkjvtrscslcpudy.supabase.co","https://vmv-storage.vmv-valdy.workers.dev"]},"openai/widgetDescription":"Estado y descarga del diálogo MP3 privado."}}]};
   else if(d.method==="tools/call"){if(!isDialogueTool(d.params?.name))out=result({error:"Herramienta desconocida."});else out=result(await service(d.params.name,d.params.arguments??{},ctx));}
   else {reply(res,200,{jsonrpc:"2.0",id,error:{code:-32601,message:"Method not found"}});return true;}
   reply(res,200,{jsonrpc:"2.0",id,result:out});return true;
  }catch{if(!res.headersSent)reply(res,503,{error:"VMV Audio MCP no disponible"});else res.end();return true;}
 };
}
export async function handleMcp(request,internalPath,ctx,service){
 const url=new URL(request.url);const req={method:request.method,url:internalPath+url.search,headers:Object.fromEntries(request.headers),async *[Symbol.asyncIterator](){if(request.body){for await(const chunk of request.body)yield Buffer.from(chunk);}}};
 let status=500,headers={},payload=null;
 const res={headersSent:false,writeHead(s,h){status=s;headers=h;this.headersSent=true;},end(s){payload=s??null;}};
 const handled=await createBridge(ctx,service)(req,res);
 if(!handled)return new Response("Not found",{status:404});
 return new Response(payload,{status,headers});
}

