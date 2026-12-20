import test from "node:test";
import assert from "node:assert/strict";
import {authorized,runScheduled,validId} from "../lib/studio-scheduler.mjs";
test("scheduler requires its own strong credential and rejects invalid IDs",()=>{
 const key="x".repeat(64);assert(authorized("Bearer "+key,key));assert(!authorized("Bearer "+key+"x",key));assert(!authorized("Bearer x","x"));assert(!authorized(null,key));assert(validId("story-123"));assert(!validId("../story"));
});
test("scheduler advances existing stages, never terminal or locked projects",async()=>{
 let d={phase:"drive",busyUntil:0,driveIndex:0},count=0;
 const get=async()=>({data:d}),advance=async()=>{count++;d=count===3?{phase:"ready"}:{...d,driveIndex:count};return {data:d}};
 await runScheduled("existing",{get,advance});assert.equal(count,3);
 await runScheduled("existing",{get,advance});assert.equal(count,3);
 d={phase:"video-start",busyUntil:Date.now()+10000};await runScheduled("existing",{get,advance});assert.equal(count,3);
});
test("unchanged wait stops until the next scheduled tick",async()=>{
 let calls=0;const row={data:{phase:"video-wait",providerId:"existing-job",busyUntil:0}};
 await runScheduled("waiting",{get:async()=>row,advance:async()=>{calls++;return row}});assert.equal(calls,1);
});
