import test from "node:test";
import assert from "node:assert/strict";
import {createChatService} from "../lib/studio-chat.mjs";
import {generateStudioImage} from "../lib/studio-image.mjs";
const requestId="aabbccdd-1234-1234-1234-123456789abc";
const actor={key:"sam",name:"Samuel",description:"Older man with a moustache and orange shirt",referenceId:"",gender:"male",language:"es",accent:"cuban",age:"old",slot:"other",voice:"12345678901234567890"};
const leo={...actor,key:"leo",name:"Leo",referenceId:"leo",voice:"12345678901234567891"};
const script={title:"La historia",setting:"Sala",ending:"Leo ríe",format:"general",cast:[actor,leo],referenceIds:["leo"],dialogue:[{voice:"sam",text:"Hola Leo"},{voice:"leo",text:"Hola Samuel"}]};
function fixture(){
 const rows=new Map();let calls=0;
 const get=async(kind,id)=>structuredClone(rows.get(kind+"/"+id)??null);
 const create=async(kind,id,data)=>{if(rows.has(kind+"/"+id))throw Error("duplicate");const row={kind,id,data,version:0};rows.set(kind+"/"+id,structuredClone(row));return row;};
 rows.set("character/leo",{kind:"character",id:"leo",data:{name:"Leo",path:"characters/leo/reference.png"},version:0});
 const service=createChatService({get,create,cas:async(r,data)=>{const key=r.kind+"/"+r.id;if(rows.get(key)?.version!==r.version)return null;const next={...r,data,version:r.version+1};rows.set(key,structuredClone(next));return next;},list:async kind=>Array.from(rows.values()).filter(r=>r.kind===kind),start:async()=>{throw Error("no video")},write:async()=>({reply:"Elenco nuevo",draft:script,lessons:[]}),resolveVoices:async c=>c,generateCharacterReference:async spec=>{calls++;return {...spec,path:"characters/"+spec.id+"/reference.png"}},publishCharacterReference:async c=>create("character",c.id,{name:c.name,description:c.description,path:c.path})});
 return {get,create,service,count:()=>calls};
}
test("new character is generated once with style refs, saved only after approval and bound to the unchanged story",async()=>{
 const {get,service,count}=fixture();
 const view=await service.message({text:"Crea una historia",requestId});
 const args={revision:view.draft.id,key:"sam",description:"Old man, grey hair, orange shirt",styleIds:["leo"],requestId:"bbbbccdd-1234-1234-1234-123456789abc",confirmed:true};
 await assert.rejects(service.generateCharacter({...args,confirmed:false}),/Confirma/);
 const created=await service.generateCharacter(args);
 assert.equal(count(),1);assert.equal(await get("character",created.characterCandidate.id),null);
 assert.equal((await service.generateCharacter(args)).characterCandidate.id,created.characterCandidate.id);assert.equal(count(),1);
 const attached=await service.attachCharacter({revision:view.draft.id,key:"sam",candidateId:created.characterCandidate.id});
 assert.equal(attached.draft.script.cast[0].referenceId,created.characterCandidate.id);
 assert.equal(attached.draft.script.cast[0].voice,actor.voice);
 assert.deepEqual(attached.draft.script.dialogue,script.dialogue);
 assert.equal((await get("character","leo")).data.name,"Leo");
 assert.ok(await get("character",created.characterCandidate.id));
 assert.equal(attached.characterCandidate,null);
 assert.equal(count(),1);
});
test("character image prompt uses style only rather than copying character identity",async()=>{
 let request;const bytes=await generateStudioImage({references:[{label:"style",bytes:Buffer.from([1])}],prompt:"Original person",characterMode:true},async a=>{request=a;return {files:[{mediaType:"image/png",uint8Array:new Uint8Array([1,2])}]}});
 assert.equal(bytes.length,2);const prompt=request.messages[0].content.at(-1).text;
 assert.match(prompt,/STYLE references ONLY/);assert.match(prompt,/full-body/);assert.match(prompt,/plain white background/);
});
test("missing police or other actor reference blocks approval before any media request",async()=>{
 const {service,count}=fixture();
 const view=await service.message({text:"Crea una historia",requestId});
 await assert.rejects(service.approve({revision:view.draft.id,confirmed:true,reviewImages:true}),/Samuel/);
 assert.equal(count(),0);
});
test("an existing image-review project accepts a missing actor without deleting images or changing its ID",async()=>{
 const {get,create,service,count}=fixture();
 const view=await service.message({text:"Crea una historia",requestId});
 const id=view.draft.id;
 await create("character","samuel",{name:"Samuel",path:"characters/samuel/reference.png"});
 const files=[{name:"Imagen_01.png",path:"projects/old/image.png"}];
 await create("project",id,{phase:"images-review",p:{id,cast:script.cast,referenceId:"leo",referenceIds:["leo"],images:["Hola","Adiós"],prompt:"story"},references:[{id:"leo",name:"Leo",path:"characters/leo/reference.png"}],files});
 const updated=await service.attachCharacter({revision:id,key:"sam",referenceId:"samuel"});
 const job=await get("project",id);
 assert.equal(updated.draft.id,id);assert.equal(job.data.p.cast[0].referenceId,"samuel");
 assert.deepEqual(job.data.files,files);assert.equal(job.data.phase,"images-review");
 assert.match(job.data.p.images[0],/authoritative/);assert.equal(count(),0);
});
