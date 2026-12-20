import {test} from "node:test";
import assert from "node:assert/strict";
import {audioTurns,buildEditPlan,ffmpegFilter,analyzeTurns} from "../lib/studio-editor.mjs";
import {VOICES} from "../lib/studio-media.mjs";
const dialog=[{voice:VOICES.luna,text:"[angry] Hola"},{voice:VOICES.leo,text:"Hola"}];
const srt="1\n00:00:00,100 --> 00:00:02,100\nHola\n\n2\n00:00:02,400 --> 00:00:04,400\nHola";
const t=audioTurns(dialog,srt,4.4);
const good={turns:[{index:0,speaker:"luna",start:.2,end:2.2,confidence:.9},{index:1,speaker:"leo",start:2.5,end:4.5,confidence:.9}]};
test("editor aligns verified turns, retains silence and never generates voices",()=>{
 const plan=buildEditPlan(t,good,15,4.4);assert.equal(plan.status,"preview-needs-review");
 assert.equal(plan.segments[0].head,.1);assert.equal(plan.segments[0].tail,.3);assert.equal(plan.segments[1].tail,.35);assert.ok(ffmpegFilter(plan).includes("concat=n=2"));
});
test("editor rejects wrong speaker, overlapping/uncertain turns, excessive time stretch",()=>{
 for(const bad of [{...good,turns:[{...good.turns[0],speaker:"leo"},good.turns[1]]},{...good,turns:[{...good.turns[0],confidence:.3},good.turns[1]]},{...good,turns:[{...good.turns[0],end:1},good.turns[1]]}])assert.throws(()=>buildEditPlan(t,bad,15,4.4));
});

test("analysis requests structured result and never reads free-form text",async()=>{
 let calls=0;
 const answer=await analyzeTurns(Buffer.from("video"),t,async options=>{
  calls++;assert.equal(options.maxRetries,0);assert.ok(options.output);
  return {output:good,get text(){throw Error("Free text must not be parsed");}};
 });
 assert.deepEqual(answer,good);assert.equal(calls,1);
});
test("only a known formatting failure can be retried, once",async()=>{
 const {canRetryEdit}=await import("../lib/studio-service.mjs");
 assert.equal(canRetryEdit({status:"needs-review",error:"Expected double-quoted property name in JSON at position 318"}),true);
 assert.equal(canRetryEdit({status:"needs-review",error:"JSON",attempts:2}),false);
 assert.equal(canRetryEdit({status:"needs-review",error:"Análisis sin confirmar"}),false);
 assert.equal(canRetryEdit({status:"needs-review",error:"JSON",plan:{}}),false);
});
