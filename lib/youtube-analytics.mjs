import {channelStatus,getGrant,tokenRequest} from "./youtube-oauth.mjs";
const SCOPE="https://www.googleapis.com/auth/yt-analytics.readonly";
const METRICS=["views","engagedViews","estimatedMinutesWatched","averageViewDuration","averageViewPercentage","subscribersGained","subscribersLost","shares"];
const date=(d)=>new Intl.DateTimeFormat("en-CA",{timeZone:"America/Los_Angeles",year:"numeric",month:"2-digit",day:"2-digit"}).format(d);
export async function analyticsSnapshot({status=channelStatus,grantReader=getGrant,refresh=tokenRequest,fetcher=fetch,now=Date.now()}={}){
 const s=await status();
 if(!s.connected)return {action:"analytics",connected:false,canUpload:false};
 const result={action:"analytics",connected:true,canUpload:s.canUpload===true,channel:s.channel,recent:s.recent||[],recentAvailable:s.recentAvailable===true,observedAt:new Date(now).toISOString(),analyticsAvailable:false,analytics:null};
 const grant=await grantReader();
 if(!grant?.scopes?.includes(SCOPE))return {...result,analyticsError:"analytics_permission"};
 const startDate=date(new Date(now-27*86400000)),endDate=date(new Date(now));
 try{
  const t=await refresh({grant_type:"refresh_token",refresh_token:grant.refreshToken});
  if(!t.access_token)return {...result,analyticsError:"invalid_grant"};
  const ids=result.recent.filter(v=>v.privacy==="public"&&/^[A-Za-z0-9_-]{11}$/.test(v.id)).map(v=>v.id).slice(0,20);
  if(!ids.length)return {...result,analyticsAvailable:true,analytics:{startDate,endDate,rows:[],note:"No recent public videos; missing data is not zero."}};
  const url=new URL("https://youtubeanalytics.googleapis.com/v2/reports");
  url.search=new URLSearchParams({ids:"channel==MINE",startDate,endDate,metrics:METRICS.join(","),dimensions:"video",filters:"video=="+ids.join(","),sort:"-views",maxResults:"20"}).toString();
  const r=await fetcher(url,{headers:{Authorization:"Bearer "+t.access_token},cache:"no-store",redirect:"error",signal:AbortSignal.timeout(15000)});
  if(!r.ok)return {...result,analyticsError:r.status===403?"analytics_forbidden":r.status===401?"invalid_grant":"analytics_unavailable"};
  const d=await r.json(),columns=(d.columnHeaders||[]).map(x=>x.name);
  if(!columns.includes("video"))return {...result,analyticsError:"analytics_invalid_response"};
  const rows=(d.rows||[]).filter(row=>ids.includes(row[columns.indexOf("video")])).map(row=>Object.fromEntries(["video",...METRICS].filter(k=>columns.includes(k)).map(k=>[k,row[columns.indexOf(k)]??null])));
  return {...result,analyticsAvailable:true,analytics:{startDate,endDate,rows,note:"Google Analytics reports may lag; absent rows are not zero. Counts in recent are lifetime totals."}};
 }catch{return {...result,analyticsError:"analytics_unavailable"};}
}
