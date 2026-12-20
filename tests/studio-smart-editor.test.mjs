import {test} from "node:test";
import assert from "node:assert/strict";
import {validateSmartPlan,planSmartEdit,reviewSmartEdit,SMART_EDIT_MODEL} from "../lib/studio-smart-editor.mjs";
import {ffmpegFilter} from "../lib/studio-editor.mjs";
const turns=[{index:0,speaker:"luna",text:"Hola",start:0,end:3.36},{index:1,speaker:"leo",text:"Hola",start:3.36,end:5.68},{index:2,speaker:"luna",text:"Mira",start:5.68,end:8.4},{index:3,speaker:"leo",text:"No",start:8.4,end:10.945}];
const clip=(kind,start,end,targetSeconds,visibleSpeaker)=>({kind,sourceStart:start,sourceEnd:end,targetSeconds,visibleSpeaker,confidence:.9,reason:"Visual"});
const analysis={turns:[
 {index:0,speaker:"luna",clips:[clip("speaking",0,6.3,3.36,"luna")]},
 {index:1,speaker:"leo",clips:[clip("speaking",6.5,8.5,2.32,"leo")]},
 {index:2,speaker:"luna",clips:[clip("speaking",8.5,10.6,2.1,"luna"),clip("insert",12,12.62,.62,"none")]},
 {index:3,speaker:"leo",clips:[clip("insert",12.62,13.52,.9,"none"),clip("speaking",13.85,15,1.645,"leo")]}
]};
test("smart plan allows verified quick speaking shots and cutaways on the previous El cajero timings",()=>{
 const p=validateSmartPlan(turns,analysis,15,10.945);assert.equal(p.outputDuration,11.295);assert.equal(p.segments.length,6);assert.equal(p.segments[0].ratio,.533);assert.ok(p.speakingCoverage>.8);assert.match(ffmpegFilter(p),/trim=end_frame=/);
});
test("reject wrong visible speaker, low confidence, reused speaking footage, non-covering plan",()=>{
 for(const mutate of [
  a=>a.turns[0].clips[0].visibleSpeaker="leo",
  a=>a.turns[0].clips[0].confidence=.1,
  a=>{a.turns[1].clips[0].sourceStart=4;a.turns[1].clips[0].sourceEnd=6;},
  a=>a.turns[1].clips[0].targetSeconds=.2
 ]){const a=structuredClone(analysis);mutate(a);assert.throws(()=>validateSmartPlan(turns,a,15,10.945));}
});
test("smart planner uses OpenAI structured output and sampled source frames",async()=>{
 const extract=async()=>[{image:Buffer.from("jpeg"),start:0}];
 const result=await planSmartEdit(Buffer.from("video"),turns,10.945,{extract,generate:async opt=>{assert.equal(opt.model,SMART_EDIT_MODEL);assert.equal(opt.maxRetries,0);assert.ok(opt.output);assert.ok(opt.messages[0].content.some(x=>x.type==="image"));return {output:analysis};}});
 assert.deepEqual(result,analysis);
 const review=await reviewSmartEdit(Buffer.from("video"),turns,11.295,{extract,generate:async opt=>{assert.ok(opt.output);return {output:{passed:true,issues:[],summary:"Sample only"}};}});
 assert.equal(review.passed,true);
});
