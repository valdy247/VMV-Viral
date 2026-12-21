import test from "node:test";
import assert from "node:assert/strict";
import {resolveCast,voiceProblems,JUDGE_VOICE} from "../lib/studio-voices.mjs";
import {createChatService} from "../lib/studio-chat.mjs";
const voiceA="1hB7zCGWj11SeMuBseeI",voiceB="unNVcVVQ4kvgfbikXMsp";
const cast=[{key:"a",name:"Hermano A",slot:"left",description:"Polo",referenceId:"",gender:"male",language:"es",accent:"cuban",age:"young",voice:""},{key:"b",name:"Hermano B",slot:"right",description:"Camisa",referenceId:"",gender:"male",language:"es",accent:"cuban",age:"old",voice:voiceB},{key:"ana",name:"Jueza Ana",slot:"judge",description:"Chaleco",referenceId:"jueza-ana",voice:JUDGE_VOICE}];
const dialogue=cast.map(c=>({voice:c.key,text:"Hola "+c.name}));
test("failure of one voice search does not clear other voices; retry picks account voice before suggesting shared",async()=>{
 const failing=await resolveCast(cast,async()=>{throw Error("HTTP 403")});
 assert.equal(failing[0].voice,"");assert.equal(failing[1].voice,voiceB);assert.equal(failing[2].voice,JUDGE_VOICE);
 assert.deepEqual(voiceProblems(failing,dialogue).map(x=>x.name),["Hermano A"]);
 const retry=await resolveCast(cast,async f=>{if(f.age)throw Error("HTTP 400");return [{id:voiceB,name:"B"},{id:voiceA,name:"A"}]});
 assert.equal(retry[0].voice,voiceA);assert.equal(retry[1].voice,voiceB);assert.equal(voiceProblems(retry,dialogue).length,0);
});
test("silent characters don't block audio; duplicates are listed",()=>{
 assert.equal(voiceProblems(cast,dialogue.slice(1)).length,0);
 const duplicates=cast.map((c,i)=>i===0?{...c,voice:voiceB}:c);
 assert.deepEqual(voiceProblems(duplicates,dialogue).map(c=>c.key),["a","b"]);
});
test("retry during image review preserves images and updates dialogue voice IDs without producing",async()=>{
 const id="draft-id",script={title:"Juicio",format:"court",cast,dialogue,referenceIds:["jueza-ana"],setting:"Juzgado",ending:"Fin"};
 const rows=new Map(),put=r=>{rows.set(r.kind+"/"+r.id,structuredClone(r));return structuredClone(r);};
 put({kind:"drive",id:"director-scope",version:0,data:{draft:{id,script},messages:[],busyUntil:0,approval:{status:"started",projectId:id,revision:id}}});
 put({kind:"project",id,version:0,data:{phase:"images-review",files:[{name:"Imagen_01.png"}],p:{cast,dialogue:dialogue.map((t,i)=>({speaker:t.voice,voice:cast[i].voice,text:t.text}))}}});
 const get=async(k,i)=>structuredClone(rows.get(k+"/"+i)??null);
 const service=createChatService({scope:"scope",get,create:async(k,i,d)=>put({kind:k,id:i,version:0,data:d}),cas:async(r,data)=>rows.get(r.kind+"/"+r.id)?.version===r.version?put({...r,version:r.version+1,data}):null,list:async()=>[],start:async()=>{throw Error("no paid media")},resolveVoices:async actors=>actors.map(c=>c.key==="a"?{...c,voice:voiceA}:c)});
 const result=await service.retryVoices({revision:id});const p=await get("project",id);
 assert.equal(result.draft.id,id);assert.equal(p.data.phase,"images-review");assert.equal(p.data.p.dialogue[0].voice,voiceA);assert.deepEqual(p.data.files,[{name:"Imagen_01.png"}]);assert.equal(result.approval.status,"started");
});
