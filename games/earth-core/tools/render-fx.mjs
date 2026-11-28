import {Voice,recipes} from '../shared/audio/voices.js';
import fs from 'node:fs';
for(const [id,[duration]] of Object.entries(recipes)){
  const samples=new Float32Array(Math.ceil(48000*duration));
  const voice=new Voice(48000);voice.trigger(id);
  for(let i=0;i<samples.length;i++)samples[i]=voice.next();
  fs.writeFileSync(process.argv[2]+'/'+id+'.f32',Buffer.from(samples.buffer));
}
