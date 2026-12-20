import {test} from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {loadOutro,OUTRO_ID} from "../lib/studio-outro.mjs";
test("outro is assembled only from private checked chunks",async()=>{
 const bytes=Buffer.from("real clip"),b=bytes.toString("base64");
 const data={name:"risa final.mp4",duration:2.85,parts:2,bytes:bytes.length,sha256:createHash("sha256").update(bytes).digest("hex")};
 const get=async(kind,id)=>{assert.equal(kind,"drive");return {data:id===OUTRO_ID?data:{base64:id.endsWith("00")?b.slice(0,4):b.slice(4)}};};
 assert.deepEqual((await loadOutro(get)).bytes,bytes);
 data.sha256="bad";await assert.rejects(()=>loadOutro(get),/integridad/);
});
