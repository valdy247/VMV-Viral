import test from "node:test";
import assert from "node:assert/strict";
import {assertReferences,referenceProblems,SCENE_STYLE_LOCK} from "../lib/studio-cast-readiness.mjs";
import {imagePrompt} from "../lib/studio-image.mjs";
import {revisionSources} from "../lib/studio-image-revision.mjs";
const cast=[{key:"leo",name:"Leo",referenceId:"leo"},{key:"policia",name:"Policía",referenceId:"",voice:"abcd"}];
test("voice assignment cannot bypass missing, duplicate or unavailable visual references",()=>{
 assert.deepEqual(referenceProblems(cast,["leo"],["leo"]).map(x=>x.name),["Policía"]);
 assert.throws(()=>assertReferences(cast,["leo"],["leo"]),/Policía/);
 assert.throws(()=>assertReferences([cast[0],{...cast[1],referenceId:"leo"}],["leo"],["leo"]),/Leo/);
 assert.throws(()=>assertReferences([cast[0],{...cast[1],referenceId:"police"}],["leo","police"],["leo"]),/Policía/);
 assert.doesNotThrow(()=>assertReferences([cast[0],{...cast[1],referenceId:"police"}],["leo","police"],["leo","police"]));
});
test("every illustrated shot explicitly applies the style to scenery and vehicles",()=>{
 assert.match(imagePrompt("Car light"),/WHOLE frame/);
 assert.match(SCENE_STYLE_LOCK,/photorealistic cars or backgrounds/);
 assert.doesNotMatch(imagePrompt("New character",true),/vehicles/);
});
test("a style correction rebuilds from masters without the photorealistic image",()=>{
 const d={p:{images:["car","driver"]},references:[{name:"Leo",path:"leo.png"},{name:"Policía",path:"police.png"}],files:[{name:"Imagen_01.png",path:"wrong.png"},{name:"Imagen_02.png",path:"bad.png"}]};
 const result=revisionSources(d,0,null,"No realista, estilo 2D");
 assert.deepEqual(result.sources.map(x=>x.path),["leo.png","police.png"]);
 assert.match(result.prompt,/Rebuild a new clear static 2D/);
});
