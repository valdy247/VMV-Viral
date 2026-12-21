import {test} from "node:test";
import assert from "node:assert/strict";
import {planProduction,validateProductionPlan,validateDurations} from "../lib/studio-production-plan.mjs";
import {estimate} from "../lib/studio-media.mjs";
const p={images:["A","B","C","D"],prompt:"A bedroom conversation. Approved ending: Final joke. EXACT dialogue in order: test",dialogue:[{speaker:"leo",text:"First short line"},{speaker:"luna",text:"Second longer line"},{speaker:"leo",text:"Third short line"},{speaker:"luna",text:"Final reply"}],cast:[{key:"leo",name:"Leo"},{key:"luna",name:"Luna"}],resolution:"768p"};
test("custom source plans divide dialogue chronologically and preserve images",()=>{
 const plan=planProduction(p,[7,8,5]);assert.deepEqual(plan.map(c=>c.duration),[7,8,5]);assert.ok(plan.every(c=>c.references.length===4));
 for(const t of p.dialogue) assert.equal(plan.filter(c=>c.prompt.includes(t.text)).length,1);
 assert.ok(!plan[0].prompt.includes("Final joke"));assert.ok(plan[2].prompt.includes("Final joke"));
 assert.deepEqual(validateProductionPlan(p,plan),plan);
 assert.equal(estimate({...p,productionPlan:plan}).videoUsd,1.92);
});
test("custom sources reject extra charges outside selected limits and invalid references",()=>{
 for(const bad of [[4],[16],[5,5,5,5,5],[],[5.5]])assert.throws(()=>validateDurations(bad));
 assert.throws(()=>validateProductionPlan(p,[{duration:5,references:[4],prompt:"x"}]));
 assert.throws(()=>validateProductionPlan(p,[{duration:5,references:[],prompt:"x"}]));
});
