// First matched-pair pilot: script generation only; never publishes or invokes a media provider.
import {makePair,blindManifest,TRIAL} from "./influencer-experiment.mjs";
import {directVideo} from "./influencer-director.mjs";
export async function runFirstPair({pairId,apiKey,ledger,fetchImpl=fetch,random=Math.random,savePrivateResult,capabilities,availableStyles}){
 if(!apiKey||!ledger?.reserve||!ledger?.settle||typeof savePrivateResult!=="function")throw Error("Private trial configuration required");
 if(!Array.isArray(capabilities)||!capabilities.length||!availableStyles?.includes("cartoon-2d"))throw Error("Verified cartoon scene capabilities required");
 const pair=makePair({pairId,genre:"comedia",style:"cartoon-2d",duration:15,random});
 const results=[];
 for(const arm of pair.arms){
  // Cap actual reservations, including ambiguous failed calls; global ledger enforces persisted limit.
  let reserved=0;
  const scopedLedger={
   async reserve(args){if(reserved+args.amountMicros>TRIAL.maxMicrosPerArm)return {granted:false};const result=await ledger.reserve(args);if(result?.granted)reserved+=args.amountMicros;return result;},
   settle:args=>ledger.settle(args)
  };
  try{
   const result=await directVideo({requestId:"trial:"+pairId+":"+arm.arm,apiKey,ledger:scopedLedger,fetchImpl,trialAssignment:arm,availableStyles:["cartoon-2d"],capabilities,videos:[],feedback:[],assets:[],spentMicros:1000000,random});
   if(result.plan.newImages.length!==0)throw Error("Pilot must reuse local visual resources");
   results.push({blindId:arm.blindId,status:"script-ready",plan:result.plan,costMicros:result.costMicros,engineExperiments:result.engineExperiments});
  }catch{results.push({blindId:arm.blindId,status:"failed-or-rejected"});}
 }
 await savePrivateResult({pair,results});
 return {trialId:pair.trialId,pairId,manifest:blindManifest(pair),results:results.map(({blindId,status,plan})=>({blindId,status,script:plan?{title:plan.title,hook:plan.hook,dialogue:plan.dialogue}:null})),rendered:false,published:false};
}
