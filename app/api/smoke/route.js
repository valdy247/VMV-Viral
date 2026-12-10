export const dynamic="force-dynamic";
export const maxDuration=30;
export async function GET(request){
 const url=new URL(request.url),key=process.env.VMV_SMOKE_TOKEN;
 if(!key||url.searchParams.get("secret")!==key)return Response.json({error:"Not found"},{status:404});
 const render=process.env.VMV_RENDER_URL,shared=process.env.VMV_VIRAL_SECRET;
 if(!render||!shared)return Response.json({error:"Missing configuration"},{status:503});
 const id=url.searchParams.get("id"),path=id&&/^[a-z0-9-]{36}$/i.test(id)?"/viral/jobs/"+id:"/viral/generate";
 try{
 const response=await fetch(render+path,{method:id?"GET":"POST",headers:{"x-vmv-viral-secret":shared,...(id?{}:{"Content-Type":"application/json"})},...(id?{}:{body:JSON.stringify({voiceId:"MFczlrjgpEos5t8Rwlto",topic:""})}),cache:"no-store",signal:AbortSignal.timeout(25000)});
 const data=await response.json();return Response.json(data,{status:response.status,headers:{"Cache-Control":"no-store"}});
 }catch(e){return Response.json({error:"Smoke test request failed",details:String(e?.message||e).slice(0,100)},{status:502});}
}
