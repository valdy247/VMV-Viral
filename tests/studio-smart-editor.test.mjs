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
test("duration fit repairs numeric timing without changing speaker or source footage",async()=>{
 const {diagnoseSmartPlan}=await import("../lib/studio-smart-editor.mjs");
 const a=structuredClone(analysis);a.turns[2].clips[0].targetSeconds=2.4;a.turns[2].clips[1].targetSeconds=.32;
 const r=diagnoseSmartPlan(turns,a,15,10.945);
 assert.ok(r.plan);assert.equal(r.analysis.turns[2].clips[0].sourceStart,a.turns[2].clips[0].sourceStart);
 assert.equal(r.analysis.turns[2].clips[1].visibleSpeaker,"none");
});
test("repair pinpoints only invalid turn and preserves original analysis",async()=>{
 const {diagnoseSmartPlan,repairSmartTurn,MAX_EDIT_REPAIRS}=await import("../lib/studio-smart-editor.mjs");
 const a=structuredClone(analysis);a.turns[3].clips[1].confidence=.2;const r=diagnoseSmartPlan(turns,a,15,10.945);
 assert.equal(r.issue.turnIndex,3);assert.match(r.issue.message,/confianza/);assert.equal(MAX_EDIT_REPAIRS,2);
 const replaced=await repairSmartTurn(Buffer.from("video"),turns,r.analysis,r.issue,{extract:async()=>[{image:Buffer.from("x"),start:0}],generate:async opts=>{assert.equal(opts.maxRetries,0);return {output:analysis.turns[3]};}});
 assert.deepEqual(replaced.turns.slice(0,3),r.analysis.turns.slice(0,3));
 assert.equal(r.analysis.turns[3].clips[1].confidence,.2);
 assert.ok(diagnoseSmartPlan(turns,replaced,15,10.945).plan);
});
test("a correction cannot replace the wrong turn",async()=>{
 const {repairSmartTurn}=await import("../lib/studio-smart-editor.mjs");
 await assert.rejects(()=>repairSmartTurn(Buffer.from("video"),turns,analysis,{turnIndex:3,message:"test"},{extract:async()=>[],generate:async()=>({output:analysis.turns[1]})}),/otro turno/);
});

test("post-dialogue reveal preserves audio timings and extends the edit",()=>{
 const a={...analysis,postRoll:[clip("insert",20.25,21.75,1.5,"none")]};const p=validateSmartPlan(turns,a,25,10.945);assert.equal(p.outputDuration,12.795);assert.equal(p.segments.at(-1).targetStart,11.295);assert.equal(p.segments.at(-1).sourceStart,20.25);assert.equal(p.segments.at(-1).speaker,"none");assert.throws(()=>validateSmartPlan(turns,{...a,postRoll:[clip("speaking",20.25,21.75,1.5,"leo")]},25,10.945));
});

test("director inserts silent scene changes, shifts voices and preserves post-dialogue reveal",()=>{
 const a={...analysis,beats:[{afterTurn:0,clip:clip("insert",15,16.5,1.5,"none")},{afterTurn:2,clip:clip("reaction",17,18,1,"none")}],postRoll:[clip("insert",20.25,21.75,1.5,"none")]};
 const p=validateSmartPlan(turns,a,25,10.945);
 assert.deepEqual(p.audioPauses,[{at:3.36,duration:1.5,afterTurn:0},{at:8.4,duration:1,afterTurn:2}]);
 assert.equal(p.dialogueTurns[1].start,4.86);
 assert.equal(p.dialogueTurns[3].start,10.9);
 assert.equal(p.dialogueTurns[3].text,turns[3].text);
 assert.equal(p.outputDuration,15.295);
 assert.equal(p.segments.at(-1).targetStart,13.795);
 assert.equal(p.segments.filter(s=>s.index===-1).length,2);
 assert.equal(p.speakingCoverage,validateSmartPlan(turns,analysis,25,10.945).speakingCoverage);
});
test("unusable pause is skipped without invalidating a usable edit",()=>{
 const a={...analysis,beats:[{afterTurn:0,clip:clip("speaking",0,1,1,"luna")},{afterTurn:3,clip:clip("insert",20,21,1,"none")}]};
 const p=validateSmartPlan(turns,a,25,10.945);assert.equal(p.audioPauses.length,0);assert.equal(p.pacingWarnings.length,2);assert.equal(p.outputDuration,11.295);
});
