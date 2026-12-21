import test from "node:test";
import assert from "node:assert/strict";
import {courtImages,courtVideoPrompts} from "../lib/studio-court.mjs";
import {cleanDraft,buildProject,createChatService} from "../lib/studio-chat.mjs";
import {validateProject,estimate} from "../lib/studio-media.mjs";
import {ACTIVE_PHASES} from "../lib/studio-scheduler.mjs";
import {audioTurns} from "../lib/studio-editor.mjs";
import {searchStudioVoices,resolveCast} from "../lib/studio-voices.mjs";
const cast=[
 {key:"raul",name:"Raúl",slot:"left",description:"Polo azul, joven",referenceId:"",voice:"1hB7zCGWj11SeMuBseeI",gender:"male",language:"es",accent:"cuban",age:"young"},
 {key:"miguel",name:"Miguel",slot:"right",description:"Guayabera verde, mayor",referenceId:"",voice:"unNVcVVQ4kvgfbikXMsp",gender:"male",language:"es",accent:"cuban",age:"old"},
 {key:"ana",name:"Jueza Ana",slot:"judge",description:"Chaleco rojo",referenceId:"jueza-ana",voice:"Po9nYFo9ScA7odSuQLIW"}
];
const script={title:"Hermanos",format:"court",cast,referenceIds:["jueza-ana"],setting:"Juzgado",ending:"Pregunta al público",dialogue:[{voice:"raul",text:"¡Me engañaste!"},{voice:"miguel",text:"No fue así."},{voice:"ana",text:"¿Quién tiene razón?"}]};
test("fixed court set, four views, two sources, speaker identity, no extra cast",()=>{
 const d=cleanDraft(script,[{id:"jueza-ana"}]);const images=courtImages(d.cast);
 assert.equal(images.length,4);assert.match(images[3],/screen RIGHT/);assert.match(images[0],/Never add witnesses/);
 const p=validateProject(buildProject({id:"court-test",script:d},{images,prompt:"court"},true));
 assert.equal(p.holdImages,true);assert.equal(p.videoPrompts.length,2);assert.equal(p.dialogue[0].speaker,"raul");assert.equal(p.dialogue[2].voice,"Po9nYFo9ScA7odSuQLIW");assert.equal(estimate(p).videoUsd,2.88);
 assert.throws(()=>cleanDraft({...script,cast:[...cast,{...cast[0],key:"extra",slot:"other"}]},[{id:"jueza-ana"}]),/juicio/i);
 assert.match(courtVideoPrompts(cast,script.dialogue,script.ending)[1],/Pregunta al público/);
 assert.equal(ACTIVE_PHASES.has("images-review"),false);
});
test("ElevenLabs search applies real gender, language, accent, and age filters",async()=>{
 let url;const found=await searchStudioVoices({gender:"male",language:"es",accent:"mexican",age:"old"},{key:"test",fetcher:async(u)=>{url=new URL(u);return {ok:true,json:async()=>({voices:[{voice_id:"1hB7zCGWj11SeMuBseeI",name:"Voz",labels:{gender:"male",accent:"mexican"},preview_url:"https://example.com/sample.mp3"}]})}}});
 assert.equal(url.pathname,"/v2/voices");for(const [k,v] of Object.entries({gender:"male",language:"es",accent:"mexican",age:"old"}))assert.equal(url.searchParams.get(k),v);assert.equal(found[0].name,"Voz");
});
test("new cast uses actual searched ID, never guesses or reuses another voice",async()=>{
 const search=async()=>[{id:"1hB7zCGWj11SeMuBseeI",name:"Voz real"},{id:"unNVcVVQ4kvgfbikXMsp",name:"Otra voz"}];
 const values=await resolveCast(cast.slice(0,2).map(c=>({...c,voice:""})),search);
 assert.equal(new Set(values.map(c=>c.voice)).size,2);assert.equal(values[0].voiceName,"Voz real");
});
test("scoped chat contexts are independent",async()=>{
 const map=new Map();const get=async(k,i)=>map.get(k+"/"+i)??null;
 const create=async(k,i,d)=>{const r={kind:k,id:i,version:0,data:d};map.set(k+"/"+i,r);return r};
 const cas=async(r,d)=>{const n={...r,version:r.version+1,data:d};map.set(r.kind+"/"+r.id,n);return n;};
 const deps={get,create,cas,list:async()=>[],start:async()=>{throw Error("must not start");},write:async()=>({reply:"OK",draft:null,lessons:[]})};
 const a=createChatService({...deps,scope:"aaa"}),b=createChatService({...deps,scope:"bbb"});
 await a.message({text:"Historia A",requestId:"12345678-1234-1234-1234-123456789abc"});
 assert.equal((await a.load()).messages.length,2);assert.equal((await b.load()).messages.length,0);
});
