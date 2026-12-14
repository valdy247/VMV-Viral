import test from 'node:test';
import assert from 'node:assert/strict';
import {BODIES,WALKS,pose,drawCharacter} from '../lib/character-system.mjs';
test('5760 poses: every leg keeps bone lengths and planted feet stay fixed in world coordinates',()=>{
 const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
 for(const b of Object.keys(BODIES))for(const w of Object.keys(WALKS)){
  let last;for(let i=0;i<480;i++){
   const p=pose(b,w,i/120);
   for(const [j,l] of p.legs.entries()){
    assert.ok(Math.abs(dist(l.a,l.knee)-p.r.thigh)<1e-8);
    assert.ok(Math.abs(dist(l.knee,l.ankle)-p.r.shin)<1e-8);
    if(l.planted){assert.ok(Math.abs(l.worldFoot[1])<1e-8);if(last?.legs[j].planted)assert.ok(dist(last.legs[j].worldFoot,l.worldFoot)<1e-8);}
   }
   assert.doesNotMatch(drawCharacter(p),/NaN|Infinity|undefined/);last=p;
  }
 }
});
