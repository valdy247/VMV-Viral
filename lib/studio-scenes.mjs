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
const frameSchema=obj({passed:bool,reason:str,correction:str,motionPrompt:str});
const clipSchema=obj({passed:bool,reason:str,correction:str,start:num,end:num,postEnd:num,loopSafe:bool,speech:{type:"array",items:obj({start:num,end:num,loopSafe:bool})},silent:{type:"array",items:obj({start:num,end:num})}});
const directorSchema=obj({scenes:{type:"array",items:obj({index:{type:"integer"},setId:str,layout:str,camera:str,imagePrompt:str,action:str,pauseAfter:num,pauseReason:str,duration:{type:"integer",enum:[5,6,7,8,9,10]}})}});
const img=({label,bytes})=>[{type:"text",text:label},{type:"image",image:bytes}];
async function ask(schema,content,generate=generateText){const r=await generate({model:SMART_EDIT_MODEL,messages:[{role:"user",content}],output:Output.object({schema:jsonSchema(schema)}),maxRetries:0,maxOutputTokens:schema===directorSchema?10000:4000,abortSignal:AbortSignal.timeout(100000)});return r.output;}
export function validateScenePlan(plan,turns){
 if(!Array.isArray(plan?.scenes)||plan.scenes.length!==turns.length||turns.length>12)throw Error("Plan de escenas incompleto o mayor a 12 intervenciones.");
 return plan.scenes.map((s,i)=>{const t=turns[i];if(s.index!==i||!s.imagePrompt?.trim()||!s.action?.trim()||s.imagePrompt.length>5000||s.action.length>3500||!Number.isInteger(s.duration)||s.duration<5||s.duration>10||s.duration<t.end-t.start)throw Error("Plan inválido en toma "+(i+1));return {...s,turn:t};});
}
export async function planScenes(p,turns,refs,generate=generateText){
 const prompt=`Plan an original 2D stickman short using one SINGLE continuous shot per existing speech turn, no internal cuts, no multi-character speech sequences. Exact speaker identity and line are immutable. For each set assign a stable setId, a fixed layout with positions of furniture, doors, actors, facing directions, and camera axis; repeat layout facts consistently. Describe camera location, direction, framing and ONLY the visible background in camera. If bed is in front of Leo with Luna on it, a reverse shot of Leo must show the wall or door behind him, not the bed. Use rich, concrete image prompts (several detailed paragraphs when useful), exact clothing, body proportions, full set dressing, lighting, facial expressions, and physically possible actions. Preserve gaze toward the actual conversation partner; no addressing camera or wall. The opening reference frame must show naturally closed mouths so it can serve as a silent hold. Avoid floating or detached head, missing limbs, malformed faces, duplicated characters and warped props. Use a full scene background, coherent geography, matching wardrobe, left/right eyelines, consistent props. Describe a specific initial image that can actually be animated into the action, no later pose in advance. Each clip has one clear subject/speaker and one performable action; establish the physical situation in the FIRST shot with a readable medium-wide view of both characters, their position relative to each other and the essential props; no floating head or speaker talking to camera. Fix a 180-degree axis with explicit left/right positions, gaze and background before any close-up. In a close-up of a character talking to another person, put the camera near the listener looking toward the speaker; show the listener shoulder or partial silhouette when necessary, and never place a prop behind the speaker if the established geography puts it in front or to the side. Never change camera angle in a way that contradicts the master. Use close-ups only when the relation is already established. Choose duration 5–10 seconds sufficient to speak naturally and finish action. Preserve hook and punchline. Normal dialogue follows immediately with its natural recorded rhythm; pauseAfter MUST be 0 and pauseReason empty by default. Exceptionally, if the story actually needs a brief silent beat for a specific visual action, reaction, time/location transition or comedic reveal BETWEEN two complete spoken lines, request pauseAfter as the desired TOTAL gap (0.3–1.25 seconds), not extra time, with a concrete pauseReason naming what the audience needs to see. Usually zero pauses, occasionally one, no more than two in an entire story. Never add pauses just because a character finished speaking, never pad to a target duration; avoid artificial silence or repeating this at each exchange. The existing natural gap counts toward the desired beat. No pause after the final line (the normal ending handles it). Final shot may have a clear silent reaction AFTER last line. Use character masters as exact identities, Leo no protruding nose; no collage, no text. Provide English image prompt and action. Story: ${JSON.stringify({title:p.title,prompt:p.prompt,images:p.images})}. Actual approved dialogue timings: ${JSON.stringify(turns)}.`;
 return validateScenePlan(await ask(directorSchema,[{type:"text",text:prompt},...refs.flatMap(img)],generate),turns);
}
export async function reviewSceneImage(s,refs,candidate,generate=generateText){
 return ask(frameSchema,[{type:"text",text:"Production image gate. Compare character reference masters (identity, proportions, clothing), establish set continuity with preceding approved image if present, then inspect CANDIDATE. Story geography is not a cosmetic detail: reject a first shot that fails to establish the required two-person interaction, direct camera address when the speaker is talking to another character, reversed eyelines, and a bed or other essential prop on the wrong side of the actors. Compare to the wide master shot if supplied. PASS if the image is usable to tell the story and animate the planned action. Reject ONLY blocking defects that cannot be corrected by a simple crop or ordinary direction: wrong identity/number, impossible body/prop geometry, contradictory pose or eyeline that makes interaction impossible, incompatible geography, premature reveal, missing essential prop/face/body required for an action, distracting text or collage. Do NOT reject minor aesthetic differences, shot size (a medium close-up is fine instead of a tight close-up if the face is readable), visible sleeves, slightly more room, lighting or harmless style details. Prefer usable natural compositions. Never request a new image when reframing or animation could solve the issue. If unsure and the story still reads, PASS. Require naturally closed mouths in the still. On PASS also return motionPrompt in English written from what is actually present in this candidate: exact initial pose, camera, actual eyeline and feasible motions, not hypothetical staging. Specify no body or face deformation and which person speaks. On failure motionPrompt is empty. Report reason and correction in Spanish. If rejected, specify exact minimal change in Spanish or English; preserve everything correct. Shot: "+JSON.stringify(s)},...refs.flatMap(img),...img({label:"CANDIDATE image",bytes:candidate})],generate);
}
export function sceneVideoPayload(s,url,resolution,correction=""){
 return {model_id:VIDEO_MODEL,init_image:[url],duration:s.duration,aspect_ratio:"9:16",resolution,prompt:`One continuous shot, no cuts, exact reference first frame. Same exact 2D characters, face, outfit, room, camera axis and props. Never look at the viewer; gaze toward the other character in the established position. Keep the camera stable and the original geography. Natural blinking and pauses are welcome; the editor will retime the picture to the original audio. ${s.motionPrompt||s.action}. ONLY ${s.turn.speaker} speaks this exact Spanish line naturally once: “${s.turn.text}”. The other character stays silent, mouth closed, looks toward speaker. Start speaking promptly; natural line duration approximately ${(s.turn.end-s.turn.start).toFixed(2)} seconds; after line close mouth. No extra words, text, subtitles, or additional people. ${correction}`};
}
export async function reviewSceneClip(s,refs,video,generate=generateText,extract=contactSheets){
 const boards=await extract(video,{duration:s.duration});
 const q=await ask(clipSchema,[{type:"text",text:`Inspect animation in temporal order as an editor selecting usable footage, NOT as a literal prompt compliance grader. The result is a source clip which will be trimmed, retimed and muted. PASS if a usable segment shows the right character, identity, intended interaction, and enough visible mouth movement for the actual line. A short line such as "Dos" or "Sí" needs only roughly 0.4–0.8 seconds of usable speaking footage, not the whole 5-second clip. Slight hand/phone motion, blinking, posture variations, or natural secondary gestures are NOT blockers unless they break the story's meaning or physical continuity. If the wrong character moves their mouth outside the usable speaking interval, EXCLUDE those frames from speech and silent; do NOT reject. ONLY reject when no safe subset of frames and ordinary edits can tell the required action. If necessary choose just the best short mouth-motion window; mark loopSafe only when appropriate. Only intended speaker speaks in SELECTED intervals; listener mouth closed in SELECTED intervals. Find OBSERVED speaking start and end and all distinct speech bursts in the speech array, including normal interruptions and pauses, based on frames not target audio. Return silent array of observed intervals when ALL visible mouths are naturally closed (including reaction/hold). Do not label mouth movement as silence. Do NOT reject because of extra mouth movements, gaps, wrong native words, speech duration or late/early timing; the editor will trim, retime and cut them against the real dubbing. Reject ONLY when the usable segment itself has a material identity or geometry error, wrong interlocutor or essential story action, wrong speaker, or no useful mouth movement. Do not reject a clip because an unneeded later part has an error or a prop shifts naturally. If final shot includes silent reaction after speaking, postEnd is end of usable reaction; otherwise postEnd=end. Mark loopSafe true for a speech burst ONLY if it has steady camera/background, correct visible speaker, silent listener, small repeatable mouth/facial motions, no walking, irreversible gesture, object movement, major head or body movement, contact or reveal. A forward/reverse edit must not make the story physically run backward. Mark whole-shot loopSafe only if the entire selected interval is safe. The editor may reuse a safe interval forward and backward to extend speaking time, or trim it. Do not invent mouth timings. Return reason in Spanish. Shot: ${JSON.stringify(s)}`},...refs.flatMap(img),...boards.flatMap(b=>[{type:"text",text:`Frames from ${b.start}s, 5 columns x 2 rows, row order, ${b.fps}fps; ignore black padding.`},{type:"image",image:b.image}])],generate);
 const t=s.turn.end-s.turn.start,ratio=t/(q.end-q.start);
 if(q.passed&&(![q.start,q.end,q.postEnd].every(Number.isFinite)||q.start<0||q.end<=q.start||q.end>s.duration+.01||q.postEnd<q.end||q.postEnd>s.duration+.01))return {...q,passed:false,reason:"No se localizaron fotogramas utilizables del personaje hablando.",correction:"Make the intended speaker's mouth movement follow only the exact line at natural pace."};
 return q;
}
export function parseSilences(stderr,duration){const out=[];let start=null;for(const line of String(stderr).split(/\r?\n/)){const a=line.match(/silence_start:\s*([\d.]+)/),b=line.match(/silence_end:\s*([\d.]+)/);if(a)start=Number(a[1]);if(b&&start!==null){out.push({start,end:Number(b[1])});start=null;}}if(start!==null)out.push({start,end:duration});return out;}
// A pause is an exceptional narrative beat. Preserve all original samples; never
// remove speech or add time at ordinary exchanges. Existing natural gaps count.
export function planNarrativePauses(scenes,audioDuration,silences=[]){
 const pauses=[],turns=[];let offset=0,remaining=2;
 for(let i=0;i<scenes.length;i++){
  const s=scenes[i],t=s.turn,next=scenes[i+1]?.turn;
  turns.push({...t,start:t.start+offset,end:t.end+offset});
  const desired=Number(s.pauseAfter),reason=typeof s.pauseReason==="string"?s.pauseReason.trim():"";
  if(!next||!reason||!Number.isFinite(desired)||desired<.3||pauses.length>=2||remaining<.15||next.start<t.end||next.start>audioDuration)continue;
  const gap=next.start-t.end,seconds=Math.round(Math.min(1.25,remaining,Math.max(0,Math.min(desired,1.25)-gap))*1000)/1000;
  if(seconds<.15)continue;
  // Prefer a detected silence inside the aligned inter-turn gap, otherwise use
  // the verified word-alignment boundary. No samples are skipped or overwritten.
  const quiet=silences.map(g=>({start:Math.max(t.end,g.start),end:Math.min(next.start,g.end)})).filter(g=>g.end>=g.start).sort((a,b)=>(b.end-b.start)-(a.end-a.start))[0];
  const at=quiet?(quiet.start+quiet.end)/2:(t.end+next.start)/2;
  if(!Number.isFinite(at)||at<=0||at>=audioDuration)continue;
  pauses.push({after:i,at,seconds,reason:reason.slice(0,240)});
  offset+=seconds;remaining-=seconds;
 }
 const shift=t=>pauses.filter(p=>p.at<=t).reduce((n,p)=>n+p.seconds,0);
 const shifted=silences.map(g=>({start:g.start+shift(g.start),end:g.end+shift(g.end)}));
 let added=0;for(const p of pauses){shifted.push({start:p.at+added,end:p.at+added+p.seconds});added+=p.seconds;}
 const merged=[];for(const g of shifted.sort((a,b)=>a.start-b.start)){const last=merged.at(-1);if(last&&g.start<=last.end+.002)last.end=Math.max(last.end,g.end);else merged.push({...g});}
 return {pauses,turns,silences:merged,duration:audioDuration+offset};
}
export function sceneCuts(s,silences,start,end){
 const q=s.clipReview,source=(q.speech??[]).filter(x=>Number.isFinite(x.start)&&Number.isFinite(x.end)&&x.end-x.start>=.13&&x.start>=q.start-.01&&x.end<=q.end+.01).sort((a,b)=>a.start-b.start);
 const target=[];let at=start;
 for(const g of silences.filter(g=>g.end>start&&g.start<end)){const a=Math.max(start,g.start),b=Math.min(end,g.end);if(a-at>=.13)target.push({start:at,end:a});at=Math.max(at,b);}
 if(end-at>=.13)target.push({start:at,end});
 const fallback=[{start:q.start,end:q.end,from:start,to:end,loopSafe:q.loopSafe===true}];
 if(Array.isArray(q.silent)){
  const usable=source.length?source:[{start:q.start,end:q.end,loopSafe:q.loopSafe===true}];
  const quiet=q.silent.filter(x=>Number.isFinite(x.start)&&Number.isFinite(x.end)&&x.start>=0&&x.end<=s.duration+.01&&x.end-x.start>=.034);
  const out=[];let cursor=start;
  const hold=(from,to,near)=>{if(to-from<.034)return;const best=[...quiet].sort((a,b)=>Math.abs(a.start-near)-Math.abs(b.start-near))[0];if(best)out.push({start:best.start,end:best.end,from,to,loopSafe:false,quiet:true});else out.push({start:0,end:1,from,to,loopSafe:false,still:true});};
  target.forEach((t,i)=>{
   const a=Math.min(usable.length-1,Math.floor(i*usable.length/Math.max(1,target.length))),b=Math.max(a+1,Math.floor((i+1)*usable.length/Math.max(1,target.length)));
   const group=usable.slice(a,b);hold(cursor,t.start,group[0].start);
   const length=group.reduce((n,v)=>n+v.end-v.start,0);let from=t.start,used=0;
   group.forEach((v,j)=>{used+=v.end-v.start;const to=j===group.length-1?t.end:t.start+(t.end-t.start)*used/length;
    // Skip intervals too small to render a frame; the next usable interval absorbs that time.
    if(Math.round(to*30)>Math.round(from*30)){out.push({start:v.start,end:v.end,from,to,loopSafe:v.loopSafe===true});from=to;}
   });cursor=t.end;
  });
  hold(cursor,end,usable.at(-1).end);
  return out.length?out:fallback;
 }
 if(source.length!==target.length||source.length<1||source.some((x,i)=>i>0&&source[i-1].end>x.start))return fallback;
 const cuts=[];let cursor=start;
 const add=(a,b,from,to,loopSafe=false)=>{if(Math.round(to*30)>Math.round(from*30)&&b-a>=.033)cuts.push({start:a,end:b,from,to,loopSafe});};
 target.forEach((t,i)=>{
  const v=source[i];if(t.start-cursor>=.034){let a=i?source[i-1].end:Math.max(q.start,v.start-.12),b=v.start;if(b-a<.04){a=Math.max(q.start,v.start-.10);b=Math.min(q.end,a+.1);}add(a,b,cursor,t.start);}
  add(v.start,v.end,t.start,t.end,v.loopSafe===true);cursor=t.end;
 });
 if(end-cursor>=.034){const v=source.at(-1);let a=v.end,b=Math.min(s.duration,Math.max(v.end+.1,q.postEnd));if(b-a<.04){a=Math.max(q.start,v.end-.10);b=v.end;}add(a,b,cursor,end);}
 if(!cuts.length||Math.abs(cuts[0].from-start)>.035||Math.abs(cuts.at(-1).to-end)>.035||cuts.some((c,i)=>i>0&&Math.abs(c.from-cuts[i-1].to)>.035))return fallback;
 return cuts;
}
// Edit picture only. For safe stationary talking footage, favor a continuous
// forward/reverse loop over extreme slowing, without ever reversing story action.
export function chooseVisualPasses(c,targetSeconds,{followedBySameShot=false}={}){
 const length=c.end-c.start;
 if(!Number.isFinite(length)||length<=0||!Number.isFinite(targetSeconds)||targetSeconds<=0)throw Error("Intervalo visual inválido.");
 if(c.loopSafe===true&&length>=.45&&targetSeconds/length>1.5){
  let n=Math.min(4,Math.max(2,Math.ceil(targetSeconds/(length*1.25))));
  if(followedBySameShot&&n%2===0&&n<4)n++;
  // Each pass plays at the same rate; alternating direction keeps adjacent edges continuous.
  return Array.from({length:n},(_,i)=>({start:c.start,end:c.end,reverse:i%2===1,seconds:targetSeconds/n,method:"ping-pong"}));
 }
 if(c.loopSafe===true&&targetSeconds/length<.8){
  return [{start:c.start,end:c.start+targetSeconds,reverse:false,seconds:targetSeconds,method:"trim"}];
 }
 return [{start:c.start,end:c.end,reverse:false,seconds:targetSeconds,method:"retime"}];
}
export async function renderScenes(clips,scenes,audio,audioDuration,{ffmpeg=process.env.VMV_FFMPEG_PATH||join(process.cwd(),"node_modules/@ffmpeg-installer/linux-x64/ffmpeg"),resolution="768p",images=[]}={}){
 if(clips.length!==scenes.length||!scenes.every(s=>s.clipReview?.passed))throw Error("Faltan escenas aprobadas.");
 const dir=await mkdtemp(join(tmpdir(),"vmv-scenes-"));try{
  const files=await Promise.all(clips.map(async(b,i)=>{const p=join(dir,i+".mp4");await writeFile(p,b);return p;}));
  const stills=await Promise.all(images.map(async(b,i)=>{const p=join(dir,"still-"+i+".png");await writeFile(p,b);return p;}));
  const a=join(dir,"voice.mp3"),o=join(dir,"output.mp4");await writeFile(a,audio);
  const w=resolution==="480p"?480:768,h=Math.round(w*16/9/2)*2;let frame=0;
  const last=scenes.at(-1),tail=Math.min(2.5,Math.max(.35,last.clipReview.postEnd-last.clipReview.end));
  const normalize=`fps=30,scale=${w}:${h}:force_original_aspect_ratio=decrease,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2,setsar=1`;
  let silences=[];
  try{const diag=await run(ffmpeg,["-hide_banner","-i",a,"-af","silencedetect=noise=-35dB:d=0.12","-f","null","-"],{timeout:20000,maxBuffer:2e6});silences=parseSilences(diag.stderr,audioDuration);}catch{}
  const rhythm=planNarrativePauses(scenes,audioDuration,silences);
  const originalDuration=audioDuration;
  audioDuration=rhythm.duration;silences=rhythm.silences;
  scenes=scenes.map((s,i)=>({...s,turn:rhythm.turns[i]}));
  const filters=[];
  scenes.forEach((s,i)=>{
   const q=s.clipReview,t=s.turn,next=i+1<scenes.length?scenes[i+1].turn.start:audioDuration;
   const targetStart=i===0?0:t.start;
   const targetEnd=next;
   const cuts=sceneCuts(s,silences,targetStart,targetEnd);
   let cursor=frame;
   cuts.forEach((c,j)=>{
    const endFrame=j===cuts.length-1?Math.round(targetEnd*30):Math.round(c.to*30),count=endFrame-cursor;cursor=endFrame;
    if(count<1)return;
    const duration=count/30;
    if(c.still&&stills[i]){filters.push(`[${clips.length+1+i}:v]${normalize},tpad=stop_mode=clone:stop_duration=${duration+.1},trim=end_frame=${count},setpts=PTS-STARTPTS[s${i}_${j}]`);return;}
    const passes=chooseVisualPasses(c,duration,{followedBySameShot:j<cuts.length-1});
    let prev=0;
    passes.forEach((pass,k)=>{
     const until=Math.round((k+1)*count/passes.length),frames=until-prev;prev=until;
     const ratio=(frames/30)/(pass.end-pass.start);
     filters.push(`[${i}:v]trim=start=${pass.start}:end=${pass.end},setpts=PTS-STARTPTS${pass.reverse?",reverse,setpts=PTS-STARTPTS":""},setpts=(PTS-STARTPTS)*${ratio},${normalize},tpad=stop_mode=clone:stop_duration=0.15,trim=end_frame=${frames},setpts=PTS-STARTPTS[p${i}_${j}_${k}]`);
    });
    filters.push(passes.map((_,k)=>`[p${i}_${j}_${k}]`).join("")+`concat=n=${passes.length}:v=1:a=0[s${i}_${j}]`);
   });
   const labels=cuts.map((c,j)=>"[s"+i+"_"+j+"]").join("");
   filters.push(labels+`concat=n=${cuts.length}:v=1:a=0[v${i}]`);
   frame=Math.round(targetEnd*30);
  });
  const l=last.clipReview;
  if(Array.isArray(l.silent)&&!l.silent.some(x=>x.start>=l.end-.1&&x.end-x.start>=.35)&&stills.at(-1))filters.push(`[${clips.length+stills.length}:v]${normalize},tpad=stop_mode=clone:stop_duration=${tail+.1},trim=duration=${tail},setpts=PTS-STARTPTS[tail]`);
  else if(l.postEnd-l.end>=.35)filters.push(`[${clips.length-1}:v]trim=start=${l.end}:end=${l.postEnd},setpts=PTS-STARTPTS,${normalize},tpad=stop_mode=clone:stop_duration=0.15,trim=duration=${tail},setpts=PTS-STARTPTS[tail]`);
  else filters.push(`[${clips.length-1}:v]trim=start=${Math.max(l.start,l.end-.12)}:end=${l.end},setpts=PTS-STARTPTS,${normalize},tpad=stop_mode=clone:stop_duration=${tail},trim=duration=${tail},setpts=PTS-STARTPTS[tail]`);
  filters.push(scenes.map((_,i)=>"[v"+i+"]").join("")+`[tail]concat=n=${scenes.length+1}:v=1:a=0[v]`);
  let audioMap=[ "-map",clips.length+":a:0","-af","apad"];
  if(rhythm.pauses.length){
   let previous=0;const labels=[];
   [...rhythm.pauses,{at:originalDuration,seconds:0}].forEach((pause,i)=>{
    const label="a"+i;labels.push("["+label+"]");
    filters.push(`[${clips.length}:a]atrim=start=${previous}:end=${pause.at},asetpts=PTS-STARTPTS,aresample=48000${pause.seconds?",apad=pad_len="+Math.round(pause.seconds*48000):""}[${label}]`);
    previous=pause.at;
   });
   filters.push(labels.join("")+`concat=n=${labels.length}:v=0:a=1,apad[voice]`);
   audioMap=["-map","[voice]"];
  }
  await run(ffmpeg,["-hide_banner","-loglevel","error","-y",...files.flatMap(f=>["-i",f]),"-i",a,...stills.flatMap(f=>["-i",f]),"-filter_complex_threads","1","-filter_complex",filters.join(";"),"-map","[v]",...audioMap,"-t",String(audioDuration+tail),"-c:v","libx264","-preset","veryfast","-crf","19","-pix_fmt","yuv420p","-c:a","aac","-b:a","192k","-movflags","+faststart",o],{timeout:120000,maxBuffer:2e6});
  return {bytes:await readFile(o),duration:audioDuration+tail,turns:rhythm.turns,pauses:rhythm.pauses};
 }finally{await rm(dir,{recursive:true,force:true});}
}
export function silentScene(bytes){return muteMp4(bytes).bytes;}
