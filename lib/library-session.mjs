import {createHmac,randomBytes,timingSafeEqual} from "node:crypto";
export const SESSION_AGE=7*24*60*60;
export const SESSION_NAME="__Secure-vmv_library_session";
function equal(a,b){if(typeof a!=="string"||typeof b!=="string")return false;const x=Buffer.from(a),y=Buffer.from(b);return x.length===y.length&&timingSafeEqual(x,y);}
function signature(value,secret){return createHmac("sha256",secret).update("vmv-library-session-v1:"+value).digest("hex");}
export function checkAccessToken(req,secret=process.env.VMV_ACCESS_TOKEN){return Boolean(secret)&&equal(req.headers.get("authorization"),"Bearer "+secret);}
export function issueSession(secret=process.env.VMV_ACCESS_TOKEN,now=Math.floor(Date.now()/1000)){if(!secret)throw Error("Session not configured");const value=(now+SESSION_AGE)+"."+randomBytes(16).toString("hex");return value+"."+signature(value,secret);}
export function validLibrarySession(req,secret=process.env.VMV_ACCESS_TOKEN,now=Math.floor(Date.now()/1000)){
 if(!secret)return false;const raw=(req.headers.get("cookie")||"").split(";").map(x=>x.trim()).find(x=>x.startsWith(SESSION_NAME+"="))?.slice(SESSION_NAME.length+1);
 if(!raw||!/^\d{1,12}\.[a-f0-9]{32}\.[a-f0-9]{64}$/.test(raw))return false;
 const [expires,nonce,mac]=raw.split(".");const exp=Number(expires);return exp>now&&exp<=now+SESSION_AGE&&equal(mac,signature(expires+"."+nonce,secret));
}
export function libraryCookie(value,age=SESSION_AGE){return SESSION_NAME+"="+value+"; Path=/api/videos; Max-Age="+age+"; HttpOnly; Secure; SameSite=Strict";}
