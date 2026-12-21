import {COURT_RULE,COURT_VIEWS,courtCastText} from "./studio-court.mjs";
export function validateDurations(durations){
 if(!Array.isArray(durations)||durations.length<1||durations.length>4||durations.some(d=>!Number.isInteger(d)||d<5||d>15))throw Error("Elige de 1 a 4 videos de 5 a 15 segundos cada uno.");
 return durations;
}
export function planProduction(p,durations){
 validateDurations(durations);
 const lines=p.dialogue??[], weights=lines.map(t=>Math.max(1,t.text.replace(/\[[^\]]+\]/g,"").length)),total=weights.reduce((a,b)=>a+b,0),seconds=durations.reduce((a,b)=>a+b,0);
 let start=0,elapsed=0,consumed=0;
 return durations.map((duration,i)=>{
  elapsed+=duration;
  let end=start;
  if(i===durations.length-1)end=lines.length;
  else while(end<lines.length&& (end===start||consumed+weights[end]/2<total*elapsed/seconds) && lines.length-end>durations.length-i-1){consumed+=weights[end++];}
  const part=lines.slice(start,end);start=end;
  const refs=p.images.map((_,j)=>j);
  const exact=part.map(t=>{const c=p.cast?.find(c=>c.key===t.speaker||c.key===t.voice||c.voice===t.voice);return (c?.name??t.speaker??t.voice)+": "+t.text;}).join("\n");
  const stage=p.format==="court"?COURT_RULE+"\n"+courtCastText(p.cast)+"\nCamera reference order: "+COURT_VIEWS.map((v,j)=>(j+1)+". "+v.name).join("; "):"Use the exact approved reference images and established character positions. Context only: "+p.prompt.split("EXACT dialogue in order")[0].split("Approved ending:")[0];
  const ending=p.format==="court"?p.videoPrompts?.[1]?.split("Ending: ").at(-1)?.split(" No captions")[0]:p.prompt.split("Approved ending: ")[1]?.split("EXACT dialogue")[0];
  const prompt=durations.length===1&&p.format!=="court"?p.prompt:duration+" seconds, chronological part "+(i+1)+" of "+durations.length+". "+stage+"\nAnimate ONLY the following dialogue beats, in order (acting guidance; no native dialogue):\n"+(exact||"Silent reaction and continuity; nobody speaks.")+"\nCut to the correct speaker; all listeners keep mouths closed. "+(i===durations.length-1?"Final reaction: "+(ending??"Preserve the approved ending."):"Do not reveal the ending. End on a natural reaction.")+" No invented characters, no captions. Preserve eyelines and approved reference geography.";
  return {duration,references:refs,prompt:prompt.slice(0,12000)};
 });
}
export function validateProductionPlan(p,plan){
 validateDurations(Array.isArray(plan)?plan.map(v=>v?.duration):null);
 return plan.map(v=>{
  if(!Array.isArray(v.references)||v.references.length<1||v.references.length>4||new Set(v.references).size!==v.references.length||v.references.some(n=>!Number.isInteger(n)||n<0||n>=p.images.length)||typeof v.prompt!=="string"||!v.prompt.trim()||v.prompt.length>12000)throw Error("Cada video necesita 1–4 imágenes aprobadas y un prompt válido.");
  return {duration:v.duration,references:[...v.references],prompt:v.prompt.trim()};
 });
}
