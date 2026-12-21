import {after} from "next/server";
import {get,advance,directQueueHead} from "../../../../lib/studio-service.mjs";
import {ACTIVE_PHASES,authorized,validId,runScheduled} from "../../../../lib/studio-scheduler.mjs";
export const runtime="nodejs",dynamic="force-dynamic",maxDuration=300;
const reply=(body,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"no-store"}});
export async function POST(req){
 if(!authorized(req.headers.get("authorization"),process.env.VMV_SCHEDULER_TOKEN))return reply({error:"Unauthorized"},401);
 let body;try{body=await req.json();}catch{return reply({error:"Invalid request"},400);}
 if(!validId(body?.id))return reply({error:"Invalid id"},400);
 let row=await get("project",body.id);
 if(!row)return reply({error:"Not found"},404);
 if(body.dryRun===true)return reply({eligible:ACTIVE_PHASES.has(row.data.phase),phase:row.data.phase});
 if(process.env.VMV_STUDIO_ENABLE_PAID!=="true")return reply({scheduled:false,reason:"Production disabled"});
 if(row.data.p.direct){const head=await directQueueHead();if(!head)return reply({scheduled:false,reason:"Empty direct queue"});row=await get("project",head);if(!row)return reply({scheduled:false});}
 if(!ACTIVE_PHASES.has(row.data.phase)||Number(row.data.busyUntil)>Date.now())return reply({scheduled:false,phase:row.data.phase});
 after(()=>runScheduled(row.id,{get,advance}).catch(()=>{}));
 return reply({scheduled:true,phase:row.data.phase},202);
}
