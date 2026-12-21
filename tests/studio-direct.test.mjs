import test from "node:test";
import assert from "node:assert/strict";
import {validateDirect,directPayload,queueAdd,queueHead,DIRECT_QUEUE} from "../lib/studio-direct.mjs";
const asset={label:"Interior",sha256:"a".repeat(64)};
const base={id:"gpt-test",title:"Test",images:[asset,{label:"Exterior",sha256:"b".repeat(64)}],dialogue:[{voice:"leo",speaker:"Leo",text:"[nervous] Hola"}],clips:[{duration:15,references:[1,0],prompt:"Exact prompt without rewriting"}]};
test("approved images, order, exact master prompt and independent sound",()=>{
 const {p,assets,hash}=validateDirect(base);
 assert.equal(p.direct,true);assert.equal(p.autoEdit,false);assert.equal(assets.length,2);assert.equal(hash.length,64);
 assert.deepEqual(directPayload(p,p.productionPlan[0],["external","internal"]),{model_id:"h3-minimax-ref-to-video-fast",prompt:base.clips[0].prompt,enhance_prompt:"no",init_image:["external","internal"],duration:15,aspect_ratio:"9:16",resolution:"768p"});
 const two=validateDirect({...base,clips:[base.clips[0],{duration:15,references:[0],prompt:"Second"}]});assert.equal(two.p.productionPlan.length,2);
 assert.equal(validateDirect({...base,clips:[{duration:5,references:[0],prompt:"Reaction"}],audioMode:"none",dialogue:[]}).p.audioMode,"none");
 assert.equal(validateDirect({...base,images:[],clips:[]}).p.productionPlan.length,0);
 assert.throws(()=>validateDirect({...base,clips:[{duration:16,references:[0],prompt:"bad"}]}));assert.throws(()=>validateDirect({...base,images:[{label:"bad",sha256:"bad"}]}));assert.throws(()=>validateDirect({...base,clips:[{duration:15,references:[2],prompt:"bad"}]}));
});
test("queue uses FIFO independent of project listing and deduplicates; failure frees the next job",async()=>{
 const map=new Map(),k=(kind,id)=>kind+":"+id;
 const deps={get:async(kind,id)=>map.get(k(kind,id))??null,create:async(kind,id,data)=>{if(map.has(k(kind,id)))throw Error("exists");const r={kind,id,data,version:0};map.set(k(kind,id),r);return r;},cas:async(row,data)=>{const key=k(row.kind,row.id);if(map.get(key)?.version!==row.version)return null;const r={...row,version:row.version+1,data};map.set(key,r);return r;}};
 await deps.create("project","first",{phase:"audio"});await deps.create("project","second",{phase:"audio"});await queueAdd("first",deps);await queueAdd("second",deps);await queueAdd("first",deps);
 assert.deepEqual((await deps.get("drive",DIRECT_QUEUE)).data.ids,["first","second"]);
 assert.equal(await queueHead(deps),"first");await deps.cas(await deps.get("project","first"),{phase:"uncertain"});assert.equal(await queueHead(deps),"second");
 await deps.cas(await deps.get("project","second"),{phase:"ready"});assert.equal(await queueHead(deps),null);
});
