import test from "node:test";
import assert from "node:assert/strict";
import {validateSocial,socialCall} from "../lib/studio-social.mjs";
import {EXPECTED_CHANNEL_ID} from "../lib/youtube-channel.mjs";
import {saveGrant,getGrant,deleteGrant,seal} from "../lib/youtube-oauth.mjs";
const now=Date.parse("2026-12-21T12:00:00Z");
const base={platform:"youtube",title:"Leo y Luna",description:"Comedia",visibility:"public",madeForKids:false,synthetic:true,notifySubscribers:true};
test("Social schedule requires explicit timezone, audience flags and future date",()=>{
 assert.equal(validateSocial({...base,visibility:"scheduled",publishAt:"2026-12-21T15:00:00-05:00"},now).publishAt,"2026-12-21T20:00:00.000Z");
 assert.throws(()=>validateSocial({...base,visibility:"scheduled",publishAt:"2026-12-21T15:00:00"},now));
 assert.throws(()=>validateSocial({...base,madeForKids:undefined},now));
 assert.throws(()=>validateSocial({...base,platform:"facebook",visibility:"unlisted",ai:true},now));
 assert.throws(()=>validateSocial({...base,publishAt:"2026-12-21T20:00:00Z"},now));
});
test("Publishing requires explicit confirmation, even if ID looks valid",async()=>{
 await assert.rejects(socialCall("vmv_social_publish",{id:"social-"+"a".repeat(50)},()=>assert.fail("scheduled")),/confirmación/);
});
test("YouTube grant persists encrypted in D1 without Render",async()=>{
 const old=globalThis.fetch;process.env.YOUTUBE_CLIENT_ID="client";process.env.YOUTUBE_CLIENT_SECRET="client-secret";process.env.VMV_VIRAL_SECRET="secret".repeat(10);process.env.VMV_DIALOGUE_GATEWAY_KEY="key";delete process.env.VMV_RENDER_URL;
 let row=null;
 globalThis.fetch=async(url,opt)=>{assert.match(String(url),/workers\.dev/);const p=JSON.parse(opt.body);assert.equal(p.kind,"drive");assert.equal(p.id,"youtube-social-grant");if(p.action==="get")return Response.json(row);if(p.action==="create"||p.action==="cas"){row={kind:p.kind,id:p.id,version:(row?.version??-1)+1,data:p.data};return Response.json(row);}assert.fail("unexpected request");};
 try{assert.equal(await getGrant(),null);await saveGrant({channelId:EXPECTED_CHANNEL_ID,refreshToken:"private-fixture-token"});assert.ok(!JSON.stringify(row).includes("private-fixture-token"));assert.equal((await getGrant()).refreshToken,"private-fixture-token");await assert.rejects(saveGrant({channelId:"other"}),/wrong_channel/);
 assert.equal((await getGrant()).channelId,EXPECTED_CHANNEL_ID);
 row.data.encryptedGrant=seal({channelId:"other",refreshToken:"fixture"},"youtube-grant");
 await assert.rejects(getGrant(),/wrong_channel/);
 await deleteGrant();assert.equal(await getGrant(),null);}finally{globalThis.fetch=old;}
});
test("A previously claimed publication cannot be submitted again",async()=>{
 const old=globalThis.fetch;process.env.VMV_DIALOGUE_GATEWAY_KEY="key";const id="social-"+"a".repeat(50);
 globalThis.fetch=async(url,opt)=>{const p=JSON.parse(opt.body);assert.equal(p.action,"get");assert.equal(p.id,id);return Response.json({kind:"drive",id,version:2,data:{state:"accepted",result:{providerId:"abc"}}});};
 try{const r=await socialCall("vmv_social_publish",{id,confirmed:true},()=>assert.fail("Duplicate publication"));assert.equal(r.state,"accepted");}finally{globalThis.fetch=old;}
});
