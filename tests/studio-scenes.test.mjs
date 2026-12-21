import test from "node:test";
import assert from "node:assert/strict";
import {chooseVisualPasses,sceneCuts} from "../lib/studio-scenes.mjs";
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
