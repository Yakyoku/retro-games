import {Voice} from './voices.js';
class ExpeditionVoice extends AudioWorkletProcessor {
  constructor(){super();this.voice=new Voice(sampleRate);this.port.onmessage=e=>this.voice.trigger(e.data.id,e.data.seed,e.data.pitch);}
  process(inputs,outputs){const buf=outputs[0][0];if(buf)for(let i=0;i<buf.length;i++)buf[i]=this.voice.next();return true;}
}
registerProcessor('expedition-voice',ExpeditionVoice);
