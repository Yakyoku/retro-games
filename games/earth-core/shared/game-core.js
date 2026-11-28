// Depth is in km, time in seconds. This module has no browser dependencies.
export const HZ = 120;
export const STEP = 1 / HZ;
export const BOUNDS = Object.freeze([0, 3, 40, 660, 2890, 5150, 6371]);
export const STOPS = Object.freeze([146, 152, 160, 170, 166, 154]);
const TEMPERATURE = [15, 85, 750, 1650, 3600, 5150, 5600];
const PRESSURE = [0, .08, 1.15, 24, 136, 330, 360];
export function createState() {
  return {depth:0, zone:0, speed:0, elapsed:0, tool:'cool', heat:0, samples:0, notes:0, guesses:Array(6).fill(-1), echo:0, scanAge:-1, finished:false, returning:false, setback:0, ticks:0};
}
export function position(s) { return (s.depth - BOUNDS[s.zone]) / (BOUNDS[s.zone+1] - BOUNDS[s.zone]); }
export function temperature(s) { return Math.round(TEMPERATURE[s.zone] + position(s)*(TEMPERATURE[s.zone+1]-TEMPERATURE[s.zone])); }
export function pressure(s) { return PRESSURE[s.zone] + position(s)*(PRESSURE[s.zone+1]-PRESSURE[s.zone]); }
export function neededTool(s) { return (Math.floor(position(s)*5)+s.zone)%3===1 ? 'armor' : 'cool'; }
export function hasSample(s) { return !!(s.samples & (1<<s.zone)); }
export function scan(s) { s.scanAge=0; s.echo=0; }
export function collect(s) { if (!s.echo || hasSample(s)) return false; s.samples|=1<<s.zone; return true; }
export function tick(s,input) {
  if (s.finished) return;
  s.elapsed += STEP; s.ticks++;
  if (s.returning) {
    s.depth=Math.max(0,s.depth-6371*STEP/16);
    while(s.zone>0 && s.depth<BOUNDS[s.zone]) s.zone--;
    if (!s.depth) {s.returning=false; s.finished=true; s.speed=0;}
    return;
  }
  const drive=Math.max(0,Math.min(1,input.drive || 0));
  s.speed += (drive-s.speed) * (1-Math.exp(-STEP*2.6));
  const span=BOUNDS[s.zone+1]-BOUNDS[s.zone];
  if (s.scanAge>=0) {
    s.scanAge+=STEP;
    if(s.scanAge>.55+s.zone*.09) s.echo=1;
    if(s.scanAge>3) s.scanAge=-1;
  }
  const boost=input.fast ? 12 : 1;
  s.heat=Math.max(0,Math.min(1,s.heat+STEP*(s.tool===neededTool(s) ? -.115 : .032)*s.speed));
  if(s.setback>0) s.setback=Math.max(0,s.setback-STEP);
  if(s.heat>=1){s.depth=Math.max(BOUNDS[s.zone],s.depth-span*.022);s.heat=.35;s.setback=2.5;s.tool=neededTool(s);}
  if(!s.setback) s.depth+=span*s.speed*STEP/STOPS[s.zone]*boost;
  if(!hasSample(s)) s.depth=Math.min(s.depth,BOUNDS[s.zone]+span*.94);
  if(s.depth>=BOUNDS[s.zone+1]) {
    s.depth=BOUNDS[s.zone+1];s.echo=0;s.scanAge=-1;s.heat=.1;
    if(s.zone===5) s.returning=true;
    else s.zone++;
  }
}
const unit=n=>Number.isFinite(n) ? Math.min(1,Math.max(0,n)) : 0;
export function serialize(s){ return JSON.stringify({version:1,depth:s.depth,elapsed:s.elapsed,tool:s.tool,samples:s.samples,notes:s.notes,guesses:s.guesses,returning:s.returning,finished:s.finished}); }
export function restore(raw) {
  const s=createState(); let v;
  try {v=JSON.parse(raw);} catch {return s;}
  if(!v || v.version!==1 || !Number.isFinite(v.depth)) return s;
  s.depth=unit(v.depth/6371)*6371;
  while(s.zone<5 && s.depth>=BOUNDS[s.zone+1]) s.zone++;
  s.elapsed=Number.isFinite(v.elapsed)? Math.max(0,v.elapsed):0;
  s.tool=v.tool==='armor'?'armor':'cool';
  s.samples=(v.samples|0)&63;s.notes=(v.notes|0)&63;
  if(Array.isArray(v.guesses)) s.guesses=s.guesses.map((_,i)=>[0,1,2].includes(v.guesses[i])?v.guesses[i]:-1);
  s.returning=v.returning===true;s.finished=v.finished===true;
  return s;
}
