// Virtual rewards are an internal signal, not money, public engagement or spending authority.
export const REWARD_POLICY=Object.freeze({version:1,minHumanReviewers:3,shrinkage:3,syntheticWeight:0,paidToolsRequireOwner:true});
const axes=["hook","script","humor","ending","voice","characters","movement","visuals","pacing"];
const mean=a=>a.length?a.reduce((s,x)=>s+x,0)/a.length:0;
const valid=x=>Number.isFinite(x)&&x>=-1&&x<=1;
// Supply trusted server-side human feedback only, ordered by update time.
// A browser identity is provisional, not a verified distinct human.
export function scoreVideo({videoId,humanFeedback=[],syntheticFeedback=[]}){
 const latest=new Map();
 for(const row of humanFeedback)if(row.videoId===videoId&&typeof row.reviewerId==="string"&&row.reviewerId)latest.set(row.reviewerId,row);
 const signals=[];
 for(const row of latest.values()){
  const parts=[];
  if(row.rating===1||row.rating===-1)parts.push(row.rating);
  const aspects=axes.flatMap(k=>valid(row.aspects?.[k])?[row.aspects[k]]:[]);
  if(aspects.length)parts.push(mean(aspects));
  if(parts.length)signals.push(mean(parts));
 }
 const n=signals.length, quality=signals.reduce((s,x)=>s+x,0)/(n+REWARD_POLICY.shrinkage);
 // A fixed per-video score, not a cumulative raw like count.
 const coins=n>=REWARD_POLICY.minHumanReviewers?Math.round(100*quality):0;
 return {videoId,humanReviewers:n,quality,coins,eligible:n>=REWARD_POLICY.minHumanReviewers,syntheticReviewCount:syntheticFeedback.filter(r=>r.videoId===videoId).length,paidToolAuthorized:false};
}
export function rankCreators(creators,videoScores){
 // Compare the same number of eligible videos per creator, rather than rewarding volume.
 const groups=creators.map(c=>({id:c.id,name:c.name,scores:videoScores.filter(v=>v.creatorId===c.id&&v.eligible)}));
 const sampleSize=groups.length?Math.min(20,...groups.map(g=>g.scores.length)):0;
 return {sampleSize,ranking:sampleSize<3?[]:groups.map(g=>({id:g.id,name:g.name,score:mean(g.scores.slice(-sampleSize).map(v=>v.quality)),videos:sampleSize})).sort((a,b)=>b.score-a.score)};
}
