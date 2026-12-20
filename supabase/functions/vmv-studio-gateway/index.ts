import {createClient} from "npm:@supabase/supabase-js@2.49.8";
// Same trusted server-to-server credential as dialogue, separate scoped operations.
const hash="1436fdd924c97d028aac6d18a045e539d40a3bf08df0a86cd192dcf9edddccb1";
const validId=/^(?:[a-z0-9][a-z0-9-]{0,63})$/;
const validPath=/^(projects|characters)\/[a-z0-9][a-z0-9-]{0,63}\/[a-zA-Z0-9_.-]{1,100}$/;
const reply=(d:unknown,status=200)=>Response.json(d,{status,headers:{"Cache-Control":"no-store"}});
Deno.serve(async req=>{
 const k=req.headers.get("x-vmv-dialogue-key")||"";
 if(req.method!=="POST"||! /^[A-Za-z0-9_-]{43}$/.test(k))return reply({error:"Unauthorized"},401);
 const h=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(k))),b=>b.toString(16).padStart(2,"0")).join("");
 let diff=0;for(let i=0;i<64;i++)diff|=h.charCodeAt(i)^hash.charCodeAt(i);
 if(diff)return reply({error:"Unauthorized"},401);
 try{
 const d=await req.json();
 const db=createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,{auth:{persistSession:false,autoRefreshToken:false}});
 const table=db.from("vmv_studio_records"),storage=db.storage.from("vmv-studio-private");
 if(d.action==="health")return reply({ok:true});
 if(["upload","sign"].includes(d.action)){
  if(!validPath.test(d.path)||d.path.includes(".."))return reply({error:"Invalid path"},400);
  const result=d.action==="upload"?await storage.createSignedUploadUrl(d.path,{upsert:true}):await storage.createSignedUrl(d.path,3600,{download:d.download===true});
  return result.error?reply({error:"Storage unavailable"},502):reply(result.data);
 }
 if(!["project","character","drive"].includes(d.kind))return reply({error:"Invalid kind"},400);
 if(d.action==="list"&&d.kind!=="drive"){const {data,error}=await table.select("*").eq("kind",d.kind).order("created_at",{ascending:false}).limit(50);return error?reply({error:"Database error"},502):reply(data);}
 if(!validId.test(d.id))return reply({error:"Invalid ID"},400);
 if(d.action==="get"){const {data,error}=await table.select("*").eq("id",d.id).eq("kind",d.kind).maybeSingle();return error?reply({error:"Database error"},502):reply(data);}
 if(!d.data||JSON.stringify(d.data).length>200000)return reply({error:"Invalid data"},400);
 if(d.action==="create"){const {data,error}=await table.insert({id:d.id,kind:d.kind,data:d.data}).select().single();return error?reply({error:"Record already exists or unavailable"},409):reply(data);}
 if(d.action==="cas"&&Number.isInteger(d.version)){const {data,error}=await table.update({data:d.data,version:d.version+1}).eq("id",d.id).eq("kind",d.kind).eq("version",d.version).select().maybeSingle();return error?reply({error:"Database error"},502):reply(data);}
 return reply({error:"Invalid action"},400);
 }catch{return reply({error:"Gateway unavailable"},502);}
});
