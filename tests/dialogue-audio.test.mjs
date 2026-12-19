import {test} from "node:test";
import assert from "node:assert/strict";
import {createDialogueService,dialogueToolDefinitions} from "../lib/dialogue-audio.mjs";
const id="00000000-1111-4222-8333-444444444444";
const dialogue=[{voice:"leo",text:"[surprised] ¿Qué?"},{voice:"luna",text:"¡Nada!"}];
const request={requestId:id,title:"Prueba",confirmed:true,dialogue};
function fake(){
 const rows=new Map(),calls=[],pending=[];let paid=0;
 const ctx={db:async(path,method,data)=>{
  if(path==="rpc/admit_dialogue_audio"){const old=rows.get(data.p_id);if(old)return old.data.inputHash===data.p_hash?{claimed:false,state:old.state}:{conflict:true};rows.set(data.p_id,{id:data.p_id,state:"working",data:data.p_data});return {claimed:true,state:"working"};}
  if(method==="PATCH"){const r=rows.get(id);Object.assign(r,data);return [r];}
  return [...rows.values()];
 }};
 const service=createDialogueService({apiKey:()=>"test",schedule:fn=>pending.push(fn),probe:async()=>2,fetcher:async(url,opts)=>{
  if(url.endsWith("/voices"))return {ok:true,json:async()=>({voices:[{voice_id:"kIyh6OkdYnM02DNUILKo",name:"Agustin"}]})};
  paid++;const body=JSON.parse(opts.body);assert.equal(body.model_id,"eleven_v4");assert.equal(body.inputs[0].text,dialogue[0].text);assert.notEqual(body.inputs[0].voice_id,body.inputs[1].voice_id);
  return {ok:true,json:async()=>({audio_base64:Buffer.concat([Buffer.from("ID3"),Buffer.alloc(200)]).toString("base64"),voice_segments:body.inputs.map((v,i)=>({voice_id:v.voice_id,dialogue_input_index:i,start_time_seconds:i,end_time_seconds:i+1}))})};
 },storageFactory:async()=>({upload:async(key,bytes,opts)=>{calls.push(key);assert.equal(opts.upsert,false);assert.equal(opts.contentType,"audio/mpeg");return {};},createSignedUrl:async(key,seconds)=>{assert.equal(seconds,3600);assert.equal(key,"dialogue/"+id+".mp3");return {data:{signedUrl:"https://example.invalid/private.mp3"}};}})});
 return {service,ctx,pending,rows,calls,paid:()=>paid};
}
test("estimate, voice aliases, validation and explicit confirmation do not incur a paid call",async()=>{
 const f=fake();const call=(n,a)=>f.service(n,a,f.ctx);
 assert.equal(dialogueToolDefinitions.length,5);
 assert.equal((await call("vmv_estimate_audio_cost",{dialogue})).estimatedUsd,.3);assert.equal((await call("vmv_estimate_audio_cost",{dialogue})).model,"eleven_v4");
 assert.equal((await call("vmv_list_voices",{})).aliases.leo,"kIyh6OkdYnM02DNUILKo");
 assert.ok((await call("vmv_generate_dialogue",{...request,confirmed:false})).error);
 assert.ok((await call("vmv_estimate_audio_cost",{dialogue:[dialogue[0],dialogue[0]]})).error);
 assert.equal(f.paid(),0);
});
test("one generation, duplicate prevention, conflict, persisted timestamps and signed MP3",async()=>{
 const f=fake();const call=(n,a)=>f.service(n,a,f.ctx);
 assert.equal((await call("vmv_generate_dialogue",request)).state,"working");
 assert.equal((await call("vmv_generate_dialogue",request)).duplicate,true);
 assert.ok((await call("vmv_generate_dialogue",{...request,title:"Different"})).error);
 assert.equal(f.pending.length,1);f.pending[0]();
 for(let i=0;i<30&&f.rows.get(id).state==="working";i++)await new Promise(r=>setTimeout(r,5));
 const result=await call("vmv_get_audio",{id});
 assert.equal(result.state,"ready");assert.equal(result.model,"eleven_v4");assert.equal(result.durationSeconds,2);assert.equal(result.segments.length,2);assert.equal(result.audioUrl,"https://example.invalid/private.mp3");assert.equal(f.paid(),1);
 assert.equal((await call("vmv_list_audios",{})).audios.length,1);
 assert.deepEqual(f.calls,["dialogue/"+id+".mp3"]);
});
test("budget rejection never calls provider",async()=>{const f=fake();const r=await f.service("vmv_generate_dialogue",request,{db:async()=>{throw Error("Monthly budget unavailable");}});assert.match(r.error,/Presupuesto/);assert.equal(f.paid(),0);});
