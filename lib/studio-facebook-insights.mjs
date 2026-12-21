// Owner-authorized, read-only Facebook Reel analytics. Never sends or schedules media.
const safeId=s=>typeof s==="string"&&/^\d+$/.test(s);
export async function readFacebookInsights({limit=20}={},deps={}){
 if(!Number.isInteger(limit)||limit<1||limit>20)throw Error("El límite de Reels debe estar entre 1 y 20");
 const env=deps.env||process.env,fetcher=deps.fetcher||fetch;
 const token=env.FACEBOOK_PAGE_ACCESS_TOKEN,page=env.FACEBOOK_PAGE_ID,version=env.FACEBOOK_API_VERSION||"v27.0";
 if(!token||!safeId(page)||!/^v\d+\.\d+$/.test(version))throw Error("Facebook no configurado");
 async function graph(path,params={}){
  const url=new URL("https://graph.facebook.com/"+version+"/"+path);
  for(const [k,v] of Object.entries(params))url.searchParams.set(k,String(v));
  const r=await fetcher(url,{method:"GET",headers:{Authorization:"Bearer "+token},signal:AbortSignal.timeout(8000),redirect:"error"});
  const d=await r.json();
  if(!r.ok||d.error)throw Error("Facebook rechazó la consulta ("+String(d.error?.code||r.status).replace(/[^0-9]/g,"").slice(0,8)+")");
  return d;
 }
 const [profile,listing]=await Promise.all([graph(page,{fields:"id,name"}),graph(page+"/video_reels",{fields:"id,description,created_time,permalink_url",limit})]);
 let audience={};try{const a=await graph(page,{fields:"followers_count,fan_count"});audience={followers:a.followers_count??null,fans:a.fan_count??null};}catch{audience={followers:null,fans:null};}
 const entries=(Array.isArray(listing.data)?listing.data:[]).filter(v=>safeId(v.id)).slice(0,limit);
 // Keep the same metric endpoint as the existing VMV Facebook dashboard.
 const reels=await Promise.all(entries.map(async v=>{
  const item={id:v.id,description:typeof v.description==="string"?v.description.slice(0,1500):null,created_time:v.created_time||null,permalink_url:typeof v.permalink_url==="string"&&/^https:\/\/(?:www\.|m\.|web\.)?facebook\.com\//i.test(v.permalink_url)?v.permalink_url:null};
  try{
   const d=await graph(v.id+"/video_insights");
   const metrics=Object.fromEntries((Array.isArray(d.data)?d.data:[]).filter(m=>typeof m.name==="string"&&/^[a-zA-Z0-9_]{1,100}$/.test(m.name)).slice(0,100).map(m=>[m.name,m.values?.[0]?.value??null]));
   return {...item,metrics,metricStatus:Object.keys(metrics).length?"available":"empty"};
  }catch(e){return {...item,metrics:null,metricStatus:"unavailable",metricError:/^Facebook rechazó la consulta \(\d+\)$/.test(e.message)?e.message:"No se pudieron consultar las métricas"};}
 }));
 return {profile:{id:profile.id,name:profile.name,...audience},reels,hasMore:Boolean(listing.paging?.next),retrievedAt:new Date().toISOString(),coverage:{listed:reels.length,withMetrics:reels.filter(v=>v.metricStatus==="available").length},scope:"Latest organic Facebook Reels; raw Meta metric names and units; missing metrics are not zero; no publishing or scheduling."};
}

