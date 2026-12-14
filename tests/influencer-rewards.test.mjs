import test from "node:test";
import assert from "node:assert/strict";
import {scoreVideo,rankCreators} from "../lib/influencer-rewards.mjs";
const row=(reviewerId,rating)=>({videoId:"v",reviewerId,rating});
test("synthetic votes cannot earn coins or unlock paid tools",()=>{
 const s=scoreVideo({videoId:"v",syntheticFeedback:Array.from({length:1000},(_,i)=>row("bot"+i,1))});
 assert.equal(s.coins,0);assert.equal(s.eligible,false);assert.equal(s.paidToolAuthorized,false);
});
test("updated human reviews replace old votes and small samples earn nothing",()=>{
 assert.equal(scoreVideo({videoId:"v",humanFeedback:[row("a",1),row("a",-1),row("b",1)]}).coins,0);
 const s=scoreVideo({videoId:"v",humanFeedback:[row("a",1),row("b",1),row("c",1)]});
 assert.equal(s.coins,50);assert.equal(s.humanReviewers,3);assert.equal(s.paidToolAuthorized,false);
});
test("rankings require comparable sample sizes",()=>{
 const creators=[{id:"a",name:"A"},{id:"b",name:"B"}];
 const scores=[...Array.from({length:10},()=>({creatorId:"a",eligible:true,quality:0.3})),...Array.from({length:3},()=>({creatorId:"b",eligible:true,quality:0.8}))];
 const r=rankCreators(creators,scores);assert.equal(r.sampleSize,3);assert.equal(r.ranking[0].id,"b");
 assert.deepEqual(rankCreators(creators,scores.slice(0,2)).ranking,[]);
});
