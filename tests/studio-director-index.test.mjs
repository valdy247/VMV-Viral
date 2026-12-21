import test from "node:test";
import assert from "node:assert/strict";
import {createDirectorIndex,DIRECTOR_INDEX} from "../lib/studio-director-index.mjs";
test("director lists chats without forbidden storage list(drive); preserves existing legacy",async()=>{
 const map=new Map([["studio-chat-v1",{id:"studio-chat-v1",data:{draft:{script:{title:"Historial"}}}}]]);
 const api={get:async(k,id)=>{assert.equal(k,"drive");return structuredClone(map.get(id)??null);},create:async(k,id,data)=>{const row={id,version:0,data};map.set(id,row);return row;},cas:async(r,data)=>{const row={...r,data,version:r.version+1};map.set(r.id,row);return row;}};
 const index=createDirectorIndex(api);
 const id="12345678-1234-1234-1234-123456789abc";
 assert.deepEqual((await index.projects()).map(x=>x.title),["Historial"]);
 await index.register(id,{draft:{script:{title:"Juicio"}}});
 await index.register(id,{draft:{script:{title:"Juicio corregido"}},approval:{projectId:"prod-1"}});
 assert.deepEqual(await index.projects(),[{id,title:"Juicio corregido",projectId:"prod-1"},{id:"legacy",title:"Historial",projectId:null}]);
 assert.equal(map.get(DIRECTOR_INDEX).data.projects.length,1);
});
