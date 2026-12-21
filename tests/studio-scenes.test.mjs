import test from "node:test";
import assert from "node:assert/strict";
import {chooseVisualPasses,sceneCuts,planNarrativePauses,normalizeSceneTiming} from "../lib/studio-scenes.mjs";
test("two seconds of safe speech can be reused forward and backward over five seconds",()=>{
 const p=chooseVisualPasses({start:0,end:2,loopSafe:true},5);
 assert.equal(p.length,2); assert.deepEqual(p.map(x=>x.reverse),[false,true]); assert.equal(p.reduce((a,x)=>a+x.seconds,0),5);
});
test("seven seconds of stationary speech can be trimmed to five",()=>{
 const p=chooseVisualPasses({start:1,end:8,loopSafe:true},5);
 assert.deepEqual(p,[{start:1,end:6,reverse:false,seconds:5,method:"trim"}]);
});
test("do not reverse irreversible actions or unknown footage",()=>{
 for(const loopSafe of [false,undefined]) assert.equal(chooseVisualPasses({start:0,end:2,loopSafe},5).some(x=>x.reverse),false);
});
test("preserve forward ending when another interval of same shot follows",()=>{
 const p=chooseVisualPasses({start:0,end:2,loopSafe:true},5,{followedBySameShot:true});assert.deepEqual(p.map(x=>x.reverse),[false,true,false]);
});
test("silence stays out of loop-safe selection",()=>{
 const s={duration:5,clipReview:{start:0,end:3,postEnd:4,loopSafe:false,speech:[{start:0,end:1,loopSafe:true},{start:2,end:3,loopSafe:true}]}};
 const p=sceneCuts(s,[{start:1,end:2}],0,3);
 assert.deepEqual(p.map(x=>x.loopSafe),[true,false,true]);
});
test("observed speech is never used to fill silence when source burst count differs",()=>{
 const s={duration:5,clipReview:{start:0,end:2,postEnd:4,loopSafe:true,speech:[{start:0,end:2,loopSafe:true}],silent:[{start:3,end:4}]}};
 const p=sceneCuts(s,[{start:1,end:2}],0,4);
 assert.equal(p.length,3);assert.deepEqual(p.map(x=>[x.from,x.to]),[[0,1],[1,2],[2,4]]);
 assert.equal(p[1].quiet,true);assert.equal(p[1].start,3);assert.equal(p[1].loopSafe,false);
});
test("no observed closed mouth means the approved closed-mouth image fills a pause",()=>{
 const s={duration:5,clipReview:{start:0,end:2,postEnd:2,loopSafe:true,speech:[{start:0,end:2,loopSafe:true}],silent:[]}};
 const p=sceneCuts(s,[{start:1,end:2}],0,3);
 assert.equal(p[1].still,true);
});

const sampleTurns=()=>Array.from({length:5},(_,i)=>({turn:{index:i,start:i*2,end:i*2+1.9}}));
test("normal dialogue adds no silence when none is intentionally planned",()=>{
 const r=planNarrativePauses(sampleTurns(),10);
 assert.equal(r.pauses.length,0);assert.equal(r.duration,10);
 assert.deepEqual(r.turns,sampleTurns().map(s=>s.turn));
});
test("a meaningful beat adds only the missing part of the natural gap and shifts later speech",()=>{
 const s=sampleTurns();s[1].pauseAfter=.8;s[1].pauseReason="Luna reacts before answering";
 const r=planNarrativePauses(s,10,[{start:3.9,end:4}]);
 assert.equal(r.pauses.length,1);assert.equal(r.pauses[0].seconds,.7);
 assert.equal(r.turns[1].end,3.9);assert.equal(r.turns[2].start,4.7);
 assert.equal(r.duration,10.7);assert.ok(Math.abs(r.silences[0].end-4.7)<.001);
});
test("existing useful silence is not duplicated, and final beat is not padded",()=>{
 const s=sampleTurns();s[0].turn.end=1;s[0].pauseAfter=.8;s[0].pauseReason="reaction";
 s[4].pauseAfter=1;s[4].pauseReason="end";
 assert.deepEqual(planNarrativePauses(s,10).pauses,[]);
});
test("malicious or overzealous plans cannot add a long pause at every exchange",()=>{
 const r=planNarrativePauses(sampleTurns().map(s=>({...s,pauseAfter:10,pauseReason:"reaction"})),10);
 assert.equal(r.pauses.length,2);assert.ok(r.pauses.every(p=>p.seconds<=1.25));assert.ok(r.duration<=12);
});
test("never insert at overlapping dialogue or when reason is missing",()=>{
 const s=sampleTurns();s[0].pauseAfter=1;s[0].pauseReason="";s[1].pauseAfter=1;s[1].pauseReason="reaction";s[1].turn.end=4.01;
 assert.deepEqual(planNarrativePauses(s,10).pauses,[]);
});

test("a continuous audio line uses all matching visual speech bursts, not just the first short burst",()=>{
 const s={duration:5,clipReview:{start:1.75,end:4.75,postEnd:4.75,speech:[{start:1.75,end:2,loopSafe:true},{start:2.75,end:4.75,loopSafe:false}],silent:[]}};
 const p=sceneCuts(s,[],0,3.28);
 assert.equal(p.length,2);assert.equal(p[0].start,1.75);assert.equal(p[1].start,2.75);assert.equal(p[0].to,p[1].from);assert.equal(p[1].to,3.28);assert.ok(p[0].to<.5);
});

test("uncertain timing still permits editing the original video",()=>{
 const s={duration:5,turn:{start:3,end:3.64}};
 const q=normalizeSceneTiming(s,null);assert.equal(q.usableForEdit,true);assert.equal(q.timingStatus,"estimated");assert.ok(q.end>q.start);assert.equal(q.loopSafe,false);
});
test("valid intervals from a negative quality review still supply timing",()=>{
 const q=normalizeSceneTiming({duration:5,turn:{start:0,end:.64}},{passed:false,start:2,end:2.7,postEnd:2.7,speech:[{start:2,end:2.7,loopSafe:false}],silent:[]});
 assert.equal(q.usableForEdit,true);assert.equal(q.timingStatus,"best-effort");assert.equal(q.start,2);assert.equal(q.end,2.7);
});
