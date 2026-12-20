import test from "node:test";
import assert from "node:assert/strict";
import {createChatService,buildProject,cleanDraft} from "../lib/studio-chat.mjs";
const script={title:"El café",setting:"Cocina",referenceIds:["leo","luna"],dialogue:[{voice:"luna",text:"[angry] ¿Y mi café?"},{voice:"leo",text:"Lo tomé por amor."}],ending:"Luna mira la taza."};
const plan={images:["Close-up in kitchen","Medium reverse shot"],prompt:"15-second shot sequence."};
const refs=[{id:"leo",name:"Leo"},{id:"luna",name:"Luna"}];
function fixture({failStart=false}={}){
 const rows=new Map();let writes=0,plans=0,starts=0,fail=failStart;
 const put=(r)=>{rows.set(r.kind+"/"+r.id,structuredClone(r));return structuredClone(r);};
 const get=async(kind,id)=>structuredClone(rows.get(kind+"/"+id)??null);
 const service=createChatService({get,create:async(kind,id,data)=>put({kind,id,version:0,data}),cas:async(r,data)=>{const old=await get(r.kind,r.id);return old?.version===r.version?put({...r,version:r.version+1,data}):null;},list:async()=>refs.map(c=>({id:c.id,data:{name:c.name}})),start:async p=>{starts++;if(fail){fail=false;throw Error("temporary");}return put({kind:"project",id:p.id,data:{p,phase:"audio"}});},write:async()=>{writes++;return {reply:"Aquí tienes una idea.",draft:script};},plan:async()=>{plans++;return plan;},enabled:()=>true});
 return {service,counts:()=>[writes,plans,starts]};
}
const req={text:"Hagamos un guion",requestId:"12345678-1234-1234-1234-123456789abc"};
test("chat drafts without producing media, revisions preserved and approval is idempotent",async()=>{
 const {service,counts}=fixture();const d=await service.message(req);assert.deepEqual(counts(),[1,0,0]);assert.equal((await service.message(req)).draft.id,d.draft.id);await assert.rejects(service.approve({revision:d.draft.id}),/Confirma/);
 const p=await service.approve({revision:d.draft.id,confirmed:true});assert.deepEqual(p.project.data.p.dialogue,script.dialogue);assert.equal(p.project.data.p.autoEdit,true);assert.match(p.project.data.p.prompt,/LUNA: «¿Y mi café\?»/);
 await service.approve({revision:d.draft.id,confirmed:true});assert.deepEqual(counts(),[1,1,1]);
});
test("a paid prompt plan is persisted and reused if production start fails",async()=>{const {service,counts}=fixture({failStart:true});const d=await service.message(req);const a={revision:d.draft.id,confirmed:true};assert.equal((await service.approve(a)).project,null);assert.ok((await service.approve(a)).project);assert.deepEqual(counts(),[1,1,2]);});
test("reject old approval and missing references",async()=>{const {service}=fixture();const old=await service.message(req);await service.message({...req,requestId:"22345678-1234-1234-1234-123456789abc"});await assert.rejects(service.approve({revision:old.draft.id,confirmed:true}),/cambió/);assert.throws(()=>cleanDraft(script,[]),/referencias/);assert.throws(()=>buildProject({id:"valid",script},{images:["one"],prompt:"p"},false));});
