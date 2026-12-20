import {start,list,get,advance,startEdit,publicProject,sign} from "./studio-service.mjs";
const schema={type:"object",properties:{id:{type:"string"},title:{type:"string"},referenceId:{type:"string"},referenceIds:{type:"array",items:{type:"string"},minItems:1,maxItems:4},dialogue:{type:"array",items:{type:"object",properties:{voice:{type:"string"},text:{type:"string"}},required:["voice","text"]}},images:{type:"array",items:{type:"string"},minItems:2,maxItems:4},prompt:{type:"string"},resolution:{type:"string",enum:["480p","768p"]},drive:{type:"boolean"},autoEdit:{type:"boolean",description:"Include experimental post-production analysis"},confirmed:{type:"boolean",const:true}},required:["id","title","dialogue","images","prompt","confirmed"]};
export const studioToolDefinitions=[{name:"vmv_studio_edit",description:"Prueba la edición automática sobre los archivos guardados; solo tras aprobación explícita. No regenera audio, imágenes ni video.",inputSchema:{type:"object",properties:{id:{type:"string"},confirmed:{type:"boolean",const:true}},required:["id","confirmed"]},annotations:{readOnlyHint:false,idempotentHint:true}},{name:"vmv_studio_produce",description:"Produce una historia de 15 segundos con ModelsLab H3 Fast y ElevenLabs, solo después de autorización explícita. Reutiliza el mismo ID si hay un resultado ambiguo. No publica.",inputSchema:schema,annotations:{readOnlyHint:false,idempotentHint:true}},{name:"vmv_studio_status",description:"Consulta el estado y enlaces de descarga; avanza la producción pendiente.",inputSchema:{type:"object",properties:{id:{type:"string"}},required:["id"]},annotations:{readOnlyHint:false,idempotentHint:true}},{name:"vmv_studio_references",description:"Consulta los personajes y sus referencias guardadas.",inputSchema:{type:"object",properties:{}},annotations:{readOnlyHint:true}},{name:"vmv_studio_projects",description:"Lista los proyectos creativos guardados.",inputSchema:{type:"object",properties:{}},annotations:{readOnlyHint:true}}];
export function createStudioService(schedule){
 async function run(id){const until=Date.now()+100000;while(Date.now()<until){const r=await advance(id);if(["ready","failed","uncertain"].includes(r.data.phase))return;await new Promise(r=>setTimeout(r,4000));}}
 return async (name,a={})=>{
  try{
   if(name==="vmv_studio_edit"){const r=await startEdit(a.id,a.confirmed);schedule(()=>run(r.id).catch(()=>{}));return publicProject(r);}
   if(name==="vmv_studio_produce"){const r=await start(a);schedule(()=>run(r.id).catch(()=>{}));return publicProject(r);}
   if(name==="vmv_studio_status"){const r=await get("project",a.id);if(!r)throw Error("Proyecto no encontrado.");const d=publicProject(r);d.files=await Promise.all(d.files.map(async f=>({...f,url:await sign(f.path,true)})));if(!["ready","failed","uncertain"].includes(d.phase))schedule(()=>run(r.id).catch(()=>{}));return d;}
   if(name==="vmv_studio_references")return {references:(await list("character")).map(x=>({id:x.id,name:x.data.name}))};
   if(name==="vmv_studio_projects")return {projects:(await list("project")).map(publicProject)};
   throw Error("Herramienta desconocida.");
  }catch(e){return {error:String(e.message)};}
 };
}
