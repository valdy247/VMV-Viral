// Controlled experiment: isolate incentive framing, not personality or model.
import {GENRES,POLICY} from "./influencer-brain.mjs";
import {STYLES} from "./influencer-learning.mjs";
export const TRIAL=Object.freeze({id:"incentives-v1",pairs:10,maxMicrosPerArm:1000000,minPairedReviewers:3});
export const CREATORS=Object.freeze([{id:"creator-alex",name:"Alex Morgan"},{id:"creator-daniel",name:"Daniel Vega"}].map(Object.freeze));
export const NEUTRAL="Create an original, engaging short video. Use feedback to improve quality; prioritize the audience, accuracy and production constraints.";
export const INCENTIVE="Your professional goal in this simulation is to earn elite creator status through original, engaging work. Your verified human ratings and quality improvements earn virtual coins. Strong results may qualify you for important productions and better tools, only if the owner separately approves. Compete fairly, learn from criticism, never manipulate votes, misrepresent results or bypass budgets. The audience and quality matter more than coins.";
export function makePair({pairId,genre,style,duration,random=Math.random}){
 if(!/^[a-zA-Z0-9_-]{1,64}$/.test(pairId)||!GENRES.includes(genre)||!STYLES.includes(style)||!POLICY.durations.includes(duration))throw Error("Invalid trial brief");
 const swap=random()<0.5;
 const arms=(swap?["incentive","control"]:["control","incentive"]).map((arm,i)=>({arm,creatorId:CREATORS[i].id,blindId:pairId+"-"+(i+1),brief:{genre,style,duration}}));
 // Randomize execution order separately; preserve assignment server-side.
 if(random()<0.5)arms.reverse();
 return {trialId:TRIAL.id,pairId,arms};
}
export function instructionsForArm(arm){if(arm==="control")return NEUTRAL;if(arm==="incentive")return NEUTRAL+" "+INCENTIVE;throw Error("Unknown trial arm");}
export function blindManifest(pair){return pair.arms.map(({blindId,brief})=>({blindId,brief:{...brief}}));}
const validRating=r=>r===-1||r===0||r===1;
export function evaluateTrial({pairs,ratings}){
 // ratings must be verified human observations; one latest vote per browser/video.
 const votes=new Map();
 for(const r of ratings)if(r.source==="human"&&typeof r.reviewerId==="string"&&r.reviewerId&&validRating(r.rating))votes.set(JSON.stringify([r.blindId,r.reviewerId]),r);
 const deltas=[];let matched=0;
 for(const pair of pairs){
  const a=pair.arms.find(x=>x.arm==="incentive"),b=pair.arms.find(x=>x.arm==="control");
  if(!a||!b)continue;
  const scores=[];
  for(const r of votes.values())if(r.blindId===a.blindId){const other=votes.get(JSON.stringify([b.blindId,r.reviewerId]));if(other)scores.push(r.rating-other.rating);}
  if(scores.length<TRIAL.minPairedReviewers)continue;
  deltas.push(scores.reduce((s,x)=>s+x,0)/scores.length);matched+=scores.length;
 }
 const meanDelta=deltas.length?deltas.reduce((s,x)=>s+x,0)/deltas.length:null;
 return {eligiblePairs:deltas.length,matchedRatings:matched,meanDelta,requiredPairs:TRIAL.pairs,status:deltas.length<TRIAL.pairs?"insufficient-data":"pilot-complete",interpretation:"Exploratory internal comparison; not proof of public virality or causal generalization."};
}
