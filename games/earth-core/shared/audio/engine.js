import {Voice,recipes} from './voices.js';

export const scores=['explore','discovery','tension','still'];
const cues=['drip','rock','shimmer','plate','iron','crystal'];
const mainUrl=new URL('../../assets/audio/',import.meta.url);
const smooth=(param,value,t,seconds=.13)=>param.setTargetAtTime(value,t,seconds);
function gain(ctx,value,output){
  const node=ctx.createGain();node.gain.value=value;if(output)node.connect(output);return node;
}
function impulse(ctx,zone){
  const sec=[1.85,.85,.65,.42,2.1,2.65][zone],n=Math.round(sec*ctx.sampleRate);
  const ir=ctx.createBuffer(2,n,ctx.sampleRate);let seed=9781+zone;
  for(let c=0;c<2;c++){
    const a=ir.getChannelData(c);let low=0;
    for(let i=0;i<n;i++){
      seed=(Math.imul(seed,1664525)+1013904223)|0;
      const t=i/ctx.sampleRate;low+=.22*(seed/2147483648-low);
      if(t>.012)a[i]=low*Math.exp(-6*t/sec);
    }
    for(let j=1;j<=4;j++)a[Math.floor((.019*j+.0017*c)*ctx.sampleRate)]+=.82/j;
  }
  return ir;
}
async function loadTrack(ctx,id){
  // Some tablet browsers decode AAC but cannot open an Ogg/Opus container.
  const decode=async ext=>{
    const res=await fetch(new URL(id+'.'+ext,mainUrl));
    if(!res.ok)throw Error('Audio '+id+' '+res.status);
    return ctx.decodeAudioData(await res.arrayBuffer());
  };
  try{return await decode('opus');}
  catch{return decode('m4a');}
}
export class ExpeditionAudio {
  constructor(){this.zone=-1;this.volume=1;this.memory={};this.manual=null;this.serial=0;this.muteUntil=0;this.nextSound=0;this.nextDrill=0;this.discoveryEnd=0;this.fallbackBuffers=new Map();}
  start(){
    if(this.ctx?.state==='suspended')this.ctx.resume().catch(()=>{});
    if(!this.ready)this.ready=this.init().catch(e=>{this.ready=null;throw e;});
    return this.ready;
  }
  async init(){
    const ctx=this.ctx=new AudioContext({sampleRate:48000,latencyHint:'interactive'});
    await ctx.resume();
    const limiter=ctx.createDynamicsCompressor();
    limiter.threshold.value=-4;limiter.knee.value=1;limiter.ratio.value=20;
    limiter.attack.value=.003;limiter.release.value=.16;
    // A sample-wise ceiling also bounds impulses during compressor attack.
    const ceiling=ctx.createWaveShaper(),curve=new Float32Array(4097);
    for(let i=0;i<curve.length;i++)curve[i]=Math.max(-.94,Math.min(.94,i/2048-1));
    ceiling.curve=curve;ceiling.oversample='2x';limiter.connect(ceiling).connect(gain(ctx,.823,ctx.destination));
    this.master=gain(ctx,this.volume,limiter);
    const mix=gain(ctx,1,this.master);
    this.musicBus=gain(ctx,1,mix);
    this.airColor=ctx.createBiquadFilter();this.airColor.type='lowpass';this.airColor.Q.value=.65;this.airColor.connect(mix);
    this.airBus=gain(ctx,1,this.airColor);this.fxBus=gain(ctx,.60,mix);
    this.rooms=Array.from({length:6},(_,i)=>{
      const send=gain(ctx,0),convolver=ctx.createConvolver();convolver.buffer=impulse(ctx,i);
      send.connect(convolver).connect(gain(ctx,.22,mix));return send;
    });
    let hasWorklet=false;
    if(ctx.audioWorklet){
      try {await ctx.audioWorklet.addModule(new URL('./worklet.js',import.meta.url));hasWorklet=true;}
      catch { /* Offline buffer synthesis supplies identical voices on older contexts. */ }
    }
    this.slots=Array.from({length:8},()=>{
      const filter=ctx.createBiquadFilter();filter.type='lowpass';filter.frequency.value=12000;
      const p=ctx.createPanner();p.panningModel='HRTF';p.distanceModel='inverse';p.refDistance=1.4;p.rolloffFactor=.7;p.maxDistance=40;
      filter.connect(p).connect(this.fxBus);
      for(const room of this.rooms)p.connect(room);
      const src=hasWorklet?new AudioWorkletNode(ctx,'expedition-voice',{numberOfInputs:0,numberOfOutputs:1,outputChannelCount:[1]}):null;
      if(src)src.connect(filter);
      return {src,filter,p,end:0};
    });
    const ids=[...scores,...Array.from({length:6},(_,i)=>'air'+i)];
    this.tracks={};
    const data=await Promise.all(ids.map(id=>loadTrack(ctx,id)));
    const start=ctx.currentTime+.055;
    ids.forEach((id,i)=>{
      const source=ctx.createBufferSource();source.buffer=data[i];source.loop=true;
      const strip=gain(ctx,0,i<4?this.musicBus:this.airBus);
      source.connect(strip);source.start(start);this.tracks[id]=strip.gain;
    });
    this.zone=-1;this.mode=null;this.text=null;this.online=true;this.update(this.memory);
    return this;
  }
  setVolume(value){
    this.volume=Math.max(0,Math.min(1,Number(value)||0));if(this.master)smooth(this.master.gain,this.volume,this.ctx.currentTime);
  }
  silence(seconds=1.8){
    if(!this.online)return;const t=this.ctx.currentTime;
    this.muteUntil=t+seconds;smooth(this.master.gain,.00001,t,.07);smooth(this.master.gain,this.volume,t+seconds,.9);
  }
  update(state={}){
    this.memory=state;if(!this.online)return;
    const t=this.ctx.currentTime,zone=Math.min(5,Math.max(0,Math.floor(state.zone||0)));
    const oldZone=this.zone;
    // Rebalance the noise spectrum continuously within each geological layer.
    const depth=Math.min(6371,Math.max(0,state.depth||0));
    const band=Math.floor(depth/12);
    if(band!==this.band){smooth(this.airColor.frequency,9200*Math.pow(.09,depth/6371),t,.75);this.band=band;}
    if(zone!==oldZone){
      if(oldZone>=0){smooth(this.tracks['air'+oldZone],0,t,.85);smooth(this.rooms[oldZone].gain,0,t,.38);}
      this.zone=zone;smooth(this.tracks['air'+zone],1,t,.85);smooth(this.rooms[zone].gain,1,t,.40);
      if(zone===5 && oldZone>=0)this.silence();
    }
    const mode=this.manual||state.mode||(t<this.discoveryEnd?'discovery':zone===5?'still':state.heat>.78?'tension':'explore');
    if(mode!==this.mode&&scores.includes(mode)){
      if(this.mode)smooth(this.tracks[this.mode],0,t,.72);smooth(this.tracks[mode],1,t,.72);this.mode=mode;
    }
    const text=!!(state.text||state.panel);
    if(this.text!==text){smooth(this.musicBus.gain,text?.66:1,t,.28);this.text=text;}
    if(state.volume!==undefined && state.volume!==this.volume)this.setVolume(state.volume);
    const speed=Math.min(1,Math.abs(state.moving??state.speed??0));
    if(!this.manual&&speed>.015&&!text&&t>this.muteUntil){
      if(t>this.nextDrill){this.nextDrill=t+1.05;this.play('drill',[.15,-.54,-1.8],.16+zone*.11);}
      if(t>this.nextSound){
        this.nextSound=t+3.2+Math.random()*3;
        this.play(cues[zone],[(Math.random()-.5)*6,-.2,-2-Math.random()*2],zone*.08);
      }
    }
  }
  play(id,pos=[0,0,-1.3],occlusion=0){
    if(!this.online||!recipes[id])return;
    const ctx=this.ctx,t=ctx.currentTime;if(id==='sample'||id==='memo')this.discoveryEnd=t+7.2;
    const slot=this.slots.reduce((a,b)=>a.end<b.end?a:b);
    slot.end=t+recipes[id][0];
    const seed=48217+(++this.serial)*683;
    slot.p.positionX.value=pos[0];slot.p.positionY.value=pos[1];slot.p.positionZ.value=pos[2];
    slot.filter.frequency.setValueAtTime(14000*Math.pow(.035,Math.min(1,Math.max(0,occlusion))),t);
    const pitch=id==='drill'?1-.078*Math.max(0,this.zone):1;
    if(slot.src)slot.src.port.postMessage({id,seed,pitch});
    else {
      const key=id+pitch;let buf=this.fallbackBuffers.get(key);
      if(!buf){buf=ctx.createBuffer(1,Math.ceil(recipes[id][0]*ctx.sampleRate),ctx.sampleRate);
        const voice=new Voice(ctx.sampleRate);voice.trigger(id,seed,pitch);const a=buf.getChannelData(0);
        for(let i=0;i<a.length;i++)a[i]=voice.next();this.fallbackBuffers.set(key,buf);}
      const src=ctx.createBufferSource();src.buffer=buf;src.connect(slot.filter);src.start();
    }
  }
}
