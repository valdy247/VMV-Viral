// Court-specific staging is opt-in, never inferred from left/right blocking.
const normalize=text=>String(text??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
const courtWords=/\b(juicios?|juzgados?|tribunales?|juez|jueza|podios?|litigantes?|demandantes?|court|courtroom|caso cerrado|gato encerrado)\b/;
export function storyFormat(text,current=null){
 const t=normalize(text);
 const notCourt=/\b(no (es|sea|quiero|hagas|hagamos|sera|va a ser) (un |una |el )?(juicio|juzgado)|sin (un )?juicio|fuera del juzgado)\b/.test(t);
 if(notCourt)return "general";
 if(/\b(juicios?|juzgados?|tribunales?|litigantes?|caso cerrado|gato encerrado|courtroom)\b/.test(t))return "court";
 if(/\bleo\b/.test(t)&&/\bluna\b/.test(t))return "general";
 if(/\b(nuev[oa]|ot[r]a|otro) (historia|guion|video|proyecto)\b|\b(hagamos|crea|creame|dame|quiero|vamos a hacer) (una? )?(historia|guion|video)\b/.test(t))return "general";
 return current?.format==="court"?"court":"general";
}
export function scopedMemory(memory,format){
 return (Array.isArray(memory)?memory:[]).filter(rule=>format==="court"||!courtWords.test(normalize(rule)));
}
export function normalizeCastSlots(cast,format){
 return !Array.isArray(cast)||format==="court"?cast:cast.map(c=>c.slot==="other"?c:{...c,slot:"other"});
}
export function normalizeStory(script){
 if(!script?.cast||script.format==="court")return script;
 return {...script,format:"general",cast:normalizeCastSlots(script.cast,"general")};
}
