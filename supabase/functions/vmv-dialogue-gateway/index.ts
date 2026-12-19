import {createClient} from "npm:@supabase/supabase-js@2.49.8";
const expectedHash="1436fdd924c97d028aac6d18a045e539d40a3bf08df0a86cd192dcf9edddccb1";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const objectKey=/^dialogue\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.mp3$/;
const reply=(data:unknown,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"no-store"}});
async function authorized(req:Request){
 const k=req.headers.get("x-vmv-dialogue-key")??"";
 if(!/^[a-zA-Z0-9_-]{43}$/.test(k))return false;
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(k))),b=>b.toString(16).padStart(2,"0")).join("");
 let diff=0;for(let i=0;i<64;i++)diff|=hash.charCodeAt(i)^expectedHash.charCodeAt(i);
 return diff===0;
}
function allowed(path:string,method:string) {
 if(path==="rpc/admit_dialogue_audio"&&method==="POST")return true;
 if(path==="dialogue_oauth_sessions"&&method==="POST")return true;
 if(path.startsWith("dialogue_oauth_sessions?")&&["GET","DELETE"].includes(method)){
   const q=new URLSearchParams(path.split("?")[1]);const keys=[...q.keys()];
   if(keys.some(k=>!["kind","token_hash","expires_at","select","limit"].includes(k)))return false;
   if(q.has("kind")&&q.has("token_hash")&&/^eq\.(pending|code|access|refresh)$/.test(q.get("kind")??"")&&/^eq\.[a-zA-Z0-9_-]{43}$/.test(q.get("token_hash")??""))return true;
   return method==="DELETE"&&keys.length===1&&q.get("expires_at")?.startsWith("lt.");
 }
 if(path.startsWith("jobs?")&&["GET","PATCH"].includes(method)){
  const q=new URLSearchParams(path.split("?")[1]);if(q.get("video_id")!=="is.null"||q.get("data->>kind")!=="eq.dialogue_audio")return false;
  const keys=[...q.keys()];if(keys.some(k=>!["video_id","data->>kind","id","state","select","order","limit"].includes(k)))return false;
  if(q.has("id")&&!uuid.test((q.get("id")??"").replace(/^eq\./,"")))return false;
  if(method==="PATCH")return q.has("id")&&q.get("state")==="eq.working";
  return true;
 }
 return false;
}
Deno.serve(async(req)=>{
 if(req.method!=="POST"||!await authorized(req))return reply({error:"Unauthorized"},401);
 try {
  const data=await req.json();
  const url=Deno.env.get("SUPABASE_URL");
  const service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if(!url||!service)return reply({error:"Gateway not configured"},503);
  if(data.action==="health")return reply({ok:true});
  if(data.action==="db"){
   const {path,method,body}=data;
   if(typeof path!=="string"||path.length>1200||!allowed(path,method))return reply({error:"Operation not allowed"},403);
   const r=await fetch(url+"/rest/v1/"+path,{method,headers:{apikey:service,Authorization:"Bearer "+service,"Accept-Profile":"vmv_viral","Content-Profile":"vmv_viral","Content-Type":"application/json",Prefer:"return=representation"},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(15000)});
   if(!r.ok){const e=await r.json().catch(()=>({}));return reply({error:["Monthly budget unavailable","Emergency stop","Job already active"].includes(e.message)?e.message:"Database operation failed"},r.status);}
   return reply(await r.json());
  }
  if(!objectKey.test(data.key??""))return reply({error:"Invalid audio key"},400);
  const storage=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}}).storage.from("vmv-cinema-refs");
  if(data.action==="upload"){
   if(typeof data.audio!=="string"||data.audio.length>6666668)return reply({error:"Invalid audio"},400);
   const bytes=Uint8Array.from(atob(data.audio),c=>c.charCodeAt(0));if(bytes.length>5000000||bytes.length<128)return reply({error:"Invalid audio"},400);
   const result=await storage.upload(data.key,bytes,{contentType:"audio/mpeg",upsert:false});return result.error?reply({error:"Upload failed"},502):reply({ok:true});
  }
  if(data.action==="sign"){
   const signed=await storage.createSignedUrl(data.key,3600,{download:data.key.split("/").pop()});return signed.error?reply({error:"Signing failed"},502):reply({signedUrl:signed.data.signedUrl});
  }
  return reply({error:"Operation not allowed"},403);
 }catch{return reply({error:"Gateway operation failed"},500);}
});
