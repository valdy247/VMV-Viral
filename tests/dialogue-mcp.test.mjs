import {test} from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {handleMcp} from "../lib/dialogue-mcp.mjs";
import {mp3Duration} from "../lib/dialogue-audio.mjs";
process.env.VMV_VIRAL_SECRET="test-key-only-".repeat(5);
process.env.VMV_ACCESS_TOKEN="private-demo-test-owner-token";
const root="https://vmv-viral.vercel.app";
const resource=root+"/mcp/audio";
const ctx={db:async()=>[]};const svc=async(name)=>({name,state:"ready"});
test("protected-resource discovery, unauthorized calls and invalid registration",async()=>{
 const call=(path,options={})=>handleMcp(new Request(root+path,options),path,ctx,svc);
 let r=await call("/.well-known/oauth-protected-resource/mcp");assert.equal(r.status,200);assert.equal((await r.json()).resource,resource);
 r=await call("/mcp",{method:"POST",body:JSON.stringify({jsonrpc:"2.0",id:1,method:"tools/list"})});assert.equal(r.status,401);assert.match(r.headers.get("www-authenticate"),/mcp\/audio/);
 r=await call("/oauth/register",{method:"POST",body:JSON.stringify({redirect_uris:["https://evil.example/"],token_endpoint_auth_method:"none"})});assert.equal(r.status,400);
});
test("MCP exposes five tools only after authentication",async()=>{
 const c={db:async()=>[{payload:{aud:resource,scope:"vmv:audio"}}]};const req=new Request(root+"/mcp/audio",{method:"POST",headers:{authorization:"Bearer "+"a".repeat(43)},body:JSON.stringify({jsonrpc:"2.0",id:2,method:"tools/list"})});
 const r=await handleMcp(req,"/mcp",c,svc);const d=await r.json();assert.equal(d.result.tools.length,5);assert.ok(d.result.tools.some(t=>t.name==="vmv_generate_dialogue"));
});
test("MP3 duration counts MPEG1 layer III frames",()=>{const frame=Buffer.alloc(417);frame.writeUInt32BE(0xfffb9000);const audio=Buffer.concat(Array.from({length:100},()=>frame));assert.ok(Math.abs(mp3Duration(audio)-2.612)<.01);});
