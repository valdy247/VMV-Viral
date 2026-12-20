import {test} from "node:test";
import assert from "node:assert/strict";
import {resumePlan,resumeData} from "../lib/studio-resume.mjs";
import {generateStudioImage,STUDIO_IMAGE_MODEL} from "../lib/studio-image.mjs";
const audio={name:"Dialogo_ElevenLabs.mp3",mime:"audio/mpeg",path:"projects/gpt/Dialogo_ElevenLabs.mp3"};
const img=n=>({name:"Imagen_"+String(n).padStart(2,"0")+".png",mime:"image/png"});
const job={phase:"failed",p:{images:["a","b","c"],resolution:"768p",drive:true},files:[audio],audioId:"original",audioDuration:13.349,imageIndex:0,providerId:"199022858",error:"Respuesta de generación sin ID ni archivo."};
test("GPT resumes at first missing image and preserves original MP3 and request ID",()=>{
 const p=resumePlan(job);assert.equal(p.phase,"image-start");assert.equal(p.index,0);assert.equal(p.replacingLegacy,true);
 const d=resumeData(job,p);assert.deepEqual(d.files,[audio]);assert.equal(d.audioId,"original");assert.equal(d.audioDuration,13.349);assert.equal(d.providerId,null);assert.equal(d.previousImageJob.providerId,"199022858");
});
test("resume preserves completed images and never resubmits pending video",()=>{
 let p=resumePlan({...job,files:[audio,img(1),img(2)],providerId:null});assert.equal(p.index,2);assert.equal(p.phase,"image-start");
 p=resumePlan({...job,files:[audio,img(1),img(2),img(3)],providerId:"video-123"});assert.equal(p.phase,"video-wait");assert.equal(p.remainingUsd,0);assert.equal(resumeData({...job,providerId:"video-123"},p).providerId,"video-123");
 p=resumePlan({...job,files:[audio,img(1),img(2),img(3),{name:"Video_original.mp4"}]});assert.equal(p.phase,"drive");
});
test("unsafe repeats are blocked without an MP3 or with ambiguous submission",()=>{
 assert.equal(resumePlan({...job,files:[]}).allowed,false);
 assert.equal(resumePlan({...job,phase:"uncertain"}).allowed,false);
 assert.equal(resumePlan({...job,submitting:true}).allowed,false);
 assert.equal(resumePlan({...job,phase:"ready"}),null);
});
test("Nano Banana 3 receives actual image bytes, 9:16 settings, no SDK retries",async()=>{
 const ref=Buffer.from([1,2,3]),output=Buffer.from([137,80,78,71]);
 const b=await generateStudioImage({references:[{label:"Leo",bytes:ref},{label:"Luna",bytes:ref}],prompt:"Restaurant"},async args=>{
  assert.equal(args.model,STUDIO_IMAGE_MODEL);assert.equal(args.maxRetries,0);
  assert.deepEqual(args.messages[0].content.filter(x=>x.type==="image").map(x=>x.image),[ref,ref]);
  assert.equal(args.providerOptions.google.responseFormat[0].aspectRatio,"9:16");
  return {files:[{mediaType:"image/png",uint8Array:output}]};
 });assert.deepEqual(b,output);
});
