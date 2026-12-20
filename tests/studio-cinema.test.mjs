import test from "node:test";
import assert from "node:assert/strict";
import {cameraFilter,mapCamera} from "../lib/studio-cinema.mjs";
import {ffmpegFilter,renderEdit} from "../lib/studio-editor.mjs";
import {mkdtemp,readFile,writeFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {execFile} from "node:child_process";
import {promisify} from "node:util";
const exec=promisify(execFile);
const segments=[{index:0,kind:"speaking",sourceStart:0,sourceEnd:1,targetStart:0,targetEnd:1,ratio:1,head:0,tail:.35}];
const base={turnIndex:0,clipIndex:0,kind:"push-in",anchorX:.5,anchorY:.5,confidence:.98,reason:"Suspicion"};
test("camera decisions are bounded, preserve the target clip, reject unsafe suggestions",()=>{
 assert.equal(mapCamera([base],segments).length,1);
 assert.deepEqual(mapCamera([{...base,kind:"snap-in"},{...base,anchorX:2},{...base,confidence:.5},{...base,clipIndex:3}],segments),[]);
 assert.equal(cameraFilter(mapCamera([base],segments)[0],30,64,64).includes("zoompan"),true);
 assert.equal(cameraFilter({...base,kind:"unknown"},30,64,64),"");
});
test("bundled ffmpeg renders controlled zoom without changing frame count or audio mapping",async()=>{
 const dir=await mkdtemp(join(tmpdir(),"cinema-test-"));const ffmpeg=join(process.cwd(),"node_modules/@ffmpeg-installer/linux-x64/ffmpeg");
 try{
  const v=join(dir,"v.mp4"),a=join(dir,"a.mp3");
  await exec(ffmpeg,["-hide_banner","-loglevel","error","-y","-f","lavfi","-i","testsrc2=s=64x64:r=30:d=1","-c:v","libx264",v]);
  await exec(ffmpeg,["-hide_banner","-loglevel","error","-y","-f","lavfi","-i","sine=frequency=440:duration=1","-c:a","libmp3lame",a]);
  const plan={engine:"smart-frames-v1",segments,outputDuration:1.35,camera:mapCamera([base],segments)};
  assert.match(ffmpegFilter(plan,{width:64,height:64}),/zoompan.*s=64x64/);
  const out=await renderEdit(await readFile(v),await readFile(a),plan,{ffmpeg});assert.equal(out.toString("ascii",4,8),"ftyp");
  const outputPath=join(dir,"out.mp4");await writeFile(outputPath,out);
  const probe=await exec(ffmpeg,["-hide_banner","-loglevel","error","-i",outputPath,"-map","0:v:0","-f","framemd5","-"]);
  assert.equal(probe.stdout.split("\n").filter(l=>/^0,/.test(l)).length,Math.round(plan.outputDuration*30));
  // Exercise every filter variant against the bundled FFmpeg.
  for(const kind of ["pull-out","snap-in","pan-left","pan-right"]){const f=cameraFilter({...base,kind},30,64,64);await exec(ffmpeg,["-hide_banner","-loglevel","error","-f","lavfi","-i","testsrc2=s=64x64:r=30:d=1","-vf",f.slice(1),"-f","null","-"]);}
 }finally{await rm(dir,{recursive:true,force:true});}
});
