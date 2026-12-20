import {test} from "node:test";
import assert from "node:assert/strict";
import {trialEligibility,audioTrialPayload,speakerTimeline,trialFiles} from "../lib/studio-audio-trial.mjs";
import {VOICES} from "../lib/studio-media.mjs";
const dialogue=[{voice:VOICES.leo,text:"[excited] Hola"},{voice:VOICES.luna,text:"¿Qué?"}];
const p={images:["one","two"],prompt:"Create a 15–20 second video.\nScene 1 (0–4 seconds): Leo.\nScene 2 (4–6 seconds): Luna.",resolution:"768p",dialogue};
const files=[{name:"Dialogo_ElevenLabs.mp3"},{name:"Imagen_01.png"},{name:"Imagen_02.png"},{name:"Video_original.mp4"}];
const d={phase:"ready",files,p,audioDuration:13.349};
const srt="1\n00:00:00,000 --> 00:00:02,100\nHola\n\n2\n00:00:02,200 --> 00:00:03,500\n¿Qué?\n";
test("trial requires saved original, exact images, and reusable audio; no duplicate ambiguous submission",()=>{
 assert.equal(trialEligibility(d).cost,1.44);
 assert.equal(trialEligibility({...d,audioDuration:16}),null);
 assert.equal(trialEligibility({...d,trial:{status:"uncertain"}}),null);
 assert.deepEqual(trialEligibility({...d,trial:{status:"paused",resumePhase:"trial-wait"}}),{allowed:true,continue:true,cost:0});
 assert.ok(trialFiles.every(n=>!files.some(f=>f.name===n)));
});
test("same video model and reference images with exact audio and verified speaker timings",()=>{
 const result=audioTrialPayload(p,["first","second"],"signed-original-mp3",srt,13.349);
 assert.equal(result.init_audio,"signed-original-mp3");assert.deepEqual(result.init_image,["first","second"]);assert.equal(result.duration,15);assert.equal(result.model_id,"h3-minimax-ref-to-video-fast");
 assert.ok(result.prompt.includes("0.000–2.100 s: leo: Hola"));assert.ok(result.prompt.includes("2.200–3.500 s: luna: ¿Qué?"));
 assert.ok(!result.prompt.includes("(0–4 seconds)"));assert.ok(result.prompt.includes("do not invent new audio"));
 assert.equal(speakerTimeline(dialogue,"invalid"),"");
});
