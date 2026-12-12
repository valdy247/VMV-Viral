import { NextResponse } from "next/server";
import { config,allowed,verifiedUser,emailOf,decodeFlow,authRequest,tokenLifetime,SITE,COOKIE,FLOW,RECOVERY } from "../../../../lib/commercial-auth.mjs";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const opts={httpOnly:true,secure:true,sameSite:"lax",path:"/"};
function finish(status){const res=NextResponse.redirect(SITE+"/account?auth="+status,303);res.headers.set("Cache-Control","no-store");res.headers.set("Referrer-Policy","no-referrer");res.cookies.set(FLOW,"",{...opts,maxAge:0});return res;}
export async function GET(req){
 const cfg=config(),flow=decodeFlow(req.cookies.get(FLOW)?.value);
 if(!cfg.enabled||req.headers.get("host")!=="viral.valdyweb.com"||!flow||!allowed(cfg,flow.email))return finish("error");
 const code=new URL(req.url).searchParams.get("code");if(!code||code.length>2048)return finish("error");
 try{
  const r=await authRequest(cfg,"token?grant_type=pkce",{method:"POST",payload:{auth_code:code,code_verifier:flow.verifier}});
  if(!r.ok||!verifiedUser(cfg,r.data.user)||emailOf(r.data.user.email)!==flow.email||typeof r.data.access_token!=="string"||!tokenLifetime(r.data))return finish("error");
  const res=finish(flow.mode==="recover"?"recover":"verified");
  res.cookies.set(COOKIE,r.data.access_token,{...opts,maxAge:tokenLifetime(r.data)});
  res.cookies.set(RECOVERY,flow.mode==="recover"?"1":"",{...opts,maxAge:flow.mode==="recover"?Math.min(600,tokenLifetime(r.data)):0});
  return res;
 }catch{return finish("error");}
}
