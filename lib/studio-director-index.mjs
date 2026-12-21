// The storage gateway intentionally does not support list("drive").
// Maintain a minimal private directory of chat scopes, never storing credentials or messages here.
export const DIRECTOR_INDEX="director-index-v1";
export const validDirectorScope=s=>s==="legacy"||/^[a-f0-9-]{36}$/.test(s??"");
export function createDirectorIndex({get,create,cas}){
 const kind="drive";
 const summary=(scope,d)=>({id:scope,title:d?.draft?.script?.title??"Proyecto sin título",projectId:d?.approval?.projectId??null});
 async function register(scope,view){
  if(!validDirectorScope(scope)||scope==="legacy")return;
  const entry=summary(scope,view);
  for(let i=0;i<6;i++){
   const row=await get(kind,DIRECTOR_INDEX);
   if(!row){try{await create(kind,DIRECTOR_INDEX,{projects:[entry]});return;}catch(e){if(!await get(kind,DIRECTOR_INDEX))throw e;continue;}}
   const old=row.data.projects??[],existing=old.find(p=>p.id===scope);
   if(existing&&existing.title===entry.title&&existing.projectId===entry.projectId)return;
   const projects=existing?old.map(p=>p.id===scope?entry:p):[entry,...old];
   if(await cas(row,{projects}))return;
  }
  throw Error("No se pudo actualizar el índice de proyectos. Actualiza e inténtalo nuevamente.");
 }
 async function projects(){
  const [idx,legacy]=await Promise.all([get(kind,DIRECTOR_INDEX),get(kind,"studio-chat-v1")]);
  const rows=(idx?.data?.projects??[]).filter(p=>validDirectorScope(p.id)&&p.id!=="legacy");
  if(legacy)rows.push(summary("legacy",legacy.data));
  return rows;
 }
 return {register,projects};
}
