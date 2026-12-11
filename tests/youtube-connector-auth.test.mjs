import test from "node:test";
import assert from "node:assert/strict";
import {createHmac} from "node:crypto";
import {signedConnector} from "../lib/youtube-connector-auth.mjs";
test("connector signature binds method, body, time and server secret",()=>{const secret="x".repeat(40),now=1796970000000,t=String(now),body='{"confirmed":true}';const sig=createHmac("sha256",secret).update("vmv-youtube-connector-v1\nPOST\n"+t+"\n"+body).digest("hex");assert.equal(signedConnector("POST",body,t,sig,secret,now),true);assert.equal(signedConnector("GET",body,t,sig,secret,now),false);assert.equal(signedConnector("POST","{}",t,sig,secret,now),false);assert.equal(signedConnector("POST",body,t,sig,secret,now+61000),false);assert.equal(signedConnector("POST",body,t,sig,"y".repeat(40),now),false);});
