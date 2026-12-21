// Captions use the actual (edited) ElevenLabs turn boundaries. Split longer
// lines into readable cards; word timing inside a turn is an approximation.
const time=(seconds,ass=false)=>{
 const factor=ass?100:1000,n=Math.max(0,Math.round(seconds*factor)),h=Math.floor(n/(3600*factor)),m=Math.floor(n/(60*factor))%60,s=Math.floor(n/factor)%60,frac=n%factor;
 return [ass?String(h):String(h).padStart(2,"0"),String(m).padStart(2,"0"),String(s).padStart(2,"0")].join(":")+(ass?".":",")+String(frac).padStart(ass?2:3,"0");
};
export function captionCues(turns){
 return turns.flatMap(t=>{
  if(!Number.isFinite(t.start)||!Number.isFinite(t.end)||t.end<=t.start)return [];
  const words=String(t.text??"").replace(/\[[^\]]+\]/g,"").trim().split(/\s+/).filter(Boolean);
  if(!words.length)return [];
  const cards=[];let line="";
  for(const word of words){if(line&&line.length+word.length+1>41){cards.push(line);line=word;}else line+=(line?" ":"")+word;}
  if(line)cards.push(line);
  const total=cards.reduce((n,c)=>n+c.length,0),span=t.end-t.start;let used=0;
  return cards.map((c,i)=>{const start=t.start+span*used/total;used+=c.length;
   const ls=[];let l="";for(const w of c.split(" ")){if(l&&l.length+w.length+1>24){ls.push(l);l=w;}else l+=(l?" ":"")+w;}if(l)ls.push(l);
   return {start,end:i===cards.length-1?t.end:t.start+span*used/total,text:ls.join("\n")};});
 });
}
export function captionFiles(turns){
 const cues=captionCues(turns);
 if(!cues.length)throw Error("No hay subtítulos con tiempos válidos.");
 const srt=cues.map((c,i)=>(i+1)+"\n"+time(c.start)+" --> "+time(c.end)+"\n"+c.text).join("\n\n")+"\n";
 // 768x1366 virtual resolution, bottom-center but above mobile UI.
 const header="[Script Info]\nScriptType: v4.00+\nPlayResX: 768\nPlayResY: 1366\nWrapStyle: 2\nScaledBorderAndShadow: yes\n\n[V4+ Styles]\nFormat: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\nStyle: Main,Noto Sans,48,&H00FFFFFF,&H00FFFFFF,&H00000000,&H80000000,-1,0,0,0,100,100,0,0,1,3,1,2,40,40,240,1\n\n[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n";
 const ass=header+cues.map(c=>"Dialogue: 0,"+time(c.start,true)+","+time(c.end,true)+",Main,,0,0,0,,"+c.text.replace(/[{}\\]/g,"").replace(/\n/g,"\\N")).join("\n")+"\n";
 return {srt,ass};
}
