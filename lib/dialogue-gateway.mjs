const ENDPOINT="https://sxwxxnkjvtrscslcpudy.supabase.co/functions/v1/vmv-dialogue-gateway";
export async function gateway(data){
 const key=process.env.VMV_DIALOGUE_GATEWAY_KEY;
 if(!key)throw Error("Audio gateway not configured");
 const r=await fetch(ENDPOINT,{method:"POST",headers:{"x-vmv-dialogue-key":key,"Content-Type":"application/json"},body:JSON.stringify(data),cache:"no-store",signal:AbortSignal.timeout(25000)});
 const payload=await r.json();
 if(!r.ok)throw Error(payload?.error??"Gateway unavailable");
 return payload;
}
export const audioContext={db:(path,method="GET",body)=>gateway({action:"db",path,method,body})};
export async function audioStorage(){return {
 upload:async(key,bytes)=>{try{await gateway({action:"upload",key,audio:Buffer.from(bytes).toString("base64")});return {};}catch{return {error:true};}},
 createSignedUrl:async(key)=>{try{return {data:await gateway({action:"sign",key})};}catch{return {error:true};}}
};}
