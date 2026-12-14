import test from "node:test";
import assert from "node:assert/strict";
import {makePair,blindManifest,instructionsForArm,evaluateTrial,TRIAL} from "../lib/influencer-experiment.mjs";
const make=i=>makePair({pairId:"pair-"+i,genre:"comedia",style:"cartoon-2d",duration:15,random:()=>0.8});
test("matched briefs, separate identities and blind reviewer manifest",()=>{
 const p=make(1);assert.deepEqual(p.arms[0].brief,p.arms[1].brief);assert.notEqual(p.arms[0].creatorId,p.arms[1].creatorId);
 const manifest=JSON.stringify(blindManifest(p));assert.ok(!manifest.includes("incentive")&&!manifest.includes("control")&&!manifest.includes("creatorId"));
 assert.notEqual(instructionsForArm("control"),instructionsForArm("incentive"));
});
test("paired human votes only; duplicate updates replace rather than inflate",()=>{
 const pairs=Array.from({length:TRIAL.pairs},(_,i)=>make(i));
 const ratings=pairs.flatMap(p=>p.arms.flatMap(a=>["r1","r2","r3"].map(reviewerId=>({blindId:a.blindId,reviewerId,source:"human",rating:a.arm==="incentive"?1:0}))));
 const bots=Array.from({length:1000},(_,i)=>({blindId:pairs[0].arms[0].blindId,reviewerId:"bot"+i,source:"synthetic",rating:-1}));
 const result=evaluateTrial({pairs,ratings:[...ratings,...bots,...ratings]});
 assert.equal(result.eligiblePairs,10);assert.equal(result.matchedRatings,30);assert.equal(result.meanDelta,1);assert.equal(result.status,"pilot-complete");
 assert.equal(evaluateTrial({pairs,ratings:bots}).status,"insufficient-data");
});
