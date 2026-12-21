import test from "node:test";
import assert from "node:assert/strict";
import {storyFormat,scopedMemory,normalizeStory} from "../lib/studio-format.mjs";
import {cleanDraft,buildProject} from "../lib/studio-chat.mjs";
import {validateProject,estimate} from "../lib/studio-media.mjs";
const cast=[{key:"leo",name:"Leo",slot:"left",description:"Gorra azul",referenceId:"leo",voice:"kIyh6OkdYnM02DNUILKo"},{key:"luna",name:"Luna",slot:"right",description:"Blusa morada",referenceId:"luna",voice:"nTkjq09AuYgsNR8E4sDe"}];
const script={title:"Armado gratis",format:"general",cast,referenceIds:["leo","luna"],setting:"Sala de Leo y Luna. Leo a la izquierda, Luna a la derecha.",ending:"Caja cerrada",dialogue:[{voice:"luna",text:"¿Ya armaste el mueble?"},{voice:"leo",text:"No abrí la caja."}]};
const refs=cast.map(c=>({id:c.referenceId,name:c.name}));
test("Leo and Luna request selects general, even after a court draft",()=>{
 assert.equal(storyFormat("Hagamos un guion de Leo y Luna",{format:"court"}),"general");
 assert.equal(storyFormat("Quiero otra historia",{format:"court"}),"general");
 assert.equal(storyFormat("Hagamos un juicio de Leo y Luna"),"court");
 assert.equal(storyFormat("No quiero un juicio, hagamos una comedia"),"general");
 assert.equal(storyFormat("Leo en un podio de atletismo"),"general");
 assert.equal(storyFormat("Cambia el final",{format:"court"}),"court");
});
test("ordinary stories fix leaked court slots without changing staging, dialogue or identity",()=>{
 const d=cleanDraft(script,refs,"general");
 assert.deepEqual(d.cast.map(c=>c.slot),["other","other"]);
 assert.equal(d.setting,script.setting);assert.deepEqual(d.dialogue,script.dialogue);
 assert.deepEqual(normalizeStory(script).cast,d.cast);
 assert.throws(()=>cleanDraft({...script,format:"court"},refs,"general"),/historia normal/);
 const p=validateProject(buildProject({id:"armado-test",script},{images:["Sala plano medio","Caja"],prompt:"Normal living room"},false));
 assert.deepEqual(p.cast.map(c=>c.slot),["other","other"]);assert.equal(p.format,undefined);assert.equal(estimate(p).videoUsd,1.44);assert.equal(p.holdImages,undefined);
});
test("court-only lessons cannot leak into general stories",()=>{
 const memory=["Mantener vestuario y miradas","Los podios del juzgado no cambian","Conservar la cara de Leo","La jueza conserva su voz"];
 assert.deepEqual(scopedMemory(memory,"general"),[memory[0],memory[2]]);
 assert.deepEqual(scopedMemory(memory,"court"),memory);
});
