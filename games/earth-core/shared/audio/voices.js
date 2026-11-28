// Resonator recipes: duration, fundamental, pitch ratio at release, noise share,
// decay, FM index, delayed strike interval. All frequencies are in Hz.
export const recipes = {
  sonar: [1.15,420,1.62,.01,3,1,0], echo:[1.6,680,.60,.02,4,1.3,.27],
  sample:[.82,470,.54,.24,4,2.3,.18], camera:[.19,890,.22,.7,8,1,.065],
  cool:[1.5,300,.33,.88,2,1,0], armor:[.62,200,.27,.28,5,5,.12],
  menu:[.35,365,1.50,.015,5,.6,0], boost:[1.2,45,3.1,.35,2,1.2,0],
  arrive:[2.3,150,1.5,.02,2,1.4,.42], rock:[.83,130,.44,.56,5,3,.1],
  click:[.1,780,.8,.1,8,2.1,0], memo:[.9,390,1.32,.01,3,1,.24],
  drill:[1.3,58,.78,.26,2,4,.12], rattle:[.87,200,.8,.72,5,4,.096],
  crack:[.5,1200,.12,.72,9,2.7,.034], gravel:[.88,760,.46,.85,4,5,.048],
  drip:[.4,990,.45,.09,7,1.8,0], splash:[.73,280,.34,.85,4,1,.07],
  current:[1.9,99,.6,.68,2,2,0], bubble:[.54,166,3.1,.08,4,3,.14],
  vent:[1.6,200,.65,.9,2,3,0], crystal:[1.4,1320,.98,.01,3,2.3,.31],
  shimmer:[1.64,990,1.1,.02,3,1.5,.22], plate:[.9,83,.4,.27,4,4,.17],
  rumble:[2.2,48,.65,.5,2,3,.4], iron:[1.4,71,.8,.26,3,4.1,.21],
  flux:[1.2,120,1.76,.14,2,2.4,.26], pulse:[.75,52,.72,.04,5,2,.2],
  thaw:[1.12,720,.53,.51,3,1.2,.13], shutter:[.36,350,.34,.58,8,2,.075],
  launch:[1.35,44,2.4,.17,2,3.7,.29], return:[1.8,190,2,.03,3,1,.36],
  page:[.28,540,.63,.82,5,.5,0], latch:[.34,520,.24,.42,6,4,.09],
  depth:[.95,220,1.125,.025,4,.7,.27], rest:[1.4,330,.75,.01,3,.4,.4]
};
const tau = Math.PI*2;
export class Voice {
  constructor(rate){this.rate=rate; this.remaining=0;}
  trigger(id, seed=45,pitch=1){
    this.r=recipes[id]; if(!this.r){this.remaining=0;return;}
    this.pitch=pitch; this.index=0; this.remaining=Math.round(this.r[0]*this.rate);
    this.phase=0;this.mod=0;this.low=0;this.prev=0;this.dc=0;this.rand=seed|0;
  }
  next(){
    if(this.remaining<=0)return 0;
    this.remaining--;
    const [dur,hz,ratio,noise,decay,fm,repeat]=this.r;
    const t=this.index++/this.rate, u=t/dur;
    this.rand=(Math.imul(1664525,this.rand)+1013904223)|0;
    const white=this.rand/2147483648;
    const cutoff=Math.min(.72,(hz*4+290)/this.rate*5.4);
    this.low+=cutoff*(white-this.low);
    const dt=tau*hz*this.pitch/this.rate*(1+(ratio-1)*u);
    this.phase+=dt;this.mod+=dt*1.493;
    const impact=repeat ? .38+.62*Math.exp(-9*(t%repeat)/repeat) : 1;
    const envelope=Math.min(1,t/.008)*Math.exp(-decay*u)*Math.min(1,this.remaining/(this.rate*.065))*impact;
    const tone=Math.sin(this.phase+fm*Math.sin(this.mod)*Math.exp(-3*u))+.27*Math.sin(2.39*this.phase);
    const out=.68*envelope*((1-noise)*tone+noise*(2.8*this.low+.14*white));
    this.dc=out-this.prev+.998*this.dc;this.prev=out;
    return .94*Math.tanh(this.dc/.94);
  }
}
