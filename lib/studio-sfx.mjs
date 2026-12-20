// Small, original procedural effects; never use external assets or paid audio calls.
export const SFX_KINDS=["knock","thud","click","beep","pop","clock"];
const times={knock:.22,thud:.30,click:.10,beep:.17,pop:.16,clock:.065};
const round=n=>Math.round(n*1000)/1000;
export function mapEffects(raw,segments,turns,duration){
 if(!Array.isArray(raw))raw=[];
 const result=[];
 for(const e of raw){
  if(result.filter(e=>e.kind!=="clock").length>=2&&e?.kind!=="clock")continue;
  if(!SFX_KINDS.includes(e?.kind)||!Number.isFinite(e.sourceTime)||!Number.isFinite(e.confidence)||e.confidence<.88||e.confidence>1||typeof e.reason!=="string"||!e.reason.trim())continue;
  const s=segments.find(s=>e.sourceTime>=s.sourceStart&&e.sourceTime<s.sourceEnd);
  if(!s)continue;
  if(e.kind==="clock")continue; // clock is rendered across the verified silent beat below
  const time=round(s.targetStart+(e.sourceTime-s.sourceStart)*(s.targetEnd-s.targetStart)/(s.sourceEnd-s.sourceStart));
  if(time<0||time+times[e.kind]>duration||result.some(r=>Math.abs(r.time-time)<.65))continue;
  const duringSpeech=turns.some(t=>time<t.end&&time+times[e.kind]>t.start);
  result.push({kind:e.kind,time,duration:times[e.kind],gain:e.kind==="thud"?(duringSpeech?.22:.26):(duringSpeech?.065:.12),reason:e.reason.slice(0,140)});
 }
 // A clearly identified clock insert calls for audible ticking even if the effect array is empty.
 for(const s of segments){
  if(s.kind!=="insert"||!/\b(clock|reloj|timepiece)\b/i.test(s.reason??"")||s.targetEnd-s.targetStart<.4||turns.some(t=>s.targetStart<t.end&&s.targetEnd>t.start))continue;
  if(result.some(e=>e.kind==="clock"))break;
  result.push({kind:"clock",time:s.targetStart+.04,duration:Math.min(s.targetEnd-s.targetStart-.08,4),gain:.21,reason:"Tic-tac durante el plano silencioso del reloj"});
 }
 return result.sort((a,b)=>a.time-b.time);
}
export function effectWav(effects,duration){
 if(!Number.isFinite(duration)||duration<=0||duration>90)throw Error("Duración de efectos inválida.");
 const sr=24000,n=Math.ceil(sr*duration),samples=new Float32Array(n);
 let seed=1234567;const noise=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/2147483648-1;};
 for(const e of (Array.isArray(effects)?effects:[]).slice(0,3)){
  if(!SFX_KINDS.includes(e.kind)||!Number.isFinite(e.time)||e.time<0||e.time>=duration||!Number.isFinite(e.gain)||e.gain<=0||e.gain>.26)continue;
  if(e.kind==="clock"){
   const dur=Math.min(4,Number(e.duration)||0,duration-e.time);
   for(let k=0;k*.24<dur-.06;k++){
    const start=Math.round((e.time+k*.24)*sr),len=Math.min(Math.floor(sr*.06),n-start);
    for(let i=0;i<len;i++){const t=i/sr;const env=Math.min(t/.0015,1)*Math.exp(-t*80);samples[start+i]+=e.gain*env*(.65*Math.sin(2*Math.PI*(k%2?1150:1750)*t)+.35*noise());}
   }
   continue;
  }
  const start=Math.round(e.time*sr),len=Math.min(Math.floor(times[e.kind]*sr),n-start);
  for(let i=0;i<len;i++){
   const t=i/sr,x=t/times[e.kind],fade=Math.min(1,t/.004)*(1-x)**2;
   let v;
   if(e.kind==="knock")v=(.65*Math.sin(2*Math.PI*210*t)+.25*noise())*Math.exp(-t*18);
   if(e.kind==="thud")v=(.78*Math.sin(2*Math.PI*(145*t-160*t*t))+.22*noise())*Math.exp(-t*15);
   if(e.kind==="click")v=(.65*noise()+.3*Math.sin(2*Math.PI*1300*t))*Math.exp(-t*43);
   if(e.kind==="beep")v=.85*Math.sin(2*Math.PI*850*t);
   if(e.kind==="pop")v=(.6*Math.sin(2*Math.PI*(420*t-1000*t*t))+.35*noise())*Math.exp(-t*23);
   samples[start+i]+=v*fade*e.gain;
  }
 }
 const buf=Buffer.alloc(44+n*2);
 buf.write("RIFF");buf.writeUInt32LE(36+n*2,4);buf.write("WAVEfmt ",8);buf.writeUInt32LE(16,16);buf.writeUInt16LE(1,20);buf.writeUInt16LE(1,22);buf.writeUInt32LE(sr,24);buf.writeUInt32LE(sr*2,28);buf.writeUInt16LE(2,32);buf.writeUInt16LE(16,34);buf.write("data",36);buf.writeUInt32LE(n*2,40);
 for(let i=0;i<n;i++)buf.writeInt16LE(Math.round(Math.max(-1,Math.min(1,samples[i]))*32767),44+i*2);
 return buf;
}
