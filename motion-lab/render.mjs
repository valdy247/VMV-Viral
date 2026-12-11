import {spawn,execFileSync} from 'node:child_process';
import {mkdir,readdir,rm,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';
const root=fileURLToPath(new URL('.',import.meta.url));
await rm(root+'output/vmv-motion-pilot',{recursive:true,force:true});
await mkdir(root+'output',{recursive:true});
const server=spawn(process.execPath,[fileURLToPath(new URL('../node_modules/vite/bin/vite.js',import.meta.url)),'--host','127.0.0.1'],{cwd:root,stdio:'inherit'});
let browser;
try{
 for(let i=0;i<60;i++){try{if((await fetch('http://127.0.0.1:9000/preview.html')).ok)break;}catch{}await new Promise(r=>setTimeout(r,1000));}
 browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 const page=await browser.newPage({viewport:{width:540,height:960}});page.on('pageerror',e=>console.error(e));page.on('console',m=>{if(m.type()==='error')console.error(m.text())});
 await page.goto('http://127.0.0.1:9000/preview.html');await page.waitForFunction(()=>typeof window.renderPilot==='function',{},{timeout:60000});
 await page.evaluate(()=>window.renderPilot());
 const frames=(await readdir(root+'output/vmv-motion-pilot')).filter(f=>f.endsWith('.png')).sort();if(frames.length<300)throw Error('Expected at least 300 frames, got '+frames.length);
 const out=root+'output/VMV_Motion_Canvas_Pilot.mp4';
 execFileSync('ffmpeg',['-y','-framerate','30','-start_number','0','-i',root+'output/vmv-motion-pilot/%06d.png','-frames:v','300','-c:v','libx264','-crf','18','-preset','fast','-pix_fmt','yuv420p','-movflags','+faststart',out],{stdio:'inherit'});
 const info=JSON.parse(execFileSync('ffprobe',['-v','error','-show_streams','-show_format','-of','json',out],{encoding:'utf8'}));const v=info.streams.find(s=>s.codec_type==='video');if(v.width!==1080||v.height!==1920||Math.abs(Number(info.format.duration)-10)>.04)throw Error('Unexpected output specs');await writeFile(root+'output/probe.json',JSON.stringify(info,null,2));console.log('VERIFIED MOTION CANVAS MP4',v.width,v.height,info.format.duration);
}finally{await browser?.close();server.kill('SIGTERM');}