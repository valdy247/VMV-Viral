import {execFileSync} from 'node:child_process';
import {mkdir,readdir,rm,writeFile,copyFile,readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {createServer} from 'node:http';
import {join,extname,resolve,sep} from 'node:path';
import {chromium} from 'playwright';
const root=fileURLToPath(new URL('.',import.meta.url));
const staticRoot=resolve(root,'../public/motion-lab-assets');
const frameRoot=root+'output/vmv-motion-pilot';
await rm(frameRoot,{recursive:true,force:true});await mkdir(frameRoot,{recursive:true});
const bundled=process.env.MOTION_BUNDLED_CHROMIUM==='1';
const ffmpeg=bundled?root+'../node_modules/@ffmpeg-installer/linux-x64/ffmpeg':'ffmpeg';
const ffprobe=bundled?root+'../node_modules/@ffprobe-installer/linux-x64/ffprobe':'ffprobe';
const server=createServer(async(req,res)=>{try{const p=decodeURIComponent(new URL(req.url,'http://127.0.0.1').pathname).replace(/^\/motion-lab-assets\//,'');const file=resolve(staticRoot,p);if(!file.startsWith(staticRoot+sep)||!['.html','.js','.css'].includes(extname(file)))throw Error('invalid');const data=await readFile(file);res.writeHead(200,{'Content-Type':{'.html':'text/html','.js':'text/javascript','.css':'text/css'}[extname(file)]});res.end(data);}catch{res.writeHead(404);res.end();}});
await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
let browser;
try{
 const bundledChrome=bundled?(await import('@sparticuz/chromium')).default:null;
 browser=await chromium.launch({headless:true,args:bundledChrome?[...bundledChrome.args,'--no-sandbox']:['--no-sandbox'],...(bundledChrome?{executablePath:await bundledChrome.executablePath()}: {})});
 const page=await browser.newPage({viewport:{width:540,height:960}});page.on('pageerror',e=>console.error(e));page.on('console',m=>console.log('Browser:',m.text()));
 await page.exposeFunction('__vmvWriteFrame',async(frame,data)=>{if(!Number.isInteger(frame)||frame<0||frame>=300||typeof data!=='string'||!data.startsWith('data:image/png;base64,')||data.length>10000000)throw Error('Invalid frame');await writeFile(join(frameRoot,String(frame).padStart(6,'0')+'.png'),Buffer.from(data.slice(22),'base64'));});
 await page.goto('http://127.0.0.1:'+server.address().port+'/motion-lab-assets/preview.html');await page.waitForFunction(()=>typeof window.renderPilot==='function',{},{timeout:20000});
 await Promise.race([page.evaluate(()=>window.renderPilot()),new Promise((_,reject)=>{const t=setTimeout(()=>reject(Error('Renderer exceeded 120 seconds')),120000);t.unref();})]);
 const frames=(await readdir(frameRoot)).filter(f=>f.endsWith('.png')).sort();if(frames.length!==300)throw Error('Expected 300 frames, got '+frames.length);
 const out=root+'output/VMV_Motion_Canvas_Pilot.mp4';
 execFileSync(ffmpeg,['-y','-framerate','30','-start_number','0','-i',frameRoot+'/%06d.png','-frames:v','300','-c:v','libx264','-crf','18','-preset','fast','-pix_fmt','yuv420p','-movflags','+faststart',out],{stdio:'inherit'});
 const info=JSON.parse(execFileSync(ffprobe,['-v','error','-show_streams','-show_format','-of','json',out],{encoding:'utf8'}));const v=info.streams.find(s=>s.codec_type==='video');if(v.width!==1080||v.height!==1920||Math.abs(Number(info.format.duration)-10)>.04)throw Error('Unexpected output specs');await writeFile(root+'output/probe.json',JSON.stringify(info,null,2));console.log('VERIFIED MOTION CANVAS MP4',v.width,v.height,info.format.duration);
 if(bundled){await copyFile(out,staticRoot+'/VMV_Motion_Canvas_Pilot.mp4');await copyFile(root+'output/probe.json',staticRoot+'/probe.json');}
}finally{await browser?.close();server.close();}