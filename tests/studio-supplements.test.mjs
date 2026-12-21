import test from "node:test";
import assert from "node:assert/strict";
import {validateSupplement,supplementPayload,supplementEstimate,planSupplement} from "../lib/studio-supplements.mjs";
import {ACTIVE_PHASES} from "../lib/studio-scheduler.mjs";
const base={parentId:"juicio-de-los-hermanos",id:"toma-miguel-1",duration:5,imageMode:"existing",selected:[{projectId:"juicio-de-los-hermanos",name:"Escena_03_ref_1.png"}],prompt:"Miguel gets angry, visible mouth closed.",title:"Reacción de Miguel"};
test("supplement accepts one existing image and one 5s request, no audio",()=>{
 const s=validateSupplement(base);
 const p={...s,images:["anchor"],resolution:"768p"};
 const body=supplementPayload(p,["signed-url"]);assert.equal(body.duration,5);assert.deepEqual(body.init_image,["signed-url"]);assert.equal(body.init_audio,undefined);
 assert.equal(supplementEstimate(p).audioReserveUsd,0);assert.equal(supplementEstimate(p).imagesUsd,0);
 assert.throws(()=>validateSupplement({...base,duration:20}),/duración/);
 assert.throws(()=>validateSupplement({...base,selected:[]}),/Selecciona/);
});
test("new or corrected image needs separate prompt and review state is inactive",()=>{
 assert.throws(()=>validateSupplement({...base,imageMode:"correct"}),/imagen/);
 assert.equal(validateSupplement({...base,imageMode:"correct",imagePrompt:"same face, angry"}).imagePrompt,"same face, angry");
 assert.equal(ACTIVE_PHASES.has("images-review"),false);
 assert.equal(ACTIVE_PHASES.has("supplement-draft"),false);
});
test("director receives actual selected reference and original story, returns editable prompts",async()=>{
 let payload;
 const result=await planSupplement({parent:{title:"Juicio",prompt:"fixed podiums",cast:[]},request:"Miguel molesto",duration:5,imageMode:"existing",selected:["ref"],references:[{name:"ref",bytes:Buffer.from("x")}]},async p=>{payload=p;return {output:{title:"Reacción",prompt:"Keep Miguel at podium",imagePrompt:""}}});
 assert.equal(result.title,"Reacción");assert.equal(payload.messages[0].content[2].type,"image");assert.match(payload.messages[0].content[0].text,/Miguel molesto/);
});
