// The pitch and timing are deliberately expanded for listening. These are
// sonifications of two model arrivals, not sampled or scaled seismograms.
const tau = Math.PI * 2;
const lengths = { P: .4, S: .72 };
const buffersByContext = new WeakMap();

function wave(phase, t, liquid, audible) {
  const duration = lengths[phase];
  if (!duration || t < 0 || t >= duration || (phase === 'S' && liquid)) return 0;
  // The two views retain the same attacks, decays and scattered arrivals.
  // Only carrier frequencies differ so individual cycles can fit on the chart.
  const carrierScale = audible ? 1 : .053;
  const end = Math.min(1, (duration - t) / .042);
  if (phase === 'P') {
    // A compact initial compression and a small, delayed return from the rock.
    const env = (1 - Math.exp(-t / .006)) * Math.exp(-t / .079);
    const carrier = tau * carrierScale * (383 * t + 7.8 * (1 - Math.exp(-t / .055)));
    const r = Math.max(0,t-.053);
    const tail = .17 * (1-Math.exp(-r/.013)) * Math.exp(-r/.072)
      * Math.sin(tau * carrierScale * 327 * r);
    return end * (env * (.72 * Math.sin(carrier) + .21 * Math.sin(carrier * 1.96)) + tail);
  }
  // A broader shear arrival with a dispersive coda. Add mid-band body so
  // the lower packet also has energy above a small speaker's bass roll-off.
  const env = (1-Math.exp(-t/.037)) * Math.exp(-t/.197);
  const coda = Math.max(0,t-.151);
  const swell = .35 * (1-Math.exp(-coda/.039)) * Math.exp(-coda/.14);
  const carrier = tau * carrierScale * (107*t + 2.5*(1-Math.exp(-t/.14)));
  const modes = .63*Math.sin(carrier) + .26*Math.sin(carrier*2.025) + .11*Math.sin(carrier*3.07);
  return end * (env*modes + swell*Math.sin(tau*carrierScale*148*coda));
}

export function receiverTrace(phase, elapsed, liquid=false) {
  return wave(phase, elapsed, liquid, false);
}

export function receiverSignal(phase, elapsed, liquid=false) {
  return wave(phase, elapsed, liquid, true);
}

export function receiverPacket(ctx, destination, {phase, liquid=false, time, gain=1}) {
  if (!lengths[phase] || (phase === 'S' && liquid)) return null;
  let cache=buffersByContext.get(ctx);
  if (!cache) {cache=new Map();buffersByContext.set(ctx,cache);}
  if (!cache.has(phase)) {
    const buffer=ctx.createBuffer(1,Math.ceil(ctx.sampleRate*lengths[phase]),ctx.sampleRate);
    const channel=buffer.getChannelData(0);
    for(let i=0;i<channel.length;i++) channel[i]=receiverSignal(phase,i/ctx.sampleRate,liquid);
    cache.set(phase,buffer);
  }
  const source=ctx.createBufferSource(), level=ctx.createGain();
  source.buffer=cache.get(phase);
  source.receiverPhase=phase;
  level.gain.value=(phase==='P' ? .32 : .37) * gain;
  source.connect(level).connect(destination);
  source.onended=()=>{source.disconnect();level.disconnect();};
  source.start(time);
  return source;
}
