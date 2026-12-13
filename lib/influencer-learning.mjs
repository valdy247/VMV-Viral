// VMV's own lightweight contextual ranking algorithm, independent of the LLM.
import {GENRES} from "./influencer-brain.mjs";
export const STYLES=Object.freeze(["cartoon-2d","illustrated-motion","cutout-puppet","kinetic-typography","comic-panels","silhouette","parallax","stickman"]);
export const DIMENSIONS=Object.freeze(["hook","script","humor","ending","voice","characters","movement","visuals","pacing"]);
const clamp=x=>Math.max(-1,Math.min(1,x));
const mean=a=>a.length?a.reduce((s,x)=>s+x,0)/a.length:0;
export function learnPreferences(videos,feedback){
 const records=new Map(videos.map(v=>[v.id,v])), latest=new Map();
 // The input must be authenticated records ordered chronologically by persistence.
 for(const f of feedback){if(!records.has(f.videoId)||typeof f.reviewerId!=="string"||!f.reviewerId)continue;latest.set(JSON.stringify([f.videoId,f.reviewerId]),f);}
 const byVideo=new Map();
 for(const f of latest.values()){if(!byVideo.has(f.videoId))byVideo.set(f.videoId,[]);byVideo.get(f.videoId).push(f);}
 const stats={},dimensions=Object.fromEntries(DIMENSIONS.map(d=>[d,{sum:0,count:0}]));
 for(const [id,rows] of byVideo){
  const v=records.get(id);
  const ratings=rows.map(r=>{const signals=[...(r.rating===1||r.rating===-1?[r.rating]:[]),...DIMENSIONS.flatMap(d=>Number.isFinite(r.aspects?.[d])?[clamp(r.aspects[d])]:[])];return signals.length?mean(signals):null;}).filter(x=>x!==null);
  for(const d of DIMENSIONS){const vals=rows.flatMap(r=>Number.isFinite(r.aspects?.[d])?[clamp(r.aspects[d])]:[]);if(vals.length){dimensions[d].sum+=mean(vals);dimensions[d].count++;}}
  if(!ratings.length)continue;
  for(const key of ["genre:"+v.genre,"style:"+v.style,"duration:"+v.duration]){
   const s=stats[key]??={sum:0,count:0};s.sum+=mean(ratings);s.count++;
  }
 }
 return {stats,dimensions:Object.fromEntries(Object.entries(dimensions).map(([k,v])=>[k,{count:v.count,score:v.sum/(v.count+3)}]))};
}
export function selectBrief({videos=[],feedback=[],availableStyles=STYLES,random=Math.random}={}){
 const styles=availableStyles.filter(s=>STYLES.includes(s));if(!styles.length)throw Error("No verified styles");
 const memory=learnPreferences(videos,feedback), recent=videos.slice(-8);
 function choose(options,axis){const ranked=options.map(value=>{const s=memory.stats[axis+":"+value]??{sum:0,count:0};const frequency=recent.filter(v=>v[axis]===value).length;return {value,score:s.sum/(s.count+3)+0.35/Math.sqrt(s.count+1)-0.12*frequency};});if(random()<0.25)return options[Math.min(options.length-1,Math.floor(random()*options.length))];return ranked.sort((a,b)=>b.score-a.score)[0].value;}
 return {genre:choose(GENRES.filter(g=>!g.endsWith("verificadas")&&!g.endsWith("verificada")),"genre"),style:choose(styles,"style"),duration:random()<0.5?15:30,memory};
}
export function prioritizeEngineExperiments(memory){
 return Object.entries(memory.dimensions).filter(([k,v])=>["characters","movement","visuals","voice"].includes(k)&&v.count>=2&&v.score<0).sort((a,b)=>a[1].score-b[1].score).map(([dimension,v])=>({dimension,evidence:v.count,score:v.score,status:"proposal-only",requires:["sandbox render","baseline comparison","human review","versioned reusable asset"]}));
}
