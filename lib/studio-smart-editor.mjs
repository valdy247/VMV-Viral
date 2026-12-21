import {generateText,Output,jsonSchema} from "ai";
import {execFile} from "node:child_process";
import {promisify} from "node:util";
import {mkdtemp,writeFile,readFile,readdir,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {SFX_KINDS,mapEffects} from "./studio-sfx.mjs";
import {RETENTION_GUIDE} from "./studio-retention.mjs";
import {CAMERA_GUIDE,CAMERA_KINDS,mapCamera} from "./studio-cinema.mjs";
const run=promisify(execFile);
export const SMART_EDIT_MODEL="openai/gpt-6.2-sol";
const fps=4,cols=5,rows=2,perBoard=cols*rows;
const round=n=>Math.round(n*1000)/1000;
const n= {type:"number"},s={type:"string"},i={type:"integer"};
const obj=(properties)=>({type:"object",additionalProperties:false,required:Object.keys(properties),properties});
const clipSchema=obj({sourceStart:n,sourceEnd:n,targetSeconds:n,kind:{type:"string",enum:["speaking","reaction","insert"]},visibleSpeaker:s,confidence:n,reason:s});
const planSchema=obj({beats:{type:"array",items:obj({afterTurn:i,clip:clipSchema})},postRoll:{type:"array",items:clipSchema},turns:{type:"array",items:obj({index:i,speaker:s,clips:{type:"array",items:clipSchema}})},effects:{type:"array",items:obj({kind:{type:"string",enum:SFX_KINDS},sourceTime:n,confidence:n,reason:s})},camera:{type:"array",items:obj({turnIndex:i,clipIndex:i,kind:{type:"string",enum:CAMERA_KINDS},anchorX:n,anchorY:n,confidence:n,reason:s})}});
const qualitySchema=obj({passed:{type:"boolean"},issues:{type:"array",items:obj({time:n,description:s})},summary:s});
export async function contactSheets(video,{duration=25,ffmpeg=process.env.VMV_FFMPEG_PATH||join(process.cwd(),"node_modules/@ffmpeg-installer/linux-x64/ffmpeg")}={}){
 const dir=await mkdtemp(join(tmpdir(),"vmv-frames-"));
 try{
  const input=join(dir,"input.mp4");await writeFile(input,video);
  const sampleRate=duration>25?Math.max(.5,Math.min(fps,100/duration)):fps;
  await run(ffmpeg,["-hide_banner","-loglevel","error","-y","-i",input,"-an","-t",String(duration),"-vf",`fps=${sampleRate},scale=240:-2,tile=${cols}x${rows}`,"-q:v","3",join(dir,"board-%02d.jpg")],{timeout:30000,maxBuffer:1e6});
  const names=(await readdir(dir)).filter(x=>/^board-\d+\.jpg$/.test(x)).sort();
  if(!names.length||names.length>10)throw Error("No hay fotogramas fiables.");
  return Promise.all(names.map(async(name,idx)=>({image:await readFile(join(dir,name)),start:idx*perBoard/sampleRate,fps:sampleRate})));
 }finally{await rm(dir,{recursive:true,force:true});}
}
const boardContent=boards=>boards.flatMap(b=>[{type:"text",text:`Contact sheet starting at ${b.start.toFixed(2)} seconds. 5 columns x 2 rows, read left to right then next row. Each frame is ${(1/(b.fps??fps)).toFixed(3)} seconds after previous. Ignore black padding.`},{type:"image",image:b.image}]);
export async function planSmartEdit(video,turns,duration,{generate=generateText,extract=contactSheets,sourceDuration=15,story=null}={}){
 const boards=await extract(video,{duration:sourceDuration});
 const prompt=`Edit this 2D cartoon with an existing ElevenLabs dialogue. Use the authorized named cast and reference descriptions in the story; Leo and Luna only when they are in that cast. Source duration ${sourceDuration} seconds. If story.productionPlan exists, all approved sources are consecutive chronological parts with the listed durations. Otherwise, for a court story, the two 15-second sources are chronological parts; for other stories footage beyond 15 seconds is supplemental material. Target audio duration ${duration}. Frames are SOURCE timestamps, not audio timestamps. Study mouth movement across consecutive frames and actual scene changes. Require coherent eyelines and body orientation: when two people speak to each other they must visibly face or look toward each other, not speak to the camera or over a shoulder unless explicitly scripted. Use supplementary corrected footage in preference to known defective shots. Never use footage with incorrect character identity or number, contradictory props, or occluded punchline. Story and repair directions: ${JSON.stringify(story)}. For each target dialogue turn, choose one to three chronological clips from the source. The targetSeconds for clips must sum to that turn's duration. Use speaking footage ONLY when correct speaker visibly speaks. For missing or short footage, use a silent listening reaction or insert (object, phone, cutaway with mouths invisible), even if from another nearby time in the same location. Do not label a talking wrong character a reaction. Never manufacture a missing speaking interval. A speaking clip can be sped up to 2.2x or slowed to 0.65x when necessary; target/source ratio 0.45 to 1.55. Reaction/insert ratio 0.5 to 1.55. At least one speaking clip per turn with at least 25% of its time; prioritize natural continuity and direct speaking coverage. Avoid repeating a speaking segment or showing mismatched speakers, preserve the joke and final reaction. If no reliable match set confidence 0. visibleSpeaker equals intended speaker for speaking, 'none' for reaction/insert. Give exact sourceStart/end seconds, targetSeconds, kind, visibleSpeaker, confidence 0-1, concise reason. Preserve an immediate hook, the suspense of the reveal and visible punchline; never pull a revealing insert into earlier dialogue. Do not preserve dead visual padding or unnecessary reframing; prefer clean cuts, a purposeful shift from close-up to wider reveal, and expressive listening reactions. You direct the rhythm, not the audio duration. Keep every approved spoken word unchanged. Use beats to add a silent visual moment BETWEEN dialogue turns, especially for a location/time change, a clock, a reaction, or comedic suspense. Choose afterTurn (zero-based index of the previous line) and one verified silent insert/reaction clip, 0.4–4 seconds, visibleSpeaker none, from the source. The editor will insert actual silence and shift all later dialogue automatically. Use up to three beats if useful; otherwise return []. For a clear time/location change, allow viewers to understand the transition before the next line, usually 1–2 seconds. Do not compress a transition into the preceding spoken line. Do not duplicate an insert already selected in dialogue unless logically justified. Choose natural performance and clear staging over rigid timings; the finished video can be longer than 15 seconds. Use postRoll for an essential visual punchline that must occur after the final line: choose exactly one silent insert or reaction, target 0.6–2.5 seconds, visibleSpeaker none, with verified source timestamps. If there is no needed after-dialogue visual payoff return postRoll: []. Do not omit an explicitly scripted final reveal just because it falls after the dialogue. Follow this retention guide as flexible goals: ${RETENTION_GUIDE}. Perform a sound-design pass on the SELECTED footage: for each clearly visible comic impact (including a broom hitting a blanket), identify the exact contact sourceTime and add a thud or knock; when there are two distinct impacts retain both. If a silent clock insert is selected, explicitly name clock in its reason so the renderer adds a continuous ticking cue. Other supported effects: click, beep, pop. Never suppress an audible visual cue simply because dialogue overlaps; the mixer manages the levels. Do not invent actions or reveal secrets early. Return [] only when no visible action warrants a sound. Cinematic direction: ${CAMERA_GUIDE} Suggest at most two optional digital camera effects in camera. Only use a selected shot with safe framing and a clear emotional/visual reason; never crop away a speaking face, object necessary to the punchline or reveal. Specify zero-based turnIndex and clipIndex in your plan, normalized anchorX and anchorY (0.15–0.85, 0.5 center), confidence and reason. For snap-in use only silent reaction/insert footage. Use pull-out only if source already contains the full reveal. Never add effects to clips with existing camera movement or uncertain framing. Empty camera array is preferred over unnecessary effects. Return the requested structured object. TARGET DIALOGUE: ${JSON.stringify(turns)}`;
 const r=await generate({model:SMART_EDIT_MODEL,messages:[{role:"user",content:[{type:"text",text:prompt},...boardContent(boards)]}],output:Output.object({schema:jsonSchema(planSchema)}),providerOptions:{openai:{reasoningEffort:"medium"}},maxRetries:0,maxOutputTokens:6500,abortSignal:AbortSignal.timeout(100000)});
 return r.output;
}
export function validateSmartPlan(turns,analysis,sourceDuration,audioDuration){
 if(!Array.isArray(analysis?.turns)||analysis.turns.length!==turns.length)throw Error("El editor no identificó todos los turnos.");
 const segments=[], speakingUsed=[]; let coverage=0;
 turns.forEach((t,index)=>{
  try{
  const q=analysis.turns[index],total=t.end-t.start;
  if(q.index!==index||q.speaker!==t.speaker||!Array.isArray(q.clips)||q.clips.length<1||q.clips.length>3)throw Error("Turno inválido "+(index+1));
  const sum=q.clips.reduce((a,c)=>a+c.targetSeconds,0);
  if(!Number.isFinite(sum)||sum<=0||Math.abs(sum-total)>.15)throw Error("Duración incoherente en turno "+(index+1));
  let cursor=t.start,talk=0;
  q.clips.forEach((c,j)=>{
   const {sourceStart:start,sourceEnd:end,kind,visibleSpeaker,confidence}=c;
   const target=j===q.clips.length-1?t.end-cursor:c.targetSeconds*total/sum;
   const ratio=target/(end-start);
   if(![start,end,target,confidence,ratio].every(Number.isFinite)||start<0||end>sourceDuration+.001||end-start<.24||target<.16)throw Error("Clip "+(j+1)+": intervalo o duración inválida.");
   if(confidence<.6||confidence>1)throw Error("Clip "+(j+1)+": confianza insuficiente ("+confidence+").");
   if(!["speaking","reaction","insert"].includes(kind)||visibleSpeaker!==(kind==="speaking"?t.speaker:"none"))throw Error("Clip "+(j+1)+": personaje visible incorrecto.");
   if(ratio<(kind==="speaking"?.45:.5)-.001||ratio>1.551)throw Error("Clip "+(j+1)+": velocidad incompatible (ratio "+round(ratio)+").");
   if(kind==="speaking"){
    if(speakingUsed.some(v=>Math.min(end,v.end)-Math.max(start,v.start)>.12))throw Error("Se repite una intervención hablada.");
    speakingUsed.push({start,end});talk+=target;
   }
   const gap=j===q.clips.length-1?(index+1<turns.length?turns[index+1].start:audioDuration+.35)-t.end:0;
   if(gap<-.03||gap>1.5)throw Error("Pausa no compatible con la edición.");
   segments.push({index,speaker:t.speaker,kind,sourceStart:round(start),sourceEnd:round(end),targetStart:round(cursor),targetEnd:round(cursor+target),ratio:round(ratio),head:index===0&&j===0?round(t.start):0,tail:round(Math.max(0,gap)),confidence,reason:String(c.reason).slice(0,150)});
   cursor+=target;
  });
  if(talk<total*.25)throw Error("No hay suficiente toma hablada en turno "+(index+1));
  coverage+=talk;
  }catch(e){const err=Error("Turno "+(index+1)+": "+e.message);err.turnIndex=index;throw err;}
 });
 // Extra silent story beats are optional. Invalid suggestions are skipped, never a reason to buy new footage.
 const audioPauses=[],dialogueTurns=turns.map(t=>({...t})),accepted=new Map(),pacingWarnings=[];
 const proposals=Array.isArray(analysis.beats)?analysis.beats:[];
 for(const beat of proposals){
  const k=beat?.afterTurn,c=beat?.clip, dur=c?.targetSeconds,ratio=dur/(c?.sourceEnd-c?.sourceStart);
  if(accepted.size>=3||!Number.isInteger(k)||k<0||k>=turns.length-1||accepted.has(k)||!c||![c.sourceStart,c.sourceEnd,dur,c.confidence,ratio].every(Number.isFinite)||c.sourceStart<0||c.sourceEnd>sourceDuration+.001||c.sourceEnd-c.sourceStart<.24||dur<.4||dur>4||ratio<.5||ratio>1.55||c.confidence<.6||c.confidence>1||!["reaction","insert"].includes(c.kind)||c.visibleSpeaker!=="none"||speakingUsed.some(v=>Math.min(c.sourceEnd,v.end)-Math.max(c.sourceStart,v.start)>.12)){
   pacingWarnings.push("Pausa omitida: toma silenciosa no verificable o fuera del presupuesto.");continue;
  }
  accepted.set(k,c);
 }
 let offset=0;
 const paced=[];
 for(let k=0;k<turns.length;k++){
  dialogueTurns[k].start=round(turns[k].start+offset);
  dialogueTurns[k].end=round(turns[k].end+offset);
  for(const seg of segments.filter(s=>s.index===k))paced.push({...seg,targetStart:round(seg.targetStart+offset),targetEnd:round(seg.targetEnd+offset)});
  if(!accepted.has(k))continue;
  const c=accepted.get(k),duration=round(c.targetSeconds),at=turns[k+1].start,start=round(at+offset);
  audioPauses.push({at:round(at),duration,afterTurn:k});
  paced.push({index:-1,speaker:"none",kind:c.kind,sourceStart:round(c.sourceStart),sourceEnd:round(c.sourceEnd),targetStart:start,targetEnd:round(start+duration),ratio:round(duration/(c.sourceEnd-c.sourceStart)),head:0,tail:0,confidence:c.confidence,reason:String(c.reason).slice(0,150)});
  offset=round(offset+duration);
 }
 segments.splice(0,segments.length,...paced);
 let outputDuration=round(audioDuration+.35+offset);
 const post=analysis.postRoll??[];
 if(!Array.isArray(post)||post.length>1)throw Error("Remate visual inválido.");
 if(post.length){const c=post[0],dur=c.targetSeconds,ratio=dur/(c.sourceEnd-c.sourceStart);
 if(![c.sourceStart,c.sourceEnd,dur,c.confidence,ratio].every(Number.isFinite)||c.sourceStart<0||c.sourceEnd>sourceDuration+.001||dur<.6||dur>2.5||ratio<.5||ratio>1.55||c.confidence<.6||c.confidence>1||!["reaction","insert"].includes(c.kind)||c.visibleSpeaker!=="none")throw Error("Remate visual sin evidencia fiable.");
 segments.push({index:turns.length,speaker:"none",kind:c.kind,sourceStart:round(c.sourceStart),sourceEnd:round(c.sourceEnd),targetStart:outputDuration,targetEnd:round(outputDuration+dur),ratio:round(ratio),head:0,tail:0,confidence:c.confidence,reason:String(c.reason).slice(0,150)});outputDuration=round(outputDuration+dur);}
 return {engine:"smart-frames-v1",model:SMART_EDIT_MODEL,segments,camera:mapCamera(analysis.camera,segments),effects:mapEffects(analysis.effects,segments,dialogueTurns,outputDuration),outputDuration,audioPauses,dialogueTurns,pacingWarnings,speakingCoverage:round(coverage/Math.max(audioDuration,.1)),status:"preview-needs-review",note:"Plan basado en fotogramas muestreados; no certifica sincronía labial fonema por fonema."};
}
export async function reviewSmartEdit(video,turns,duration,{generate=generateText,extract=contactSheets,story=null}={}){
 const boards=await extract(video,{duration:Math.max(25,duration)});
 const r=await generate({model:SMART_EDIT_MODEL,messages:[{role:"user",content:[{type:"text",text:`Review this finished edit, sampled at ${(boards[0]?.fps??fps).toFixed(2)} frames/second. Target dialogue timings: ${JSON.stringify(turns)}. Correct speaker should be visibly speaking, or an insert or silent listening reaction should cover the voice. Compare the actual visuals to the approved story and repair directions: ${JSON.stringify(story)}. Explicitly examine who each speaking character looks at, whether the head/body are oriented toward the intended listener, and whether screen direction is coherent. Flag characters addressing a camera or looking away from their interlocutor without a scripted reason. Verify the number, identity, age and distinguishing visual characteristics of all named or implied characters against the story, especially in the final reveal (e.g. if the script requires a mother and father, distinguish them visually). A missing or incorrect required reveal is a failed review regardless of mouth synchronization. Flag wrong visible speakers, unnatural motion, continuity or excessive freeze, missing characters. Also flag a visually delayed hook, a reveal shown too early, unclear final visual punchline, gratuitous zoom, doubled geometry, or unnecessary dead visual padding. Do not flag short intentional comedic reaction beats. Do not claim audio effects quality from frames alone. Sampled frames cannot guarantee exact lip sync. Return passed if no MATERIAL problem harms comprehension, character identity, the joke, or speaker attribution. Treat small cosmetic differences as notes in the summary, not blockers. Flag abrupt scene/time changes that make the story hard to follow; allow a motivated silent transition or reaction. Include exact timestamps of material issues. Duration ${duration}.`},...boardContent(boards)]}],output:Output.object({schema:jsonSchema(qualitySchema)}),providerOptions:{openai:{reasoningEffort:"low"}},maxRetries:0,maxOutputTokens:2000,abortSignal:AbortSignal.timeout(70000)});
 return r.output;
}

export const MAX_EDIT_REPAIRS=2;
export function fitSmartDurations(turns,analysis){
 // Only durations change. Never invent visual evidence, alter speaker labels, or relax confidence.
 if(!Array.isArray(analysis?.turns)||analysis.turns.length!==turns.length)return analysis;
 const out=structuredClone(analysis);
 for(let k=0;k<turns.length;k++){
  const clips=out.turns[k]?.clips, need=turns[k].end-turns[k].start;
  if(!Array.isArray(clips)||!clips.length||clips.length>3||clips.some(c=>!Number.isFinite(c.targetSeconds)||!Number.isFinite(c.sourceEnd-c.sourceStart)||c.sourceEnd-c.sourceStart<.24))continue;
  const lo=clips.map(c=>Math.max(.16,(c.sourceEnd-c.sourceStart)*(c.kind==="speaking"?.45:.5)));
  const hi=clips.map(c=>(c.sourceEnd-c.sourceStart)*1.55);
  if(lo.some((v,j)=>v>hi[j])||lo.reduce((a,b)=>a+b,0)>need||hi.reduce((a,b)=>a+b,0)<need)continue;
  const x=clips.map((c,j)=>Math.max(lo[j],Math.min(hi[j],c.targetSeconds)));
  let delta=need-x.reduce((a,b)=>a+b,0);
  // Favor speaking shots when increasing, favor cutaways when shortening.
  const order=clips.map((c,j)=>j).sort((a,b)=>(clips[a].kind==="speaking"?0:1)-(clips[b].kind==="speaking"?0:1));
  if(delta<0)order.reverse();
  for(const j of order){const adjust=delta>0?Math.min(delta,hi[j]-x[j]):Math.max(delta,lo[j]-x[j]);x[j]+=adjust;delta-=adjust;}
  if(Math.abs(delta)<.001)for(let j=0;j<clips.length;j++)clips[j].targetSeconds=x[j];
 }
 return out;
}
export function diagnoseSmartPlan(turns,analysis,sourceDuration,audioDuration){
 const fitted=fitSmartDurations(turns,analysis);
 try{return {analysis:fitted,plan:validateSmartPlan(turns,fitted,sourceDuration,audioDuration)};}
 catch(e){return {analysis:fitted,issue:{turnIndex:Number.isInteger(e.turnIndex)?e.turnIndex:null,message:String(e.message).slice(0,200)}};}
}
export async function repairSmartTurn(video,turns,analysis,issue,{generate=generateText,extract=contactSheets,sourceDuration=15}={}){
 const k=issue.turnIndex;
 if(!Number.isInteger(k)||!turns[k]||!Array.isArray(analysis?.turns)||analysis.turns.length!==turns.length)throw Error("No hay turno reparable.");
 const boards=await extract(video,{duration:sourceDuration});
 const prompt=`Repair ONLY dialogue turn index ${k} of a ${sourceDuration}-second source of a 2D cartoon (footage beyond 15s is supplemental only); do not edit any other turns. Respect the actual cast and target speaker identity; no invented figures. Target turn: ${JSON.stringify(turns[k])}. Previous failed decision: ${JSON.stringify(analysis.turns[k])}. Exact validator error: ${issue.message}. Existing other turns (do not reuse their speaking source intervals): ${JSON.stringify(analysis.turns.filter((_,j)=>j!==k))}. Source contact sheets are 4 frames/sec. Use correct speaking footage for at least 25% of target duration, and if needed silent reaction/insert footage where mouths are not speaking. Choose 1-3 clips, sourceStart>=0, sourceEnd<=${sourceDuration}, source duration>=0.24, target duration>=0.16, target/source ratio 0.45-1.55 speaking or 0.5-1.55 reaction/insert. Sum targetSeconds exactly to target end minus start. Confidence must reflect visible evidence (do not inflate); visibleSpeaker equals actual correct speaker or none for silent insert/reaction. Preserve suspense and reveal order: never use future payoff footage before the final reveal, avoid ghosted geometry or gratuitous zooms. No guessing or relabeling footage. If no reliable clip, report low confidence. Return only one turn object with index ${k}.`;
 const r=await generate({model:SMART_EDIT_MODEL,messages:[{role:"user",content:[{type:"text",text:prompt},...boardContent(boards)]}],output:Output.object({schema:jsonSchema(planSchema.properties.turns.items)}),providerOptions:{openai:{reasoningEffort:"medium"}},maxRetries:0,maxOutputTokens:2500,abortSignal:AbortSignal.timeout(80000)});
 const q=r.output;if(q?.index!==k||q.speaker!==turns[k].speaker)throw Error("El corrector devolvió otro turno.");
 const merged=structuredClone(analysis);merged.turns[k]=q;return merged;
}

