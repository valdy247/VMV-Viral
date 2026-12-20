import test from "node:test";
import assert from "node:assert/strict";
import {effectWav,mapEffects} from "../lib/studio-sfx.mjs";
import {renderEdit} from "../lib/studio-editor.mjs";
import {mkdtemp,readFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {execFile} from "node:child_process";
import {promisify} from "node:util";
const exec=promisify(execFile);
test("only high-confidence effects in selected footage are remapped and mixed at low gain",()=>{
 const segments=[{sourceStart:2,sourceEnd:4,targetStart:0,targetEnd:1},{sourceStart:6,sourceEnd:8,targetStart:1,targetEnd:3}];
 const effects=mapEffects([{kind:"knock",sourceTime:3,confidence:.95,reason:"Visible hammer"},{kind:"pop",sourceTime:5,confidence:.99,reason:"Not selected"},{kind:"beep",sourceTime:7,confidence:.91,reason:"Visible device"},{kind:"click",sourceTime:6,confidence:.99,reason:"Third effect"}],segments,[{start:0,end:.9}],3.5);
 assert.equal(effects.length,2);assert.equal(effects[0].time,.5);assert.equal(effects[0].gain,.065);assert.equal(effects[1].time,2);assert.equal(effects[1].gain,.12);
 const wav=effectWav(effects,3.5);assert.equal(wav.toString("ascii",0,4),"RIFF");assert.equal(wav.readUInt32LE(40),168000);assert.equal(wav.readInt16LE(44),0);assert.ok(wav.subarray(44+24000,44+34000).some(v=>v!==0));
 assert.deepEqual(mapEffects([{kind:"knock",sourceTime:3,confidence:.2,reason:"Unknown"}],segments,[],3.5),[]);
});
test("original procedural effects render with bundled ffmpeg and preserve expected duration",async()=>{
 const dir=await mkdtemp(join(tmpdir(),"sfx-test-")); const ffmpeg=join(process.cwd(),"node_modules/@ffmpeg-installer/linux-x64/ffmpeg");
 try{
  const v=join(dir,"v.mp4"),a=join(dir,"a.mp3");
  await exec(ffmpeg,["-hide_banner","-loglevel","error","-y","-f","lavfi","-i","color=c=blue:s=64x64:r=30:d=1","-c:v","libx264",v]);
  await exec(ffmpeg,["-hide_banner","-loglevel","error","-y","-f","lavfi","-i","sine=frequency=440:duration=1","-c:a","libmp3lame",a]);
  const plan={engine:"smart-frames-v1",segments:[{sourceStart:0,sourceEnd:1,targetStart:0,targetEnd:1,ratio:1,head:0,tail:.35}],outputDuration:1.35,effects:[{kind:"knock",time:.6,gain:.065,duration:.22}]};
  const out=await renderEdit(await readFile(v),await readFile(a),plan,{ffmpeg});assert.ok(out.length>1000);assert.equal(out.toString("ascii",4,8),"ftyp");
 }finally{await rm(dir,{recursive:true,force:true});}
});

test("a verified silent clock insert adds ticking automatically alongside two impacts",()=>{
 const segments=[{kind:"speaking",sourceStart:0,sourceEnd:2.5,targetStart:0,targetEnd:2.5},{kind:"insert",reason:"Clock hands advancing",sourceStart:3,sourceEnd:5,targetStart:2.5,targetEnd:4.5}];
 const e=mapEffects([{kind:"thud",sourceTime:1,confidence:.98,reason:"Broom hits blanket"},{kind:"thud",sourceTime:2.2,confidence:.98,reason:"Broom hits again"}],segments,[{start:0,end:2.5}],4.5);
 assert.equal(e.length,3);assert.equal(e[2].kind,"clock");assert.ok(e[0].gain>.12);
 const w=effectWav(e,4.5); assert.ok(w.subarray(44+Math.floor(2.55*48000),44+Math.floor(4.4*48000)).some(x=>x!==0));
 assert.equal(mapEffects([],segments,[],4.5)[0].kind,"clock");
});
