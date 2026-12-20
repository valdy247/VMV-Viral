// Provider asset URLs only; reject arbitrary public buckets, credentials, and non-HTTPS.
const modelslabBucket="pub-3626123a908346a7a8be8d9295f44e26.r2.dev";
export function trustedMediaURL(value){
 const u=new URL(value);
 const provider=/(^|\.)(modelslab\.ai|modelslab\.com|modelslab\.sh|modelslab\.co|supabase\.co)$/.test(u.hostname);
 const bucket=u.hostname===modelslabBucket&&u.pathname.startsWith("/generations/");
 const vmv=u.hostname==="vmv-storage.vmv-valdy.workers.dev"&&/^\/media\/(vmv-studio-private|vmv-cinema-refs)\//.test(u.pathname)&&u.searchParams.has("sig")&&u.searchParams.has("exp");
 if(u.protocol!=="https:"||u.username||u.password||u.port||(!provider&&!bucket&&!vmv))throw Error("URL del proveedor no reconocida.");
 return u;
}
const validId=id=>id!==undefined&&id!==null&&/^[a-zA-Z0-9_-]{1,100}$/.test(String(id));
export function providerResult(d,knownId){
 const status=String(d?.status??"").toLowerCase(),url=d?.output?.[0];
 if(["error","failed","cancelled","canceled"].includes(status))throw Error("ModelsLab rechazó la operación.");
 if((status==="success"||status==="completed")&&typeof url==="string")return {url:trustedMediaURL(url).href};
 if(["processing","queued","pending","running"].includes(status)){
  const id=validId(d.id)?d.id:knownId;
  if(validId(id))return {providerId:String(id)};
 }
 if(!status&&validId(d?.id))return {providerId:String(d.id)};
 throw Error("Respuesta de generación sin ID ni archivo.");
}
