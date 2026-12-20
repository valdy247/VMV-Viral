import {test} from "node:test";
import assert from "node:assert/strict";
import {trustedMediaURL,providerResult} from "../lib/studio-provider.mjs";
const url="https://pub-3626123a908346a7a8be8d9295f44e26.r2.dev/generations/189cccc0-a52c-4024-9c7c-b156da7fd7d3-0.jpg";
test("known ModelsLab R2 bucket is accepted, arbitrary buckets and external addresses rejected",()=>{
 assert.equal(trustedMediaURL(url).href,url);
 for(const u of ["https://unknown.r2.dev/generations/file.mp4","http://assets.modelslab.ai/file.mp4","https://modelslab.ai.evil.example/file.mp4","https://127.0.0.1/file.mp4","https://pub-3626123a908346a7a8be8d9295f44e26.r2.dev/other/file"])assert.throws(()=>trustedMediaURL(u));
});
test("actual provider response and polling without repeated id retain a paid request",()=>{
 assert.deepEqual(providerResult({status:"success",id:199022858,output:[url]}),{url});
 assert.deepEqual(providerResult({status:"processing",output:[]},199022858),{providerId:"199022858"});
 assert.throws(()=>providerResult({status:"error",id:199022858}));
 assert.throws(()=>providerResult({status:"processing"}));
});
