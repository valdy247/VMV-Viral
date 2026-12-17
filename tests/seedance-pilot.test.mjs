import test from "node:test";
import assert from "node:assert/strict";
import {MODEL,PRICE,validated,referenceSignature,validReference,gatewayOptions,safeResult,authorized,allowedOrigin,present,ticketAuthorized,seedanceRequestHash} from "../lib/seedance-pilot.mjs";
const id="abc12345-1234-4321-9876-123456789abc";
test("fixed one-clip cost, model and settings; no model fallback or start retry",()=>{
 const o=gatewayOptions("Animate","https://vmv-viral.vercel.app/image",id);
 assert.equal(o.prompt,"Animate");assert.deepEqual(o.frameImages,[{image:"https://vmv-viral.vercel.app/image",frameType:"first_frame"}]);assert.equal(typeof o.frameImages[0].image,"string");
 assert.equal(MODEL,"bytedance/seedance-v1.0-pro-fast");assert.equal(PRICE,.103);assert.equal(o.n,1);assert.equal(o.maxRetries,0);assert.equal(o.duration,5);assert.equal(o.aspectRatio,"9:16");assert.equal(o.resolution,"720x1280");assert.equal(o.headers["Idempotency-Key"],"vmv-seedance-"+id);
});
test("requires explicit consent, valid UUID, prompt and JPEG",()=>{
 const bytes=Buffer.alloc(120);bytes[0]=255;bytes[1]=216;bytes[118]=255;bytes[119]=217;
 const valid={id,prompt:"scene",reference:"data:image/jpeg;base64,"+bytes.toString("base64"),confirmCost:true};
 assert.equal(validated(valid).prompt,"scene");assert.throws(()=>validated({...valid,confirmCost:false}));assert.throws(()=>validated({...valid,reference:"data:image/png;base64,AAAA"}));assert.throws(()=>validated({...valid,id:"bad"}));
});
test("reference is signed, expires and is bound to the job",()=>{
 const now=1797500000000,t=String(Math.floor(now/1000)+60),key="test",sig=referenceSignature(id,t,key);
 assert.equal(validReference(id,t,sig,now,key),true);
 assert.equal(validReference(id,t,sig,now+61000,key),false);
 assert.equal(validReference("abc12345-1234-4321-9876-123456789abd",t,sig,now,key),false);
});
test("reject cross-site mutation and never expose operation or private source",()=>{
 const req=new Request("https://vmv-viral.vercel.app/api/videos/seedance",{headers:{origin:"https://evil.example"}});
 assert.equal(allowedOrigin(req),false);
 const j=present({id,state:"ready",operation:{secret:true},video_url:"https://signed.example",reference_b64:"private"});
 assert.equal(j.operation,undefined);assert.equal(j.video_url,undefined);assert.equal(j.reference_b64,undefined);
 assert.deepEqual(safeResult({type:"url",url:"https://cdn.example/v.mp4",mediaType:"video/mp4"}),{video_url:"https://cdn.example/v.mp4"});assert.throws(()=>safeResult({type:"url",url:"http://cdn.example/v.mp4",mediaType:"video/mp4"}));
});

test("temporary ticket verifies one job and exact request; rejects other ids and missing ticket",async()=>{
 const token="a".repeat(64),url="https://vmv-viral.vercel.app/api/videos/seedance",req=new Request(url,{headers:{"x-vmv-seedance-ticket":token}});
 const args={id,prompt:"test",reference:"test"};
 const lookup=async query=>{assert.ok(query.includes("job_id=eq."+id));assert.ok(query.includes("token_sha256=eq."));assert.ok(query.includes("expires_at=gt."));assert.ok(query.includes("request_sha256=eq."+seedanceRequestHash(args)));assert.ok(!query.includes(token));return [{job_id:id}]};
 assert.equal(await ticketAuthorized(req,id,args,lookup),true);
 assert.equal(await ticketAuthorized(req,null,null,lookup),false);
 assert.equal(await ticketAuthorized(new Request(url),id,args,lookup),false);
 assert.equal(await ticketAuthorized(req,"abc12345-1234-4321-9876-123456789abd",args,async()=>[]),false);
});
