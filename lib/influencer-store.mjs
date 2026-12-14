// Server-only persistence for VMV Influencer. Never import from a client component.
export function createInfluencerStore({url=process.env.VMV_INFLUENCER_SUPABASE_URL,key=process.env.VMV_INFLUENCER_SUPABASE_SERVICE_KEY,fetchImpl=fetch}={}){
 if(typeof window!=="undefined")throw Error("Server only");
 if(!url||!key)throw Error("Influencer storage not configured");
 const origin=new URL(url);
 if(origin.protocol!=="https:"||origin.username||origin.password||origin.search||origin.hash||origin.pathname!=="/"||!origin.hostname.endsWith(".supabase.co"))throw Error("Invalid storage URL");
 async function request(path,{method="GET",body,prefer}={}){
  const headers={apikey:key,"content-type":"application/json"};
  // Legacy service-role JWT and current sb_secret credentials use different authorization.
  if(!key.startsWith("sb_secret_"))headers.authorization="Bearer "+key;
  if(prefer)headers.prefer=prefer;
  const r=await fetchImpl(origin.origin+"/rest/v1/"+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body),cache:"no-store",redirect:"error",signal:AbortSignal.timeout(15000)});
  if(!r.ok)throw Error("Influencer database request failed: "+r.status);
  if(r.status===204)return null;
  return r.json();
 }
 return {
  reserve:({id,amountMicros,capMicros})=>request("rpc/vmv_influencer_reserve",{method:"POST",body:{p_id:id,p_amount:amountMicros,p_cap:capMicros}}),
  settle:({id,actualMicros})=>request("rpc/vmv_influencer_settle",{method:"POST",body:{p_id:id,p_actual:actualMicros}}),
  async feedbackForLearning(limit=200){
   if(!Number.isSafeInteger(limit)||limit<1||limit>500)throw Error("Invalid feedback limit");
   const rows=await request("vmv_influencer_feedback?select=video_id,reviewer_id,rating,comment,aspects,updated_at&order=updated_at.desc&limit="+limit);
   return rows.reverse().map(r=>({videoId:r.video_id,reviewerId:r.reviewer_id,rating:r.rating,comment:r.comment,aspects:r.aspects,updatedAt:r.updated_at}));
  },
  async approvedAssets(){
   const rows=await request("vmv_influencer_assets?status=eq.approved&select=id,kind,description,version,manifest&order=created_at.desc&limit=60");
   return rows;
  },
  async reviewedVideos(){
   const rows=await request("vmv_influencer_runs?state=eq.ready&video_id=not.is.null&select=video_id,genre,style,duration,plan&order=slot_at.desc&limit=200");
   return rows.reverse().map(r=>({id:r.video_id,genre:r.genre,style:r.style,duration:r.duration,topic:r.plan?.title||""}));
  },
  async feedbackForVideo({videoId,reviewerId}){
   if(!/^[a-zA-Z0-9_-]{1,200}$/.test(videoId)||!/^[a-f0-9]{32}$/.test(reviewerId))throw Error("Invalid feedback identity");
   const rows=await request("vmv_influencer_runs?state=eq.ready&select=video_id&video_id=eq."+encodeURIComponent(videoId)+"&limit=1");
   if(rows.length!==1)return {eligible:false};
   const own=await request("vmv_influencer_feedback?select=rating,comment,aspects&video_id=eq."+encodeURIComponent(videoId)+"&reviewer_id=eq."+reviewerId+"&limit=1");
   return {eligible:true,feedback:own[0]??{rating:0,comment:"",aspects:{}}};
  },
  async saveFeedback({videoId,reviewerId,rating=0,comment="",aspects={}}){
   // The caller must derive reviewerId from a verified team session, never a submitted body.
   if(typeof videoId!=="string"||!videoId||videoId.length>200||typeof reviewerId!=="string"||!reviewerId||reviewerId.length>128||![-1,0,1].includes(rating)||typeof comment!=="string"||comment.length>2000||!aspects||Array.isArray(aspects)||typeof aspects!=="object")throw Error("Invalid feedback");
   const allowed=new Set(["hook","script","humor","ending","voice","characters","movement","visuals","pacing"]);
   if(Object.entries(aspects).some(([k,v])=>!allowed.has(k)||!Number.isFinite(v)||v< -1||v>1))throw Error("Invalid feedback aspect");
   const rows=await request("vmv_influencer_runs?state=eq.ready&select=video_id&video_id=eq."+encodeURIComponent(videoId)+"&limit=1");
   if(rows.length!==1)throw Error("Unknown influencer video");
   return request("vmv_influencer_feedback?on_conflict=video_id,reviewer_id",{method:"POST",prefer:"resolution=merge-duplicates,return=minimal",body:{video_id:videoId,reviewer_id:reviewerId,rating,comment,aspects,updated_at:new Date().toISOString()}});
  }
 };
}
