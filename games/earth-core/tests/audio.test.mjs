import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {recipes,Voice} from '../shared/audio/voices.js';
const audit=JSON.parse(fs.readFileSync(new URL('../docs/audio/audit.json',import.meta.url)));
test('48 kHz field recordings and scores meet export measurements',()=>{
  assert.equal(audit.rate,48000);assert.equal(audit.clips.filter(c=>c.group==='music').length,4);
  assert.equal(audit.clips.filter(c=>c.group==='ambience').length,6);
  for(const c of audit.clips){
    assert.ok(c.peakDb<0,c.id);assert.equal(c.clipped,0);assert.ok(c.finite);
    assert.ok(Math.abs(c.dc)<.001);assert.ok(c.quietFraction<.5);
    if(c.plot)assert.ok(fs.statSync(new URL('../'+c.plot,import.meta.url)).size>0);
  }
  assert.ok(Math.abs(audit.clips.find(c=>c.group==='mix').lufs+16)<2);
});
test('every live recipe has a measured export and a finite non-silent attack',()=>{
  const fx=audit.clips.filter(c=>c.group==='sfx');assert.ok(fx.length>=30);
  for(const id of Object.keys(recipes)){
    assert.ok(fx.some(c=>c.id===id));const voice=new Voice(48000);voice.trigger(id,45);
    let peak=0;for(let i=0;i<2400;i++)peak=Math.max(peak,Math.abs(voice.next()));
    assert.ok(Number.isFinite(peak)&&peak>.001,id);
  }
});
