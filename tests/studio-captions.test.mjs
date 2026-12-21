import test from "node:test";
import assert from "node:assert/strict";
import {captionCues,captionFiles} from "../lib/studio-captions.mjs";
test("subtitle cards preserve approved words and edited boundaries",()=>{
 const t={start:3.1,end:6.7,text:"¡Por favor, mi amor! ¡Dame otra oportunidad! Déjame elegir otro número."};
 const c=captionCues([t]);assert.ok(c.length>1);assert.equal(c[0].start,t.start);assert.equal(c.at(-1).end,t.end);
 assert.equal(c.map(x=>x.text.replace(/\n/g," ")).join(" "),t.text);
 assert.equal(c[0].end,c[1].start);
 const f=captionFiles([t]);assert.match(f.srt,/00:00:03,100/);assert.match(f.ass,/0:00:03.10/);assert.match(f.ass,/Noto Sans/);
});
test("silence remains free of captions",()=>{
 const c=captionCues([{start:0,end:1,text:"Dos."},{start:1.7,end:3,text:"¡Cincuenta!"}]);
 assert.equal(c[0].end,1);assert.equal(c[1].start,1.7);assert.equal(c.length,2);
});
