export const COURT_TEMPLATE_ID="court-template-v1";
export const COURT_VIEWS=[
 {name:"Frente a la jueza",prompt:"Camera from the back of the two litigant stations looking toward the elevated judge bench. Bench centered; two matching wooden standing podiums below it, both in foreground, fixed aisle, left podium on screen left and right podium on screen right. In a populated shot litigants' backs face camera, both facing the judge."},
 {name:"Podio izquierdo",prompt:"Medium close-up from judge-side of the LEFT litigant podium; the person at this podium stands behind it, eyeline toward the judge. Only the left litigant and their own fixed podium visible. Preserve court wall and paneling seen from this angle."},
 {name:"Podio derecho",prompt:"Medium close-up from judge-side of the RIGHT litigant podium; the person at this podium stands behind it, eyeline toward the judge. Only the right litigant and their own fixed podium visible. Same court architecture."},
 {name:"Vista de la jueza",prompt:"Reverse camera from behind the judge bench looking toward both standing litigant podiums, both litigants facing the bench, no audience, no extra chairs or people. The left station from the original master is now on screen RIGHT and the right station is on screen LEFT; physical positions did not change. The judge is not visible except the edge of her bench."}
];
export const COURT_RULE="Exactly three authorized people: Judge Ana at the elevated central bench and the two named litigants standing at their assigned fixed podiums. Never add witnesses, spectators, clerks, duplicated people, silhouettes or anonymous heads. Never seat, swap, or move litigants; preserve direction of gaze, wardrobe, exact facial design and court geography.";
export const courtCastText=cast=>cast.map(c=>c.name+" ["+c.slot+"]: "+c.description+(c.referenceId?" (exact reference "+c.referenceId+")":"")).join("\n");
export function courtImages(cast){
 const by=slot=>cast.find(c=>c.slot===slot),left=by("left"),right=by("right"),judge=by("judge");
 if(cast.length!==3||!left||!right||!judge)throw Error("El juicio requiere exactamente dos participantes y Jueza Ana.");
 const show=[[judge,left,right],[left],[right],[left,right]];
 return COURT_VIEWS.map((v,i)=>"Use exact approved EMPTY courtroom plate for this camera; insert ONLY "+show[i].map(c=>c.name+" ("+c.slot+", "+c.description+")").join("; ")+". "+v.prompt+" "+COURT_RULE+" Character roster and physical positions: "+courtCastText(cast)+". Use the master populated shot to preserve each face/outfit, not to copy its camera. No person appears if not listed for this specific shot. High-quality consistent 2D stickman, 9:16.");
}
export function courtVideoPrompts(cast,dialogue,ending){
 const split=Math.ceil(dialogue.length/2),parts=[dialogue.slice(0,split),dialogue.slice(split)];
 return parts.map((part,i)=>"15-second chronological source part "+(i+1)+" of 2. "+COURT_RULE+" Use only the four approved camera references: front toward judge (litigants backs), left close-up, right close-up, judge viewpoint. "+courtCastText(cast)+"\nPerformance sequence (dialogue for acting, no native audio):\n"+part.map(t=>{const c=cast.find(c=>c.key===t.voice);return c.name+" ["+c.slot+"]: "+t.text;}).join("\n")+"\nCut to the named talking character; use the front master for Judge Ana, digitally frame closer if needed. All listeners keep mouths closed. "+(i===1?"Ending: "+ending:"Do not reveal the ending yet.")+" No captions, no additional faces, no camera-axis swaps.");
}
