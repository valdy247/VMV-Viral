import test from "node:test";
import assert from "node:assert/strict";
import {revisionSources,revisionStatus} from "../lib/studio-image-revision.mjs";
test("court correction uses the exact podium plate, correct cast, and rebuilds placement",()=>{
 const d={p:{format:"court",images:["master","left","right","reverse"],cast:[{name:"Eva",slot:"left",referenceId:"eva"},{name:"John",slot:"right",referenceId:"john"}]},references:[{id:"eva",path:"eva.png"},{id:"john",path:"john.png"}],files:[{name:"Imagen_02.png",path:"wrong.png"},{name:"Imagen_04.png",path:"anchor.png"}]};
 const spec=revisionSources(d,1,{path:"empty-left.png"},"Eva detrás del podio");
 assert.deepEqual(spec.sources.map(x=>x.path),["empty-left.png","eva.png"]);
 assert.match(spec.prompt,/SAME vertical axis/);assert.match(spec.prompt,/behind their assigned podium/);assert.doesNotMatch(spec.prompt,/wrong.png/);assert.match(spec.prompt,/Eva detrás del podio/);
 assert.throws(()=>revisionSources(d,1,null,"fix"),/vista base/);
});
test("revision status survives reload and doesn't claim an expired generation succeeded",()=>{
 const d={phase:"images-review",imageRevision:{status:"generating",index:1},busyUntil:100};
 assert.equal(revisionStatus(d,50).status,"generating");
 assert.equal(revisionStatus(d,101).status,"uncertain");
 assert.equal(revisionStatus({...d,imageRevision:{status:"ready",index:1}},101).status,"ready");
});
