// Shared UI/server gate; an unapproved character draft is not a usable visual reference.
export function referenceProblems(cast,referenceIds,available){
 if(!Array.isArray(cast))return [];
 const ids=new Set(referenceIds??[]),library=available?new Set(available.map(v=>typeof v==="string"?v:v.id)):null;
 return cast.filter(c=>!c.referenceId||!ids.has(c.referenceId)||(library&&!library.has(c.referenceId))||cast.some(other=>other.key!==c.key&&other.referenceId===c.referenceId)).map(c=>({key:c.key,name:c.name}));
}
export function assertReferences(cast,referenceIds,available){
 const issues=referenceProblems(cast,referenceIds,available);
 if(issues.length)throw Error("Completa y guarda las referencias visuales de: "+issues.map(c=>c.name).join(", ")+". No se generarán medios hasta asignarlas.");
}
export const SCENE_STYLE_LOCK="VISUAL STYLE — applies to the WHOLE frame, not only the characters. Match the exact 2D cartoon/stickman reference universe: drawn black contours, stylized shapes, flat/cel-shaded color and coherent illustration lighting on ALL people, vehicles (including car exterior, lights, windows, wheels, dashboard and seats), props, road, architecture and landscape. Every surface is hand-drawn in the same animated 2D style. No photographic textures, photorealistic cars or backgrounds, live action, realistic humans, 3D render or mixed-media compositing. Treat the scene as one original 2D cartoon drawing. Preserve reference character identity and the physical geography specified in this still.";
