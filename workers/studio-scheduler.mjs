// Recovery driver: finds only previously authorized projects, never creates a project.
const SQL="SELECT id FROM vmv_studio_records WHERE kind='project' AND json_extract(data,'$.phase') IN ('audio','image-start','image-wait','video-start','video-wait','drive','auto-plan','auto-image','auto-video-start','auto-video-wait','auto-assemble','edit-analyze','edit-validate','edit-repair','edit-failure-report','edit-render','edit-review','edit-outro','edit-report','edit-drive','trial-start','trial-wait','trial-drive') AND COALESCE(CAST(json_extract(data,'$.busyUntil') AS INTEGER),0)<=? ORDER BY created_at,id LIMIT 50";
export async function tick(env,at=Date.now()){
 const {results}=await env.DB.prepare(SQL).bind(at).all();
 if(!results?.length)return {pending:0};
 // Rotate between jobs; one dispatch per minute avoids overwhelming paid providers.
 const selected=results[Math.floor(at/60000)%results.length];
 const r=await fetch("https://vmv-viral.vercel.app/api/studio/tick",{method:"POST",headers:{"content-type":"application/json",authorization:"Bearer "+env.SCHEDULER_TOKEN},body:JSON.stringify({id:selected.id}),signal:AbortSignal.timeout(20000)});
 if(!r.ok)throw Error("Studio scheduler HTTP "+r.status);
 return {pending:results.length,accepted:r.status===202};
}
export default {async scheduled(event,env){console.log("Studio recovery",await tick(env,event.scheduledTime));},fetch(){return new Response("Not found",{status:404});}};
