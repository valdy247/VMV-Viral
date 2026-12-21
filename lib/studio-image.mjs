import {SCENE_STYLE_LOCK} from "./studio-cast-readiness.mjs";
import {generateText} from "ai";
export const STUDIO_IMAGE_MODEL="google/gemini-nano-banana-3";
export function imagePrompt(prompt,characterMode=false){return prompt+(characterMode?" Create ONE vertical 9:16 full-body character reference, head to toe, neutral unobstructed pose, plain white background. The supplied images are STYLE references ONLY: match the visual universe, linework, body proportions and rendering quality, but invent a new distinct face, hairstyle, clothing and silhouette as described. Never reproduce an existing character or include more than one figure. No environment, extra figures, collage or text.":" Create ONE portrait 9:16 illustration. Build the complete described environment; the blank backgrounds of the character masters are NOT scene backgrounds. Preserve the character appearances, outfits, clean 2D line art and continuity. No collage or text. "+SCENE_STYLE_LOCK);}
export async function generateStudioImage({references,prompt,allowNoReferences=false,characterMode=false},generate=generateText){
 if(!references.length&&!allowNoReferences)throw Error("Faltan las referencias visuales.");
 const content=references.flatMap(r=>[{type:"text",text:r.label},{type:"image",image:r.bytes}]);
 content.push({type:"text",text:imagePrompt(prompt,characterMode)});
 const result=await generate({model:STUDIO_IMAGE_MODEL,messages:[{role:"user",content}],maxRetries:0,abortSignal:AbortSignal.timeout(100000),providerOptions:{google:{responseModalities:["image"],responseFormat:[{type:"image",imageSize:"1K",aspectRatio:"9:16",mimeType:"image/png"}],thinkingLevel:"medium"}}});
 const file=result.files?.find(f=>f.mediaType==="image/png");
 if(!file)throw Error("Nano Banana 3 no devolvió una imagen PNG.");
 return Buffer.from(file.uint8Array);
}
