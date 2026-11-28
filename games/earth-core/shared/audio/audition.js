import {ExpeditionAudio} from './engine.js';
const $=s=>document.querySelector(s);
const [copy,audit]=await Promise.all(['./shared/text/sound.json','./docs/audio/audit.json'].map(u=>fetch(u).then(r=>r.json())));
const engine=new ExpeditionAudio();let playing=null,seq=0;
$('#back').textContent='← '+copy.back;$('h1').textContent=copy.title;$('#intro').textContent=copy.intro;
$('#volume').textContent=copy.volume;$('#stop').textContent=copy.stop;$('output').textContent=copy.ready;
$('figcaption').textContent=copy.plots;engine.setVolume(.75);
function stop(){
  seq++;playing?.pause();playing=null;document.querySelector('[aria-pressed=true]')?.setAttribute('aria-pressed','false');$('output').textContent=copy.ready;$('figure').hidden=true;
  if(engine.online){engine.slots.forEach(slot=>slot.src?.port.postMessage({id:null}));}
}
$('#stop').onclick=stop;
$('input').oninput=e=>{engine.setVolume(+e.target.value/100);if(playing)playing.volume=engine.volume;};
for(const [group,title] of [['music',copy.music],['ambience',copy.air],['sfx',copy.fx]]){
  const section=document.createElement('section'),h=document.createElement('h2'),list=document.createElement('div');h.textContent=title;section.append(h,list);$('#lists').append(section);
  for(const row of audit.clips.filter(r=>r.group===group)){
    const button=document.createElement('button'),label=copy.names[row.id]||row.label;button.textContent=label;button.setAttribute('aria-pressed','false');list.append(button);
    button.onclick=async()=>{
      stop();const ticket=seq;
      try{
        if(group==='sfx'){
          await engine.start();if(seq!==ticket)return;
          for(const track of Object.values(engine.tracks)){track.cancelScheduledValues(engine.ctx.currentTime);track.value=0;}
          engine.play(row.id);
        }else{
          playing=new Audio(new URL('../../assets/audio/'+row.id+'.opus',import.meta.url));
          playing.loop=true;playing.volume=engine.volume;await playing.play();if(seq!==ticket)return;
        }
        button.setAttribute('aria-pressed','true');$('output').textContent=copy.playing+'　'+label;
        $('figure').hidden=!row.plot;if(row.plot){$('img').src='./'+row.plot;$('img').alt=label+' '+copy.plots;}
      }catch(e){if(ticket===seq)$('#error').textContent=copy.error+'\n'+e.stack;}
    };
  }
}
