// The render loop writes primitives into bounded typed arrays. Statistics and
// JSON serialization happen only once, after measurement has stopped.
export const FRAME_FIELDS = ['intervalMs','zone','mode','bufferWidth','bufferHeight',
  'leftWidth','leftHeight','rightWidth','rightHeight','drawCalls','triangles','points','reportedXRHz'];
export const FRAME_MODES = ['screen','diorama','cockpit'];
const round = n=>Math.round(n*1000)/1000;

export class FrameSeries {
  constructor(capacity=8192){
    this.values=new Float64Array(capacity*FRAME_FIELDS.length);
    this.capacity=capacity;
    this.count=0;
    this.last=null;
    this.elapsed=0;
    this.invalid=0;
  }
  record(ms,zone,mode,w,h,lw,lh,rw,rh,calls,triangles,points,xrHz){
    if(this.count>=this.capacity)return;
    if(!Number.isFinite(ms)){this.invalid++;return;}
    if(this.last===null){this.last=ms;return;}
    const delta=ms-this.last;
    if(delta<=0){this.invalid++;return;}
    this.last=ms;
    this.elapsed+=delta;
    let i=this.count++*FRAME_FIELDS.length;
    const v=this.values;
    v[i++]=delta;v[i++]=zone;v[i++]=mode;v[i++]=w;v[i++]=h;
    v[i++]=lw;v[i++]=lh;v[i++]=rw;v[i++]=rh;
    v[i++]=calls;v[i++]=triangles;v[i++]=points;v[i]=xrHz;
  }
  report(targetHz){
    const samples=[],times=[],segments=[],modes=new Set(),zones=new Set(),dimensions=new Set(),rates=new Set();
    let overGoal=0,missedGoal=0,missedXR=0,xrRateSamples=0,peakCalls=0,peakTris=0,peakPoints=0;
    for(let n=0;n<this.count;n++){
      const offset=n*FRAME_FIELDS.length, row=Array.from(this.values.subarray(offset,offset+FRAME_FIELDS.length));
      const [ms,zone,mode,w,h,lw,lh,rw,rh,calls,tris,points,reported]=row;
      times.push(ms);modes.add(FRAME_MODES[mode]);zones.add(zone);
      dimensions.add(JSON.stringify({buffer:[w,h],views:mode?[[lw,lh],[rw,rh]]:[]}));
      peakCalls=Math.max(peakCalls,calls);peakTris=Math.max(peakTris,tris);peakPoints=Math.max(peakPoints,points);
      const periods=ms*targetHz/1000;
      if(periods>1.05)overGoal++;
      missedGoal+=Math.max(0,Math.round(periods)-1);
      if(reported>0){
        rates.add(reported);xrRateSamples++;
        missedXR+=Math.max(0,Math.round(ms*reported/1000)-1);
      }
      // Segment boundaries preserve changes of layer, mode, resolution or reference rate.
      const signature=[zone,mode,w,h,lw,lh,rw,rh,reported].join(',');
      let segment=segments.at(-1);
      if(segment?.signature!==signature){
        segment={signature,firstSample:n,count:0,durationMs:0,zone,mode:FRAME_MODES[mode],
          buffer:[w,h],views:mode?[[lw,lh],[rw,rh]]:[],reportedHz:reported||null,
          times:[],peakCalls:0,peakTriangles:0,peakPoints:0};
        segments.push(segment);
      }
      segment.count++;segment.durationMs+=ms;segment.times.push(ms);
      segment.peakCalls=Math.max(segment.peakCalls,calls);
      segment.peakTriangles=Math.max(segment.peakTriangles,tris);
      segment.peakPoints=Math.max(segment.peakPoints,points);
      row[0]=round(ms);samples.push(row);
    }
    for(const s of segments){
      s.times.sort((a,b)=>a-b);
      s.p50Ms=round(s.times[Math.ceil(s.count*.5)-1]);
      s.p95Ms=round(s.times[Math.ceil(s.count*.95)-1]);
      s.durationMs=round(s.durationMs);
      delete s.times;delete s.signature;
    }
    times.sort((a,b)=>a-b);
    const quantile=p=>times.length?round(times[Math.ceil(times.length*p)-1]):null;
    return {sampleCount:this.count,durationMs:round(this.elapsed),invalidTimestamps:this.invalid,
      meanCallbackHz:this.elapsed?round(this.count*1000/this.elapsed):null,
      p50Ms:quantile(.50),p95Ms:quantile(.95),maxIntervalMs:quantile(1),
      goalHz:targetHz,intervalsOver105PctOfGoal:overGoal,estimatedMissedGoalSlots:missedGoal,
      xrRateSampleCount:xrRateSamples,reportedXRRates:[...rates],estimatedMissedReportedXRSlots:xrRateSamples?missedXR:null,
      peakCalls,peakTriangles:peakTris,peakPoints,observedModes:[...modes],zones:[...zones],
      renderDimensions:[...dimensions].map(t=>JSON.parse(t)),capacity:this.capacity,
      fields:FRAME_FIELDS,modes:FRAME_MODES,segments,samples};
  }
}
