import {createHmac,timingSafeEqual} from "node:crypto";
export function signedConnector(method,body,timestamp,signature,secret=process.env.VMV_VIRAL_SECRET,now=Date.now()){
 if(typeof secret!=="string"||secret.length<32||!["GET","POST"].includes(method)||typeof body!=="string"||body.length>16000||!/^\d{13}$/.test(timestamp||"")||Math.abs(now-Number(timestamp))>60000||!(/^[a-f0-9]{64}$/).test(signature||""))return false;
 const expected=createHmac("sha256",secret).update("vmv-youtube-connector-v1\n"+method+"\n"+timestamp+"\n"+body).digest("hex");
 return timingSafeEqual(Buffer.from(expected,"hex"),Buffer.from(signature,"hex"));
}
