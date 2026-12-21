import {generateText,Output,jsonSchema} from "ai";
import {execFile} from "node:child_process";
import {promisify} from "node:util";
import {mkdtemp,writeFile,readFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {VOICES,plain} from "./studio-media.mjs";
import {effectWav} from "./studio-sfx.mjs";
import {cameraFilter} from "./studio-cinema.mjs";
const command=promisify(execFile);
export const EDIT_MODEL="google/gemini-3.5-flash";
export const EDIT_FILE="Video_edicion_automatica.mp4",REPORT_FILE="Informe_edicion.json";
const round=n=>Math.round(n*1000)/1000;
const sec=s=>{const [h,m,v]=s.split(":");return +h*3600 + +m*60 + Number(v.replace(",","."));};
export function audioTurns(dialogue,srt,duration){
 const blocks=String(srt).trim().split(/\r?\n\r?\n/);
 if(blocks.length!==dialogue.length)throw Error("No hay tiempos de audio fiables.");
 const speakers=[...new Set(dialogue.map(t=>t.voice))];let prev=0;
 return blocks.map((b,i)=>{
 const m=b.match(/^\s*\d+\r?\n(\d\d:\d\d:\d\d,\d{3}) --> (\d\d:\d\d:\d\d,\d{3})/);
 if(!m)throw Error("Subtítulos sin tiempos verificables.");
 const start=sec(m[1]),end=sec(m[2]);if(start<prev-.02||end<=start||end>duration+.1)throw Error("Tiempos de audio inconsistentes.");prev=end;
 const speaker=dialogue[i].speaker??Object.entries(VOICES).find(([,id])=>id===dialogue[i].voice)?.[0]??"speaker-"+(speakers.indexOf(dialogue[i].voice)+1);
 return {index:i,speaker,text:plain(dialogue[i].text),start,end};
 });
}
export function buildEditPlan(turns,result,videoDuration,audioDuration){
 if(!Array.isArray(result?.turns)||result.turns.length!==turns.length)throw Error("No se localizaron todas las intervenciones visuales.");
 let last=0;const segments=turns.map((t,i)=>{
 const v=result.turns[i];if(v.index!==i||v.speaker!==t.speaker||!Number.isFinite(v.start)||!Number.isFinite(v.end)||v.start<last-.03||v.end<=v.start||v.end>videoDuration+.04||!Number.isFinite(v.confidence)||v.confidence<.65)throw Error("No hay una toma fiable para la intervención "+(i+1)+".");
 last=v.end;const sourceDuration=v.end-v.start,targetDuration=t.end-t.start,ratio=targetDuration/sourceDuration;
 if(ratio<.7||ratio>1.4)throw Error("La toma "+(i+1)+" requiere un ajuste de velocidad excesivo.");
 const prev=i===0?0:t.start,next=i+1<turns.length?turns[i+1].start:audioDuration+.35;
 const gap=next-t.end;if(gap<-.03||gap>1.5)throw Error("Pausa no compatible con edición automática.");
 return {index:i,speaker:t.speaker,sourceStart:round(v.start),sourceEnd:round(Math.min(v.end,videoDuration)),targetStart:t.start,targetEnd:t.end,ratio:round(ratio),head:i===0?round(t.start):0,tail:round(Math.max(0,gap)),confidence:v.confidence};
 });
 return {segments,outputDuration:round(audioDuration+.35),status:"preview-needs-review",note:"Estimaciones de un modelo visual; no certifican sincronía labial."};
}
export async function analyzeTurns(video,turns,generate=generateText){
 const prompt="You are an editor analyzing an existing 15 second cartoon film with its original native audio. Identify actual visible speaking intervals (mouth starts moving and stops) for each script turn, in order. Leo is male with navy cap, gray shirt and white oval face with no visible nose. Luna has brown bun, purple top and big eyes. The video may have wrong words or timing. Do not use the supplied audio times as video times; measure the actual video. Use native audio as supplementary evidence only. Non-speaking character must not move mouth. For each turn return the exact intended speaker and observed start/end seconds to nearest 0.1s, confidence 0 to 1; if wrong speaker or missing interval mark confidence 0. Return only JSON {turns:[{index,speaker,start,end,confidence}]} with ascending non-overlapping intervals. Original ElevenLabs script turns (target timings, NOT source timings): "+JSON.stringify(turns);
 // Use provider-enforced JSON schema rather than interpreting free-form model prose.
 const schema=jsonSchema({type:"object",additionalProperties:false,required:["turns"],properties:{turns:{type:"array",items:{type:"object",additionalProperties:false,required:["index","speaker","start","end","confidence"],properties:{index:{type:"integer"},speaker:{type:"string",enum:[...new Set(turns.map(t=>t.speaker))]},start:{type:"number"},end:{type:"number"},confidence:{type:"number"}}}}}});
 const r=await generate({model:EDIT_MODEL,messages:[{role:"user",content:[{type:"file",data:video,mediaType:"video/mp4"},{type:"text",text:prompt}]}],output:Output.object({schema}),maxRetries:0,maxOutputTokens:2000,abortSignal:AbortSignal.timeout(90000)});
 try{return r.output}catch(e){throw Error("Análisis estructurado inválido: "+String(e.message).slice(0,100));}
}
export function ffmpegFilter(plan,{width,height}={}){
 if(plan.engine==="smart-frames-v1"){
  let frames=0;
  const parts=plan.segments.map((s,i)=>{
   const endFrame=Math.round((s.targetEnd+s.tail)*30),count=endFrame-frames;frames=endFrame;
   if(count<1)throw Error("Duración de corte inválida");
   return "[0:v]trim=start="+s.sourceStart+":end="+s.sourceEnd+",setpts=(PTS-STARTPTS)*"+s.ratio+",fps=30,setsar=1,tpad=start_mode=clone:start_duration="+s.head+":stop_mode=clone:stop_duration="+round(s.tail+.15)+",trim=end_frame="+count+",setpts=PTS-STARTPTS"+cameraFilter(plan.camera?.find(c=>c.segment===i),count,width,height)+",setpts=PTS-STARTPTS[v"+i+"]";
  });
  return parts.join(";")+";"+plan.segments.map((_,i)=>"[v"+i+"]").join("")+"concat=n="+plan.segments.length+":v=1:a=0[v]";
 }
 const parts=plan.segments.map((s,i)=>"[0:v]trim=start="+s.sourceStart+":end="+s.sourceEnd+",setpts=(PTS-STARTPTS)*"+s.ratio+",fps=30,setsar=1,tpad=start_mode=clone:start_duration="+s.head+":stop_mode=clone:stop_duration="+s.tail+",trim=duration="+round(s.targetEnd-s.targetStart+s.head+s.tail)+",setpts=PTS-STARTPTS[v"+i+"]");
 return parts.join(";")+";"+plan.segments.map((_,i)=>"[v"+i+"]").join("")+"concat=n="+plan.segments.length+":v=1:a=0[v]";
}
// Provider turn marks can fall inside a word. Require a real, sustained quiet interval
// before inserting silence; align the following onset to the picture, not the estimated mark.
export function alignAudioPauses(pauses,silences){
 if(!Array.isArray(pauses)||!pauses.length)return [];
 let intendedOffset=0,actualOffset=0,last=0;
 const result=[];
 for(const p of pauses){
  intendedOffset+=p.duration;
  const gap=(silences??[]).filter(g=>Number.isFinite(g.start)&&Number.isFinite(g.end)&&g.end-g.start>=.18&&g.start>last&&Math.max(g.start-p.at,p.at-g.end,0)<=.45)
   .sort((a,b)=>Math.abs((a.start+a.end)/2-p.at)-Math.abs((b.start+b.end)/2-p.at))[0];
  if(!gap)continue;
  const at=round((gap.start+gap.end)/2), duration=round(p.at+intendedOffset-gap.end-actualOffset);
  if(duration<.02||duration>4)continue;
  result.push({...p,at,duration});actualOffset+=duration;last=gap.end;
 }
 return result;
}
export function parseAudioSilences(stderr){
 const out=[];let start=null;
 for(const line of String(stderr).split(/\r?\n/)){
  const a=line.match(/silence_start:\s*([\d.]+)/),b=line.match(/silence_end:\s*([\d.]+)/);
  if(a)start=Number(a[1]);
  if(b&&start!==null){out.push({start,end:Number(b[1])});start=null;}
 }
 return out;
}
// Split the original track only at approved turn boundaries. Insert silence, never synthesize or stretch voices.
export function dialoguePauseFilter(pauses){
 if(!Array.isArray(pauses)||!pauses.length)return "";
 if(pauses.length>3)throw Error("Demasiadas pausas de montaje.");
 let previous=0;
 for(const p of pauses)if(!Number.isFinite(p.at)||p.at<=previous||!Number.isFinite(p.duration)||p.duration<.02||p.duration>4)throw Error("Pausa de audio inválida.");else previous=p.at;
 const n=pauses.length+1,parts=[],labels=[];
 parts.push("[1:a]aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,asplit="+n+Array.from({length:n},(_,i)=>"[voice"+i+"]").join(""));
 for(let i=0;i<n;i++){
  const start=i===0?0:pauses[i-1].at,end=i<pauses.length?":end="+pauses[i].at:"";
  parts.push("[voice"+i+"]atrim=start="+start+end+",asetpts=PTS-STARTPTS[voicepart"+i+"]");
  labels.push("[voicepart"+i+"]");
  if(i<pauses.length){parts.push("anullsrc=r=48000:cl=stereo,atrim=duration="+pauses[i].duration+",aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,asetpts=PTS-STARTPTS[silence"+i+"]");labels.push("[silence"+i+"]");}
 }
 parts.push(labels.join("")+"concat=n="+labels.length+":v=0:a=1,apad[dialog]");
 return parts.join(";");
}
export async function renderEdit(video,audio,plan,{ffmpeg=process.env.VMV_FFMPEG_PATH||join(process.cwd(),"node_modules/@ffmpeg-installer/linux-x64/ffmpeg")}={}){
 const dir=await mkdtemp(join(tmpdir(),"vmv-edit-"));try{
 const v=join(dir,"input.mp4"),a=join(dir,"audio.mp3"),out=join(dir,"edit.mp4");
 await Promise.all([writeFile(v,video),writeFile(a,audio)]);
 const withEffects=Array.isArray(plan.effects)&&plan.effects.length>0;
 const fx=join(dir,"effects.wav");
 if(withEffects)await writeFile(fx,effectWav(plan.effects,plan.outputDuration));
 let dimensions={};
 if(plan.camera?.length){
  try{const probe=await command(ffmpeg,["-hide_banner","-i",v,"-frames:v","1","-an","-f","null","-"],{timeout:15000,maxBuffer:1e6});const m=probe.stderr.match(/Video:[^\r\n]*?\b(\d{2,5})x(\d{2,5})\b/);if(m)dimensions={width:Number(m[1]),height:Number(m[2])};}catch{}
 }
 let verifiedPauses=[];
 if(plan.audioPauses?.length){
  try{const probe=await command(ffmpeg,["-hide_banner","-i",a,"-af","silencedetect=noise=-33dB:d=0.18","-f","null","-"],{timeout:20000,maxBuffer:1e6});verifiedPauses=alignAudioPauses(plan.audioPauses,parseAudioSilences(probe.stderr));}catch{} // Never interrupt a word if scan is unavailable.
  plan.verifiedAudioPauses=verifiedPauses;
  if(verifiedPauses.length!==plan.audioPauses.length)plan.audioPauseWarning="Pausa omitida: no se encontró suficiente silencio real; se conservó la voz original.";
 }
 const pauseFilter=dialoguePauseFilter(verifiedPauses),mappedAudio=Boolean(pauseFilter)||withEffects;
 const filter=ffmpegFilter(plan,dimensions)+(pauseFilter?";"+pauseFilter:withEffects?";[1:a]aformat=sample_rates=48000:channel_layouts=stereo,apad[dialog]":"")+(withEffects?";[2:a]aformat=sample_rates=48000:channel_layouts=stereo[fx];[dialog][fx]amix=inputs=2:duration=first:dropout_transition=0,volume=2,alimiter=limit=0.95:level=0[a]":"");
 await command(ffmpeg,["-hide_banner","-loglevel","error","-y","-i",v,"-i",a,...(withEffects?["-i",fx]:[]),"-filter_complex",filter,"-map","[v]","-map",withEffects?"[a]":mappedAudio?"[dialog]":"1:a:0",...(!mappedAudio?["-af","apad"]:[]),"-t",String(plan.outputDuration),"-c:v","libx264","-preset","veryfast","-crf","18","-pix_fmt","yuv420p","-c:a","aac","-b:a","192k","-movflags","+faststart",out],{timeout:120000,maxBuffer:2*1024*1024});
 return await readFile(out);
 }finally{await rm(dir,{recursive:true,force:true});}
}
