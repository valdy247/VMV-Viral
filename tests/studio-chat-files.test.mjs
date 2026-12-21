import test from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import {createHash} from "node:crypto";
import {chatFileUrl,readChatImage,prepareChatFiles} from "../lib/studio-chat-files.mjs";
const file={file_id:"file_example",download_url:"https://files.oaiusercontent.com/example"};
const a={id:"native-file-test",title:"Native test",imageFiles:[file,file],imageLabels:["First","Second"],clips:[{duration:15,references:[1,0],prompt:"Exact approved prompt"}],dialogue:[],audioMode:"none"};
test("native file schema accepts approved platform URLs only",()=>{
 assert.equal(chatFileUrl(file.download_url).hostname,"files.oaiusercontent.com");
 for(const url of ["http://files.oaiusercontent.com/a","https://127.0.0.1/","https://files.oaiusercontent.com.evil.com/a","https://evil.com/","https://user@files.oaiusercontent.com/a"])assert.throws(()=>chatFileUrl(url));
});
test("preserves existing PNG and converts webp without changing pixels",async()=>{
 const data={create:{width:10,height:20,channels:3,background:"red"}};
 const png=await sharp(data).png().toBuffer(),webp=await sharp(data).webp({lossless:true}).toBuffer();
 assert.deepEqual(await readChatImage(file,async()=>new Response(png)),png);
 const converted=await readChatImage(file,async()=>new Response(webp));
 assert.deepEqual(await sharp(converted).raw().toBuffer(),await sharp(webp).raw().toBuffer());
 await assert.rejects(readChatImage(file,async()=>new Response("bad")),/Imagen inválida/);
 await assert.rejects(readChatImage(file,async()=>new Response(null,{status:302,headers:{location:"https://127.0.0.1/"}})),/No se pudo/);
});
test("stages exact ordered files and preserves prompts without starting production",async()=>{
 const buffers=[Buffer.from("one"),Buffer.from("two")];let i=0;const staged=[];
 const result=await prepareChatFiles(a,{read:async()=>buffers[i++],prepare:async p=>{
  assert.deepEqual(p.clips,a.clips);assert.equal(p.images[0].sha256,createHash("sha256").update(buffers[0]).digest("hex"));return {id:a.id,phase:"direct-draft",uploads:[{url:"private"}]};
 },upload:async(path,b,mime)=>staged.push({path,b,mime})});
 assert.equal(result.imagesStaged,true);assert.equal(result.uploads,undefined);
 assert.deepEqual(staged.map(x=>x.path),["projects/native-file-test/direct-upload-01.png","projects/native-file-test/direct-upload-02.png"]);
 assert.deepEqual(staged.map(x=>x.b),buffers);
});
