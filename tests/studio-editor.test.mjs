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

test("FFmpeg preserves original voice signal, inserts silence and shifts the next line",async()=>{
 const {renderEdit,dialoguePauseFilter}=await import("../lib/studio-editor.mjs");
 const {validateSmartPlan}=await import("../lib/studio-smart-editor.mjs");
 const {execFileSync}=await import("node:child_process");
 const {mkdtempSync,readFileSync,writeFileSync,rmSync}=await import("node:fs");
 const {tmpdir}=await import("node:os");const {join}=await import("node:path");
 const ffmpeg=join(process.cwd(),"node_modules/@ffmpeg-installer/linux-x64/ffmpeg");
 const dir=mkdtempSync(join(tmpdir(),"vmv-pacing-test-"));
 try{
  const video=join(dir,"video.mp4"),audio=join(dir,"audio.mp3");
  execFileSync(ffmpeg,["-hide_banner","-loglevel","error","-y","-f","lavfi","-i","testsrc2=size=160x284:rate=30","-t","6","-pix_fmt","yuv420p",video]);
  execFileSync(ffmpeg,["-hide_banner","-loglevel","error","-y","-f","lavfi","-i","sine=frequency=440:sample_rate=48000","-af","volume=0:enable='between(t,1.8,2.2)'","-t","4",audio]);
  const turns=[{index:0,speaker:"luna",text:"uno",start:0,end:2},{index:1,speaker:"leo",text:"dos",start:2,end:4}];
  const clip=(kind,sourceStart,sourceEnd,targetSeconds,visibleSpeaker)=>({kind,sourceStart,sourceEnd,targetSeconds,visibleSpeaker,confidence:.95,reason:"test"});
  const analysis={turns:[{index:0,speaker:"luna",clips:[clip("speaking",0,2,2,"luna")]},{index:1,speaker:"leo",clips:[clip("speaking",2,4,2,"leo")]}],beats:[{afterTurn:0,clip:clip("insert",4,5.5,1.5,"none")}]};
  const plan=validateSmartPlan(turns,analysis,6,4);assert.equal(plan.outputDuration,5.85);assert.equal(plan.dialogueTurns[1].start,3.5);
  assert.throws(()=>dialoguePauseFilter([{at:-1,duration:1}]));
  for(const effects of [[],[{kind:"click",time:2.2,duration:.1,gain:.1,reason:"test"}]]){
   const out=join(dir,"out.mp4");writeFileSync(out,await renderEdit(readFileSync(video),readFileSync(audio),{...plan,effects},{ffmpeg}));
   const pcm=execFileSync(ffmpeg,["-hide_banner","-loglevel","error","-i",out,"-map","0:a:0","-ac","1","-ar","16000","-f","s16le","pipe:1"]);
   const rms=(start,end)=>{let sum=0,n=0;for(let i=Math.floor(start*16000);i<Math.min(Math.floor(end*16000),pcm.length/2);i++){sum+=pcm.readInt16LE(i*2)**2;n++;}return Math.sqrt(sum/n);};
   assert.ok(rms(.5,1.5)>1000);assert.ok(rms(2.5,3.25)<30);assert.ok(rms(3.75,5)>1000);assert.ok(pcm.length/32000>=5.8);
  }
 }finally{rmSync(dir,{recursive:true,force:true});}
});

test("audio cut guards move misplaced subtitle marks into actual quiet gaps",async()=>{
 const {alignAudioPauses,parseAudioSilences}=await import("../lib/studio-editor.mjs");
 const gaps=parseAudioSilences("silence_start: 6.92\nsilence_end: 7.409\nsilence_start: 8.361\nsilence_end: 8.643");
 const actual=alignAudioPauses([{at:6.84,duration:.85},{at:8.16,duration:.6}],gaps);
 assert.equal(actual.length,2);assert.equal(actual[0].at,7.165);assert.equal(actual[0].duration,.281);assert.equal(actual[1].at,8.502);assert.equal(actual[1].duration,.686);
 assert.deepEqual(alignAudioPauses([{at:2,duration:1}],[]),[]);
 assert.deepEqual(alignAudioPauses([{at:2,duration:1}],[{start:1.99,end:2.04}]),[]);
});
