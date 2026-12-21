import {generateText,Output,jsonSchema} from "ai";
import {contactSheets,SMART_EDIT_MODEL} from "./studio-smart-editor.mjs";
import {videoPayload,VOICES,plain} from "./studio-media.mjs";
import {execFile} from "node:child_process";
import {promisify} from "node:util";
import {mkdtemp,writeFile,readFile,rm} from "node:fs/promises";
import {join} from "node:path";
import {tmpdir} from "node:os";
const run=promisify(execFile);
export const AUTO_EDIT_FILE="Video_edicion_autonoma.mp4";
export const AUTO_SOURCE="Material_autonomo.mp4";
export const REGEN_FILE="Video_regenerado.mp4";
export function repairEligible(d){return d.autonomy?.status==="idle"&&d.p.autoEdit&&Boolean(d.edit?.issue||(!d.edit?.review?.passed&&d.edit?.review?.issues?.length));}
export function beginRepair(d){return {...d,phase:"auto-plan",autonomy:{...d.autonomy,status:"planning",previous:d.edit}};}
const str={type:"string"};
const shotSchema={type:"object",additionalProperties:false,required:["reason","imagePrompt","videoPrompt","referenceIndex"],properties:{reason:str,imagePrompt:str,videoPrompt:str,referenceIndex:{type:"integer"}}};
const schema={type:"object",additionalProperties:false,required:["mode","reason","shots"],properties:{mode:{type:"string",enum:["none","support","regenerate"]},reason:str,shots:{type:"array",items:shotSchema}}};
export function validateDecision(q,count){
 if(!q||!["none","support","regenerate"].includes(q.mode)||typeof q.reason!=="string"||!q.reason.trim()||q.reason.length>1500||!Array.isArray(q.shots))throw Error("Decisión de reparación inválida.");
 const limits={none:[0,0],support:[1,2],regenerate:[1,1]},[lo,hi]=limits[q.mode];
 if(q.shots.length<lo||q.shots.length>hi)throw Error("Presupuesto de reparación excedido.");
 for(const s of q.shots){if(!Number.isInteger(s.referenceIndex)||s.referenceIndex<0||s.referenceIndex>=count||typeof s.reason!=="string"||!s.reason.trim()||s.reason.length>1000||typeof s.videoPrompt!=="string"||!s.videoPrompt.trim()||s.videoPrompt.length>16000||typeof s.imagePrompt!=="string"||s.imagePrompt.length>8000)throw Error("Toma de reparación inválida.");}
 return q;
}
export async function planAutonomousRepair(video,p,edit,{generate=generateText,extract=contactSheets}={}){
 const boards=await extract(video);
 const prompt=`You are a cost-conscious 2D cartoon director. Inspect actual original 15-second source footage and editor findings. Choose NONE if editing can salvage it with a silent beat, better cut, natural pause, sound effect or reframing, or if evidence is inconclusive; SUPPORT if one or two precise 5-second shots can fix a transition, missing speaking character, reaction, insert, or visual reveal; REGENERATE only when a specific serious defect makes the entire original footage unusable (wrong character identity, irreparable wrong locations or speaker sequences, missing core joke). Do not regenerate merely for minor polish. Choose one strategy ONLY. Never change the approved dialogue or character identities. Leo has a flat white oval face with NO protruding nose; Luna retains her exact reference. Require intentional eyelines and coherent body orientation between interlocutors; verify identities, number, age and distinguishing features against the story and the final reveal. Keep exact backgrounds and costumes; use no native audio in the final edit, no subtitles. For each support shot supply one exact 5-second video prompt, specific action, mouth movement only for correct speaker, intended place in story; referenceIndex is zero-based existing shot. For regenerate provide complete corrected 15-second video prompt with exact dialogue, speaker and timings, shot directions and a fix for the observed problem. Supply imagePrompt only if existing reference is insufficient; one new image per shot at most; otherwise empty string. Do not invent defects. Return concise reason grounded in visual evidence. Existing story: ${JSON.stringify({title:p.title,dialogue:p.dialogue,prompt:p.prompt,images:p.images})}. Editor findings: ${JSON.stringify({issue:edit.issue,review:edit.review,coverage:edit.plan?.speakingCoverage,spokenTurns:edit.turns})}.`;
 const r=await generate({model:SMART_EDIT_MODEL,messages:[{role:"user",content:[{type:"text",text:prompt},...boards.flatMap(b=>[{type:"text",text:"Source frames at "+b.start+"s, 4fps, read row by row."},{type:"image",image:b.image}])]}],output:Output.object({schema:jsonSchema(schema)}),maxRetries:0,maxOutputTokens:3800,abortSignal:AbortSignal.timeout(90000)});
 return validateDecision(r.output,p.images.length);
}
export function autonomousPayload(p,decision,index,urls){
 validateDecision(decision,p.images.length);
 const shot=decision.shots[index];if(!shot)throw Error("No queda una toma autorizada.");
 const full=decision.mode==="regenerate";if(urls.length!==(full?p.images.length:1))throw Error("Referencias incorrectas.");
 const dialogue=full&&Array.isArray(p.dialogue)?"\nApproved Spanish dialogue, exact order and speakers:\n"+p.dialogue.map((t,i)=>(i+1)+". "+(Object.entries(VOICES).find(([,id])=>id===t.voice)?.[0]??"speaker-"+([...new Set(p.dialogue.map(x=>x.voice))].indexOf(t.voice)+1))+": "+plain(t.text)).join("\n"):"";
 return {...videoPayload({...p,images:urls,prompt:shot.videoPrompt+dialogue},urls),duration:full?15:5};
}
export function finishRepair(d,status,error=null){
 const a=d.autonomy,previous=a.previous??{},initial=d.files.some(f=>f.name==="Video_edicion_automatica.mp4"),candidate=d.files.some(f=>f.name===AUTO_EDIT_FILE);
 const useNew=status==="completed"&&candidate;
 const approvedPrevious=initial&&previous.review?.passed===true;
 const edit=useNew?d.edit:approvedPrevious?previous:d.edit;
 const type=d.phase==="auto-image"?"image":d.phase==="auto-video-start"?"video":null;
 const attempts=status==="uncertain"&&type&&!a.attempts.some(x=>x.index===a.index&&x.type===type)?[...a.attempts,{index:a.index,type,state:"uncertain"}]:a.attempts;
 return {...d,phase:useNew||approvedPrevious?"edit-outro":"edit-failure-report",autonomy:{...a,previous:undefined,status,error,attempts,candidateReview:d.edit?.review,selected:useNew?AUTO_EDIT_FILE:approvedPrevious?"Video_edicion_automatica.mp4":null},edit:{...edit,status:useNew||approvedPrevious?"appending":"needs-review",error:edit.error??error,selectedFile:useNew?AUTO_EDIT_FILE:approvedPrevious?"Video_edicion_automatica.mp4":null}};
}
export async function combineRepairSources(inputs,{ffmpeg=process.env.VMV_FFMPEG_PATH||join(process.cwd(),"node_modules/@ffmpeg-installer/linux-x64/ffmpeg"),resolution="768p",durations=null}={}){
 if(inputs.length<2||inputs.length>(durations?4:3))throw Error("Cantidad de fuentes inválida.");
 const dir=await mkdtemp(join(tmpdir(),"vmv-auto-"));
 try{
 const paths=await Promise.all(inputs.map(async(b,i)=>{const p=join(dir,i+".mp4");await writeFile(p,b);return p;}));
 const w=resolution==="480p"?480:768,h=Math.round(w*16/9/2)*2;
 const filters=paths.map((_,i)=>`[${i}:v]fps=30,scale=${w}:${h}:force_original_aspect_ratio=decrease,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2,setsar=1,tpad=stop_mode=clone:stop_duration=0.15,trim=duration=${durations?.[i]??(i===0?15:5)},setpts=PTS-STARTPTS[v${i}]`).join(";")+";"+paths.map((_,i)=>"[v"+i+"]").join("")+`concat=n=${paths.length}:v=1:a=0[v]`;
 const out=join(dir,"combined.mp4");
 await run(ffmpeg,["-hide_banner","-loglevel","error","-y",...paths.flatMap(p=>["-i",p]),"-filter_complex_threads","1","-filter_complex",filters,"-map","[v]","-an","-c:v","libx264","-preset","ultrafast","-crf","22","-pix_fmt","yuv420p","-movflags","+faststart",out],{timeout:90000,maxBuffer:1e6});
 // Decode and count frames; do not use a misleading source timeline.
 const probe=await run(ffmpeg,["-hide_banner","-i",out,"-map","0:v","-an","-f","null","-"],{timeout:45000,maxBuffer:1e6});
 const frames=[...probe.stderr.matchAll(/frame=\s*(\d+)/g)].at(-1)?.[1];
 if(Number(frames)!==(durations?durations.reduce((a,b)=>a+b,0):15+5*(inputs.length-1))*30)throw Error("Duración de material auxiliar inesperada.");
 return readFile(out);
 }finally{await rm(dir,{recursive:true,force:true});}
}

