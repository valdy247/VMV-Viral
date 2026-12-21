import {createHash} from "node:crypto";
import {execFile} from "node:child_process";
import {promisify} from "node:util";
import {mkdtemp,writeFile,readFile,rm,copyFile,mkdir} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
const run=promisify(execFile);
export const OUTRO_FILE="Video_final_con_risa.mp4";
export const OUTRO_ID="studio-outro-v1";
// Reserved private settings records, separate from OAuth grant; never exposed by public projects.
export async function loadOutro(get){
 const meta=(await get("drive",OUTRO_ID))?.data;
 if(!meta||!Number.isInteger(meta.parts)||meta.parts<1||meta.parts>20||!Number.isInteger(meta.bytes)||meta.bytes>4e6||!Number.isFinite(meta.duration)||meta.duration<=0||meta.duration>10)throw Error("Risa final no configurada.");
 const chunks=await Promise.all(Array.from({length:meta.parts},async(_,i)=>(await get("drive",OUTRO_ID+"-"+String(i).padStart(2,"0")))?.data?.base64));
 if(chunks.some(c=>typeof c!=="string"||!/^[-A-Za-z0-9+/=]+$/.test(c)))throw Error("Falta un fragmento del cierre.");
 const bytes=Buffer.from(chunks.join(""),"base64");
 if(bytes.length!==meta.bytes||createHash("sha256").update(bytes).digest("hex")!==meta.sha256)throw Error("El cierre no pasó su control de integridad.");
 return {bytes,duration:meta.duration,name:meta.name};
}
export async function appendOutro(main,outro,{ffmpeg=process.env.VMV_FFMPEG_PATH||join(process.cwd(),"node_modules/@ffmpeg-installer/linux-x64/ffmpeg"),captionAss=null}={}){
 const dir=await mkdtemp(join(tmpdir(),"vmv-outro-"));
 try{
  const input=join(dir,"main.mp4"),clip=join(dir,"outro.mp4"),output=join(dir,"final.mp4");
  await Promise.all([writeFile(input,main),writeFile(clip,outro.bytes)]);
  let diagnostic="";
  try{await run(ffmpeg,["-hide_banner","-i",input],{timeout:15000,maxBuffer:1e6});}catch(e){diagnostic=String(e.stderr??"");}
  const m=diagnostic.match(/Stream[^\n]*Video:[^\n]*?\b(\d{2,4})x(\d{2,4})\b/);
  if(!m||Number(m[1])>2160||Number(m[2])>3840||Number(m[1])%2||Number(m[2])%2)throw Error("No se pudo verificar el formato del montaje.");
  const w=Number(m[1]),h=Number(m[2]);
  let captionFilter="";
  if(captionAss){
   const fonts=join(dir,"fonts");await mkdir(fonts);
   await copyFile(join(process.cwd(),"node_modules/next/dist/compiled/@vercel/og/noto-sans-v27-latin-regular.ttf"),join(fonts,"noto.ttf"));
   const ass=join(dir,"captions.ass");await writeFile(ass,captionAss,"utf8");
   captionFilter=",ass=filename="+ass+":fontsdir="+fonts;
  }
  const audio="aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,asetpts=PTS-STARTPTS";
  // Concat decoded streams; preserve original montage resolution and use the supplied clip's own audio.
  const filter=`[0:v]fps=30,setsar=1,setpts=PTS-STARTPTS${captionFilter}[v0];[1:v]scale=${w}:${h}:force_original_aspect_ratio=decrease,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2:color=white,fps=30,setsar=1,tpad=stop_mode=clone:stop_duration=0.1,trim=duration=${outro.duration},setpts=PTS-STARTPTS[v1];[0:a]${audio}[a0];[1:a]${audio}[a1];[v0][a0][v1][a1]concat=n=2:v=1:a=1[v][a]`;
  await run(ffmpeg,["-hide_banner","-loglevel","error","-y","-i",input,"-i",clip,"-filter_complex",filter,"-map","[v]","-map","[a]","-c:v","libx264","-preset","veryfast","-crf","18","-pix_fmt","yuv420p","-c:a","aac","-b:a","192k","-movflags","+faststart",output],{timeout:120000,maxBuffer:2e6});
  return await readFile(output);
 }finally{await rm(dir,{recursive:true,force:true});}
}
