import {generateText,Output,jsonSchema} from "ai";
import {execFile} from "node:child_process";
import {promisify} from "node:util";
import {mkdtemp,writeFile,readFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {SMART_EDIT_MODEL,contactSheets} from "./studio-smart-editor.mjs";
import {VIDEO_MODEL,muteMp4} from "./studio-media.mjs";
const run=promisify(execFile), str={type:"string"}, num={type:"number"}, bool={type:"boolean"};
const obj=properties=>({type:"object",additionalProperties:false,required:Object.keys(properties),properties});
const frameSchema=obj({passed:bool,reason:str,correction:str});
const clipSchema=obj({passed:bool,reason:str,correction:str,start:num,end:num,postEnd:num});
const directorSchema=obj({scenes:{type:"array",items:obj({index:{type:"integer"},imagePrompt:str,action:str,duration:{type:"integer",enum:[5,6,7,8,9,10]}})}});
const img=({label,bytes})=>[{type:"text",text:label},{type:"image",image:bytes}];
async function ask(schema,content,generate=generateText){const r=await generate({model:SMART_EDIT_MODEL,messages:[{role:"user",content}],output:Output.object({schema:jsonSchema(schema)}),maxRetries:0,maxOutputTokens:4000,abortSignal:AbortSignal.timeout(100000)});return r.output;}
export function validateScenePlan(plan,turns){
 if(!Array.isArray(plan?.scenes)||plan.scenes.length!==turns.length||turns.length>12)throw Error("Plan de escenas incompleto o mayor a 12 intervenciones.");
 return plan.scenes.map((s,i)=>{const t=turns[i];if(s.index!==i||!s.imagePrompt?.trim()||!s.action?.trim()||s.imagePrompt.length>5000||s.action.length>3500||!Number.isInteger(s.duration)||s.duration<5||s.duration>10||s.duration<t.end-t.start)throw Error("Plan inválido en toma "+(i+1));return {...s,turn:t};});
}
export async function planScenes(p,turns,refs,generate=generateText){
 const prompt=`Plan an original 2D stickman short using one SINGLE continuous shot per existing speech turn, no internal cuts, no multi-character speech sequences. Exact speaker identity and line are immutable. Use a full scene background, coherent geography, matching wardrobe, left/right eyelines, consistent props. Describe a specific initial image that can actually be animated into the action, no later pose in advance. Each clip has one clear subject/speaker and one performable action; use close-ups for speech, two-shot only when interaction or physical joke needs it. Choose duration 5–10 seconds sufficient to speak naturally and finish action. Preserve hook and punchline. Final shot may have a clear silent reaction AFTER last line. Use character masters as exact identities, Leo no protruding nose; no collage, no text. Provide English image prompt and action. Story: ${JSON.stringify({title:p.title,prompt:p.prompt,images:p.images})}. Actual approved dialogue timings: ${JSON.stringify(turns)}.`;
 return validateScenePlan(await ask(directorSchema,[{type:"text",text:prompt},...refs.flatMap(img)],generate),turns);
}
export async function reviewSceneImage(s,refs,candidate,generate=generateText){
 return ask(frameSchema,[{type:"text",text:"Production image gate. Compare character reference masters (identity, proportions, clothing), establish set continuity with preceding approved image if present, then inspect CANDIDATE. PASS if the image is usable to tell the story and animate the planned action. Reject ONLY blocking defects that cannot be corrected by a simple crop or ordinary direction: wrong identity/number, impossible body/prop geometry, contradictory pose or eyeline that makes interaction impossible, incompatible geography, premature reveal, missing essential prop/face/body required for an action, distracting text or collage. Do NOT reject minor aesthetic differences, shot size (a medium close-up is fine instead of a tight close-up if the face is readable), visible sleeves, slightly more room, lighting or harmless style details. Prefer usable natural compositions. Never request a new image when reframing or animation could solve the issue. If unsure and the story still reads, PASS. Report reason and correction in Spanish. If rejected, specify exact minimal change in Spanish or English; preserve everything correct. Shot: "+JSON.stringify(s)},...refs.flatMap(img),...img({label:"CANDIDATE image",bytes:candidate})],generate);
}
export function sceneVideoPayload(s,url,resolution,correction=""){
 return {model_id:VIDEO_MODEL,init_image:[url],duration:s.duration,aspect_ratio:"9:16",resolution,prompt:`One continuous shot, no cuts, exact reference first frame. Same exact 2D characters, face, outfit, room, camera axis and props. ${s.action}. ONLY ${s.turn.speaker} speaks this exact Spanish line naturally once: “${s.turn.text}”. The other character stays silent, mouth closed, looks toward speaker. Start speaking promptly; natural line duration approximately ${(s.turn.end-s.turn.start).toFixed(2)} seconds; after line close mouth. No extra words, text, subtitles, or additional people. ${correction}`};
}
export async function reviewSceneClip(s,refs,video,generate=generateText,extract=contactSheets){
 const boards=await extract(video,{duration:s.duration});
 const q=await ask(clipSchema,[{type:"text",text:`Inspect animation in temporal order. Reject material identity, geometry, continuity or speaker/action defects. Only intended speaker speaks, listener mouth closed. Find OBSERVED continuous speaking start and end in seconds from frames, not target audio timings. If action or speaker is materially wrong reject with specific minimal correction. If final shot includes silent reaction after speaking, postEnd is end of usable reaction; otherwise postEnd=end. Do not invent mouth timings. Return reason in Spanish. Shot: ${JSON.stringify(s)}`},...refs.flatMap(img),...boards.flatMap(b=>[{type:"text",text:`Frames from ${b.start}s, 5 columns x 2 rows, row order, ${b.fps}fps; ignore black padding.`},{type:"image",image:b.image}])],generate);
 const t=s.turn.end-s.turn.start,ratio=t/(q.end-q.start);
 if(q.passed&&(![q.start,q.end,q.postEnd].every(Number.isFinite)||q.start<0||q.end<=q.start||q.end>s.duration+.01||q.postEnd<q.end||q.postEnd>s.duration+.01||ratio<.55||ratio>1.65))return {...q,passed:false,reason:"No hay intervalo hablado utilizable con velocidad natural.",correction:"Make the intended speaker's mouth movement follow only the exact line at natural pace."};
 return q;
}
export async function renderScenes(clips,scenes,audio,audioDuration,{ffmpeg=process.env.VMV_FFMPEG_PATH||join(process.cwd(),"node_modules/@ffmpeg-installer/linux-x64/ffmpeg"),resolution="768p"}={}){
 if(clips.length!==scenes.length||!scenes.every(s=>s.clipReview?.passed))throw Error("Faltan escenas aprobadas.");
 const dir=await mkdtemp(join(tmpdir(),"vmv-scenes-"));try{
  const files=await Promise.all(clips.map(async(b,i)=>{const p=join(dir,i+".mp4");await writeFile(p,b);return p;}));
  const a=join(dir,"voice.mp3"),o=join(dir,"output.mp4");await writeFile(a,audio);
  const w=resolution==="480p"?480:768,h=Math.round(w*16/9/2)*2;let frame=0;
  const last=scenes.at(-1),tail=Math.min(1,Math.max(.35,last.clipReview.postEnd-last.clipReview.end));
  const normalize=`fps=30,scale=${w}:${h}:force_original_aspect_ratio=decrease,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2,setsar=1`;
  const filters=scenes.map((s,i)=>{const q=s.clipReview,t=s.turn,target=t.end-t.start,ratio=target/(q.end-q.start),next=i+1<scenes.length?scenes[i+1].turn.start:audioDuration,frames=Math.round(next*30)-frame;frame+=frames;return `[${i}:v]trim=start=${q.start}:end=${q.end},setpts=(PTS-STARTPTS)*${ratio},${normalize},tpad=start_mode=clone:start_duration=${i===0?t.start:0}:stop_mode=clone:stop_duration=${Math.max(0,next-t.end)+.15},trim=end_frame=${frames},setpts=PTS-STARTPTS[v${i}]`;});
  const l=last.clipReview;
  if(l.postEnd-l.end>=.35)filters.push(`[${clips.length-1}:v]trim=start=${l.end}:end=${l.postEnd},setpts=PTS-STARTPTS,${normalize},tpad=stop_mode=clone:stop_duration=0.15,trim=duration=${tail},setpts=PTS-STARTPTS[tail]`);
  else filters.push(`[${clips.length-1}:v]trim=start=${Math.max(l.start,l.end-.12)}:end=${l.end},setpts=PTS-STARTPTS,${normalize},tpad=stop_mode=clone:stop_duration=${tail},trim=duration=${tail},setpts=PTS-STARTPTS[tail]`);
  filters.push(scenes.map((_,i)=>"[v"+i+"]").join("")+`[tail]concat=n=${scenes.length+1}:v=1:a=0[v]`);
  await run(ffmpeg,["-hide_banner","-loglevel","error","-y",...files.flatMap(f=>["-i",f]),"-i",a,"-filter_complex_threads","1","-filter_complex",filters.join(";"),"-map","[v]","-map",clips.length+":a:0","-af","apad","-t",String(audioDuration+tail),"-c:v","libx264","-preset","veryfast","-crf","19","-pix_fmt","yuv420p","-c:a","aac","-b:a","192k","-movflags","+faststart",o],{timeout:120000,maxBuffer:2e6});
  return {bytes:await readFile(o),duration:audioDuration+tail};
 }finally{await rm(dir,{recursive:true,force:true});}
}
export function silentScene(bytes){return muteMp4(bytes).bytes;}
