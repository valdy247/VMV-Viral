import test from "node:test";
import assert from "node:assert/strict";
import {issueSession,SESSION_NAME} from "../lib/library-session.mjs";
import {relayWorldAI} from "../lib/world-ai-relay.mjs";

test("World AI only accepts authenticated owner access and same-origin paid requests",async()=>{
 const previous={...process.env}, realFetch=globalThis.fetch;
 const token="test-only-vmv-owner-key";
 process.env.VMV_ACCESS_TOKEN=token;process.env.VMV_RENDER_URL="https://render.example";process.env.VMV_VIRAL_SECRET="test-only-relay-secret";
 let calls=0;
 globalThis.fetch=async(url,opts)=>{
  calls++;assert.equal(url,"https://render.example/viral/world-ai");
  assert.equal(opts.headers["x-vmv-viral-secret"],"test-only-relay-secret");
  return Response.json({enabled:true,gpu:"EXITED",jobs:[]});
 };
 const url="https://vmv.example/api/videos/world-ai";
 const cookie=SESSION_NAME+"="+issueSession(token);
 const req=(headers={},method="GET")=>new Request(url,{method,headers,...(method==="POST"?{body:JSON.stringify({confirmCost:true})}:{})});
 try{
  assert.equal((await relayWorldAI(req(),"GET",{allowLibrarySession:true})).status,401);
  assert.equal((await relayWorldAI(req({cookie:SESSION_NAME+"=tampered"}),"GET",{allowLibrarySession:true})).status,401);
  const expired=SESSION_NAME+"="+issueSession(token,Math.floor(Date.now()/1000)-8*86400);
  assert.equal((await relayWorldAI(req({cookie:expired}),"GET",{allowLibrarySession:true})).status,401);
  assert.equal((await relayWorldAI(req({cookie}),"GET")).status,401);
  assert.equal((await relayWorldAI(req({cookie,origin:"https://evil.example","sec-fetch-site":"cross-site"},"POST"),"POST",{allowLibrarySession:true})).status,403);
  assert.equal((await relayWorldAI(req({cookie},"POST"),"POST",{allowLibrarySession:true})).status,403);
  assert.equal(calls,0);
  assert.equal((await relayWorldAI(req({cookie}),"GET",{allowLibrarySession:true})).status,200);
  assert.equal((await relayWorldAI(req({authorization:"Bearer "+token}),"GET")).status,200);
  assert.equal((await relayWorldAI(req({cookie,origin:"https://vmv.example","sec-fetch-site":"same-origin"},"POST"),"POST",{allowLibrarySession:true})).status,200);
  assert.equal(calls,3);
 }finally{globalThis.fetch=realFetch;for(const k of ["VMV_ACCESS_TOKEN","VMV_RENDER_URL","VMV_VIRAL_SECRET"])if(previous[k]===undefined)delete process.env[k];else process.env[k]=previous[k];}
});
