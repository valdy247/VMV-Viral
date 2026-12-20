import {videoPayload,VOICES,plain,estimate} from "./studio-media.mjs";
export const trialFiles=["Video_audio_ref_original.mp4","Video_audio_ref_sin_audio.mp4"];
export function trialEligibility(d){
 if(!d||d.phase!=="ready")return null;
 const audio=d.files?.find(f=>f.name==="Dialogo_ElevenLabs.mp3");
 const images=(d.files??[]).filter(f=>/^Imagen_\d+\./.test(f.name)).sort((a,b)=>a.name.localeCompare(b.name));
 const original=d.files?.some(f=>f.name==="Video_original.mp4");
 if(!audio||!original||images.length!==d.p.images.length||!Number.isFinite(d.audioDuration)||d.audioDuration<=0||d.audioDuration>15)return null;
 if(d.trial){
  if(d.trial.status==="paused"&&["trial-wait","trial-drive"].includes(d.trial.resumePhase))return {allowed:true,continue:true,cost:0};
  if(d.trial.status!=="preflight-failed")return null;
 }
 const e=estimate(d.p);
 return {allowed:true,continue:false,cost:Number((e.videoUsd+e.referenceUsd).toFixed(2))};
}
const stamp=s=>{const [h,m,rest]=s.split(":");return Number(h)*3600+Number(m)*60+Number(rest.replace(",","."));};
export function speakerTimeline(dialogue,srtText){
 const blocks=String(srtText??"").trim().split(/\r?\n\r?\n/);
 if(blocks.length!==dialogue.length)return "";
 const name=(v)=>Object.entries(VOICES).find(([,id])=>id===v)?.[0]??("speaker "+(Array.from(new Set(dialogue.map(x=>x.voice))).indexOf(v)+1));
 const lines=[];
 for(let i=0;i<blocks.length;i++){
  const m=blocks[i].match(/^\s*\d+\r?\n(\d\d:\d\d:\d\d,\d{3}) --> (\d\d:\d\d:\d\d,\d{3})/);
  if(!m)return "";const a=stamp(m[1]),b=stamp(m[2]);if(!Number.isFinite(a)||b<=a||b>15.15)return "";
  lines.push(a.toFixed(3)+"–"+b.toFixed(3)+" s: "+name(dialogue[i].voice)+": "+plain(dialogue[i].text));
 }
 return lines.join("\n");
}
export function audioTrialPayload(p,urls,audioUrl,srtText,duration){
 // Remove estimated shot timestamps; the supplied MP3 is authoritative.
 const prompt=p.prompt.replace(/\b15\s*[–-]\s*20\s*second/gi,"15-second").replace(/(Scene\s+\d+)\s*\([^\n)]*seconds?\)/gi,"$1");
 const timeline=speakerTimeline(p.dialogue,srtText);
 const suffix="\n\nAUDIO REFERENCE — highest priority: Use the attached original Spanish ElevenLabs MP3 as the only timing and dialogue master. Do not create, replace, dub or improvise speech, music or sound effects. Animate the exact characters to the supplied audio, with mouth motion exclusively on the active speaker; all other mouths remain closed. Cut to the speaker only as their turn starts; preserve the visual staging, environment, 2D identities and reactions. Ignore any approximate shot times in the earlier prompt. Match the original phonemes, pauses, emotions and speaker order. After "+duration.toFixed(3)+" seconds, hold a silent comedic reaction until 15 seconds. If the model always returns native audio, do not invent new audio; the returned audio track will be discarded.\n"+(timeline?"Verified speaker timeline:\n"+timeline:"Follow the supplied audio timing directly; no invented timing.");
 return {...videoPayload({...p,prompt:prompt+suffix},urls),init_audio:audioUrl};
}
