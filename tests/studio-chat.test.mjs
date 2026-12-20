import test from "node:test";
import assert from "node:assert/strict";
import {createChatService,buildProject,cleanDraft} from "../lib/studio-chat.mjs";
const script={title:"El café",setting:"Cocina",referenceIds:["leo","luna"],dialogue:[{voice:"luna",text:"[angry] ¿Y mi café?"},{voice:"leo",text:"Lo tomé por amor."}],ending:"Luna mira la taza."};
const plan={images:["Close-up in kitchen","Medium reverse shot"],prompt:"15-second shot sequence.",continuity:{physicalLogic:true,revealCoherent:true,speakerContinuity:true,issues:[]},retention:{hook:true,curiosity:true,payoff:true,pacing:true,issues:[]}};
const refs=[{id:"leo",name:"Leo"},{id:"luna",name:"Luna"}];
function fixture({failStart=false,writeOverride,planOverride}={}){
 const rows=new Map();let writes=0,plans=0,starts=0,fail=failStart;
 const put=(r)=>{rows.set(r.kind+"/"+r.id,structuredClone(r));return structuredClone(r);};
 const get=async(kind,id)=>structuredClone(rows.get(kind+"/"+id)??null);
 const service=createChatService({get,create:async(kind,id,data)=>put({kind,id,version:0,data}),cas:async(r,data)=>{const old=await get(r.kind,r.id);return old?.version===r.version?put({...r,version:r.version+1,data}):null;},list:async()=>refs.map(c=>({id:c.id,data:{name:c.name}})),start:async p=>{starts++;if(fail){fail=false;throw Error("temporary");}return put({kind:"project",id:p.id,data:{p,phase:"audio"}});},write:async(...args)=>{writes++;return writeOverride?writeOverride(...args):{reply:"Aquí tienes una idea.",draft:script,lessons:[]};},plan:async(...args)=>{plans++;return planOverride?planOverride(...args):plan;},enabled:()=>true});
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
test("manual edits persist exactly, invalidate the old approval, and cost no model calls",async()=>{
 const {service,counts}=fixture();const initial=await service.message(req);
 const a=await service.edit({revision:initial.draft.id,field:"dialogue",index:0,voice:"luna",text:"[angry] ¿Dónde está el café?"});
 assert.notEqual(a.draft.id,initial.draft.id);assert.equal(a.draft.script.dialogue[0].text,"[angry] ¿Dónde está el café?");assert.deepEqual(a.draft.script.dialogue[1],script.dialogue[1]);
 assert.equal((await service.load()).draft.id,a.draft.id);assert.deepEqual(counts(),[1,0,0]);
 await assert.rejects(service.edit({revision:initial.draft.id,field:"title",text:"Viejo"}),/cambió/);
 await assert.rejects(service.approve({revision:initial.draft.id,confirmed:true}),/cambió/);
 const b=await service.edit({revision:a.draft.id,field:"ending",text:"Silencio."});
 const c=await service.edit({revision:b.draft.id,field:"title",text:"Café perdido"});
 const d=await service.edit({revision:c.draft.id,field:"setting",text:"Cocina nocturna"});
 assert.equal(d.draft.script.ending,"Silencio.");assert.equal(d.draft.script.title,"Café perdido");assert.equal(d.draft.script.setting,"Cocina nocturna");assert.deepEqual(counts(),[1,0,0]);
 await assert.rejects(service.edit({revision:d.draft.id,field:"dialogue",index:1,voice:"unknown",text:"Hola"}),/Sección/);
 const p=await service.approve({revision:d.draft.id,confirmed:true});assert.equal(p.project.data.p.dialogue[0].text,"[angry] ¿Dónde está el café?");assert.deepEqual(counts(),[1,1,1]);
});
test("learned corrections persist beyond conversation history and reach the production planner",async()=>{
 const learned="No mostrar al personaje de espaldas a la acción que realiza.";
 let lastMemory,plannedMemory;
 const {service,counts}=fixture({writeOverride:async(state)=>{lastMemory=state.memory;return {reply:"Entendido.",draft:script,lessons:state.messages.at(-1).text==="Error de posición"?[learned,learned]:[]};},planOverride:async(draft,refs,memory)=>{plannedMemory=memory;return plan;}});
 const d=await service.message({...req,text:"Error de posición"});
 assert.equal(d.memory.filter(r=>r===learned).length,1);
 for(let i=0;i<25;i++)await service.message({text:"Otra historia",requestId:`${String(i).padStart(8,"0")}-1234-1234-1234-123456789abc`});
 const current=await service.load();assert.equal(current.messages.length,24);assert.ok(current.memory.includes(learned));assert.ok(lastMemory.includes(learned));
 await service.approve({revision:current.draft.id,confirmed:true});assert.ok(plannedMemory.includes(learned));assert.equal(counts()[2],1);
});
test("manual memory controls use no AI and persist additions and removals",async()=>{
 const {service,counts}=fixture();const original=await service.load();
 const rule="El giro final debe entenderse inmediatamente.";
 const updated=await service.remember({rule});assert.ok(updated.memory.includes(rule));assert.equal(updated.memory.length,original.memory.length+1);
 await service.remember({rule,remove:true});assert.ok(!(await service.load()).memory.includes(rule));assert.deepEqual(counts(),[0,0,0]);
});
test("a failed continuity check blocks paid media, including repeated approvals, until correction",async()=>{
 let bad=true;const {service,counts}=fixture({planOverride:async()=>bad?{...plan,continuity:{physicalLogic:false,revealCoherent:false,speakerContinuity:true,issues:["Leo está de espaldas a la pared."]}}:plan});
 const d=await service.message(req);const a={revision:d.draft.id,confirmed:true};
 const r=await service.approve(a);assert.equal(r.project,null);assert.equal(r.chat.approval.status,"needs-correction");assert.match(r.chat.error,/espaldas/);assert.deepEqual(counts(),[1,1,0]);
 await assert.rejects(service.approve(a),/Corrige/);assert.deepEqual(counts(),[1,1,0]);
 bad=false;const edit=await service.edit({revision:d.draft.id,field:"setting",text:"Leo está frente a la pared."});
 assert.ok((await service.approve({revision:edit.draft.id,confirmed:true})).project);assert.deepEqual(counts(),[1,2,1]);
});
test("a correction survives even when the proposed new draft is invalid",async()=>{
 const rule="No inventar una acción que no se haya mostrado.";
 const {service}=fixture({writeOverride:async()=>({reply:"Entendido.",draft:{...script,referenceIds:["unknown"]},lessons:[rule]})});
 const d=await service.message(req);assert.ok(d.memory.includes(rule));assert.equal(d.draft,null);assert.match(d.error,/referencias/);
});
test("a weak or spoiled hook is blocked before spending on media",async()=>{
 const {service,counts}=fixture({planOverride:async()=>({...plan,retention:{hook:false,curiosity:true,payoff:true,pacing:true,issues:["El conflicto empieza demasiado tarde."]}})});
 const d=await service.message(req);const r=await service.approve({revision:d.draft.id,confirmed:true});
 assert.equal(r.project,null);assert.match(r.chat.error,/retención/);assert.deepEqual(counts(),[1,1,0]);
});
