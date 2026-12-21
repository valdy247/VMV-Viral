import test from "node:test";
import assert from "node:assert/strict";
import {validateProject,estimate,reusableAudio} from "../lib/studio-media.mjs";
import {buildProject} from "../lib/studio-chat.mjs";
const script={title:"Guion prueba",setting:"Sala",ending:"Fin",referenceIds:["leo","luna"],cast:[{key:"leo",name:"Leo",voice:"",referenceId:"leo"},{key:"luna",name:"Luna",voice:"",referenceId:"luna"}],dialogue:[{voice:"leo",text:"Hola"},{voice:"luna",text:"[angry] ¿Qué?"}]};
const base={id:"prueba",script},plan={images:["a","b"],prompt:"Prompt"};
test("without voice: unassigned cast allowed, no automatic edit or audio reserve",()=>{
 const p=validateProject(buildProject(base,plan,false,{audioMode:"none"}));assert.equal(p.audioMode,"none");assert.equal(p.autoEdit,undefined);assert.equal(p.dialogue[0].speaker,"leo");assert.equal(estimate(p).audioReserveUsd,0);
 assert.throws(()=>buildProject(base,plan,false),/voz/i);
});
test("reuse exact prior recording without voice charge; reject mismatched script",()=>{
 const p=validateProject(buildProject(base,plan,true,{audioMode:"reuse",audioSourceId:"old-project"}));assert.equal(p.audioSourceId,"old-project");assert.equal(estimate(p).audioReserveUsd,0);
 const source={p:{dialogue:[{text:"Hola"},{text:"¿Qué?"}]},audioDuration:9,files:[{name:"Dialogo_ElevenLabs.mp3",mime:"audio/mpeg"},{name:"Subtitulos.srt"}]};
 assert.deepEqual(reusableAudio(p,source),{duration:9,timed:true});
 assert.throws(()=>reusableAudio({...p,dialogue:[{text:"Cambio"},{text:"¿Qué?"}]},source),/no coincide/);
});
