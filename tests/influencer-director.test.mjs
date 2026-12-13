import test from "node:test";
import assert from "node:assert/strict";
import {learnPreferences,selectBrief,prioritizeEngineExperiments} from "../lib/influencer-learning.mjs";
import {directVideo,DIRECTOR} from "../lib/influencer-director.mjs";
const videos=[{id:"a",genre:"comedia",style:"cartoon-2d",duration:15},{id:"b",genre:"misterio",style:"illustrated-motion",duration:30}];
test("latest rating per reviewer, equal weight per video, and motor criticism",()=>{
 const m=learnPreferences(videos,[{videoId:"a",reviewerId:"r",rating:1,aspects:{movement:1}},{videoId:"a",reviewerId:"r",rating:-1,aspects:{movement:-1}},{videoId:"b",reviewerId:"r",rating:1,aspects:{movement:-1}}]);
 assert.equal(m.stats["genre:comedia"].count,1);
 assert.equal(m.stats["genre:comedia"].sum,-1);
 assert.equal(m.dimensions.movement.count,2);
 assert.equal(prioritizeEngineExperiments(m)[0].dimension,"movement");
});
test("exploration uses only available styles and random 15 or 30 seconds",()=>{const b=selectBrief({availableStyles:["illustrated-motion"],random:()=>0.9});assert.equal(b.style,"illustrated-motion");assert.equal(b.duration,30)});
const p={title:"La puerta",hook:"La puerta contestó",hypothesis:"Sorpresa",genre:"comedia",duration:15,fiction:true,dialogue:[{speaker:"Ana",line:"¿Quién habla?"}],scenes:[{start:0,end:15,description:"Ana mira la puerta",assetIds:[],motion:"look",camera:"close"}],newImages:[],voiceProvider:"piper-local"};
const base={requestId:"test",apiKey:"fake",availableStyles:["cartoon-2d"],capabilities:["look","close"],random:()=>0};
test("fails closed without budget and before any paid API call",async()=>{await assert.rejects(directVideo({...base,ledger:{reserve:async()=>({granted:false}),settle:async()=>{}},fetchImpl:async()=>{throw Error("must not call")}}),/Budget exhausted/)});
test("two-stage director calls, records usage and rejects low quality",async()=>{
 let calls=0,settled=0;
 const ledger={reserve:async({capMicros})=>({granted:capMicros===DIRECTOR.initialBudgetMicros}),settle:async()=>{settled++}};
 const fetchImpl=async(url,options)=>{assert.equal(url,"https://api.openai.com/v1/responses");const b=JSON.parse(options.body);assert.equal(b.store,false);calls++;
 const value=calls===1?{ideas:Array.from({length:6},(_,i)=>({concept:String(i),hook:"h",payoff:"p",weakness:"w"})),plan:p,style:"cartoon-2d",engineIdeas:[]}:{scores:{hook:7,script:9,originality:9,payoff:9,visuals:9,feasibility:9},critique:"weak hook",approved:true,plan:p};
 return {ok:true,json:async()=>({status:"completed",usage:{input_tokens:1000,output_tokens:500},output:[{content:[{type:"output_text",text:JSON.stringify(value)}]}]})};};
 await assert.rejects(directVideo({...base,ledger,fetchImpl}),/quality gate/);
 assert.equal(calls,2);assert.equal(settled,2);
});
