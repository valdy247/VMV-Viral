import {validReference,getJob,json} from "../../../../../lib/seedance-pilot.mjs";
export const dynamic="force-dynamic";
export const runtime="nodejs";
export async function GET(req){const p=new URL(req.url).searchParams,id=p.get("id");if(!validReference(id,p.get("expires"),p.get("sig")))return json({error:"Referencia no disponible."},404);
 try{const j=await getJob(id,"state,reference_b64");if(!j?.reference_b64||!["submitting","pending","uncertain"].includes(j.state))return json({error:"Referencia no disponible."},404);const b=Buffer.from(j.reference_b64,"base64");console.info("seedance_reference_served",id,b.length);return new Response(b,{headers:{"content-type":"image/jpeg","content-length":String(b.length),"cache-control":"private, no-store","x-content-type-options":"nosniff"}})}
 catch{ return json({error:"Referencia no disponible."},404);}
}
