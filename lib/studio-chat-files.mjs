import {createHash} from "node:crypto";
import sharp from "sharp";
import {validateDirect,DIRECT_DRAFT,stagePath} from "./studio-direct.mjs";
const MAX=10*1024*1024;
export const chatFileSchema={type:"object",properties:{download_url:{type:"string"},file_id:{type:"string"},mime_type:{type:"string"},file_name:{type:"string"}},required:["download_url","file_id"],additionalProperties:false};
export function chatFileUrl(raw){
 let u;try{u=new URL(raw);}catch{throw Error("Enlace de archivo de ChatGPT inválido.");}
 const host=u.hostname;
 const allowed=host==="chatgpt.com"||host==="oaiusercontent.com"||host.endsWith(".oaiusercontent.com")||/^(?:oaisdmntpr[a-z0-9]*|oaisdsorpr[a-z0-9]*|sdmntpr[a-z0-9]*)\.blob\.core\.windows\.net$/.test(host)||/^(?:oaisdmntpr[a-z0-9-]*|oaisdsorpr[a-z0-9-]*)\.s3(?:[.-][a-z0-9-]+)?\.amazonaws\.com$/.test(host);
 if(u.protocol!=="https:"||u.username||u.password||u.port||!allowed)throw Error("Usa el archivo adjunto de ChatGPT, no una URL externa.");
 return u;
}
export async function readChatImage(file,fetcher=fetch){
 if(!file||typeof file.file_id!=="string"||!file.file_id.trim()||typeof file.download_url!=="string")throw Error("Selecciona la imagen adjunta a este chat.");
 let url=chatFileUrl(file.download_url),r;
 const signal=AbortSignal.timeout(30000);
 try{
  for(let i=0;i<4;i++){
   r=await fetcher(url,{redirect:"manual",signal});
   if(![301,302,303,307,308].includes(r.status))break;
   const location=r.headers.get("location");await r.body?.cancel();
   if(!location||i===3)throw Error("redirect");
   url=chatFileUrl(new URL(location,url).href);
  }
 }catch{throw Error("No se pudo descargar el archivo de ChatGPT. Selecciónalo otra vez.");}
 if(!r?.ok||!r.body||Number(r.headers.get("content-length"))>MAX)throw Error("Imagen no disponible o superior a 10 MB.");
 const chunks=[];let n=0;const reader=r.body.getReader();
 try{while(true){const {value,done}=await reader.read();if(done)break;n+=value.length;if(n>MAX)throw Error("Imagen superior a 10 MB.");chunks.push(value);}}finally{await reader.cancel().catch(()=>{});}
 const raw=Buffer.concat(chunks);
 let png;
 try{
  const image=sharp(raw,{limitInputPixels:16000000,failOn:"error"});
  const m=await image.metadata();
  if(!["png","jpeg","webp"].includes(m.format)||(m.pages??1)>1)throw Error("format");
  // Preserve the exact supplied PNG when possible. Other formats only change container, never composition.
  const decoded=await image.rotate().png().toBuffer();
  png=m.format==="png"&&(!m.orientation||m.orientation===1)?raw:decoded;
 }catch{throw Error("Imagen inválida. Usa PNG, JPEG o WebP estático (máx. 16 megapíxeles).");}
 if(png.length>MAX)throw Error("La imagen PNG resultante supera 10 MB.");
 return png;
}
export async function prepareChatFiles(a,{prepare,upload,read=readChatImage}){
 const {imageFiles,imageLabels,...raw}=a;
 if(!Array.isArray(imageFiles)||imageFiles.length<1||imageFiles.length>4||!Array.isArray(imageLabels)||imageLabels.length!==imageFiles.length)throw Error("Adjunta de 1 a 4 imágenes y una etiqueta por imagen, en orden.");
 // Validate all non-file parameters before network/storage activity.
 validateDirect({...raw,images:imageLabels.map(label=>({label,sha256:"0".repeat(64)}))});
 const files=await Promise.all(imageFiles.map(f=>read(f)));
 const images=files.map((b,i)=>({label:imageLabels[i],sha256:createHash("sha256").update(b).digest("hex")}));
 const result=await prepare({...raw,images});
 const {uploads,...project}=result;
 if(project.phase===DIRECT_DRAFT){
  await Promise.all(files.map((b,i)=>upload(stagePath(raw.id,i),b,"image/png")));
 }
 return {...project,imagesReceived:images.length,imagesStaged:project.phase===DIRECT_DRAFT,images:images.map(({label},index)=>({label,index})),next:project.phase===DIRECT_DRAFT?"Usa vmv_direct_enqueue con el mismo ID solo tras aprobación explícita. No necesitas hacer PUT ni calcular hashes.":"El proyecto ya existe; consulta el estado, no lo dupliques."};
}
