import {ExpeditionAudio} from './engine.js';
const aliases={collect:'sample',warn:'pulse',zone:'depth',photo:'camera',finish:'return'};
export function createAudio(){
  const sound=new ExpeditionAudio(),play=sound.play.bind(sound);
  sound.play=(id,...args)=>play(aliases[id]||id,...args);
  return sound;
}
