import {FrameSeries} from './frame-series.js';

const KEY='hidden-world:earth-core:frame-profile:';
const WINDOW_MS=30000;

export async function installProfiler({renderer,state,xr,panel}){
  const url=new URL('./text/profiler.json',import.meta.url);
  const response=await fetch(url);
  if(!response.ok)throw Error('Frame profiler labels: '+response.status);
  const t=await response.json();
  const box=document.createElement('details');
  box.id='frame-profiler';
  box.style.cssText='max-width:min(360px,88vw);max-height:65dvh;overflow:auto;background:#11201ff2;color:#f3efdc;padding:5px 9px;line-height:1.6;font:14px system-ui';
  box.innerHTML='<summary>'+t.title+'</summary><label>'+t.device+' <input maxlength="80" size="14"></label>'+
    '<div><button data-action="screen">'+t.screen+'</button><button data-action="xr">'+t.xr+'</button><button data-action="stop" hidden>'+t.stop+'</button></div>'+
    '<p data-status aria-live="polite"></p><small>'+t.note+'</small><div><button data-file="screen">'+t.screenFile+'</button><button data-file="xr">'+t.xrFile+'</button></div>';
  panel.append(box);
  const status=box.querySelector('[data-status]'),stop=box.querySelector('[data-action="stop"]');
  const label=box.querySelector('input'),gl=renderer.getContext();
  const previous={screen:null,xr:null};
  let active=null,armed=false,lastSecond=-1;
  function refresh(){
    for(const button of box.querySelectorAll('[data-action]:not([data-action="stop"])'))button.disabled=Boolean(active||armed);
    stop.hidden=!active&&!armed;stop.textContent=armed?t.cancel:t.stop;
    for(const button of box.querySelectorAll('[data-file]'))button.disabled=!previous[button.dataset.file];
  }
  function display(report,feedback){
    status.textContent='P50 '+(report.p50Ms??'—')+' ms · P95 '+(report.p95Ms??'—')+' ms · '+t.gap+' '+report.estimatedMissedGoalSlots+t.unit+' · '+feedback;
  }
  for(const kind of ['screen','xr']){
    try{
      const item=JSON.parse(localStorage.getItem(KEY+kind));
      if(item?.schema===1&&item.kind===kind&&typeof item.endedAt==='string'&&Array.isArray(item.samples))previous[kind]=item;
    }catch{/* Storage may be unavailable; in-memory export still works. */}
  }
  const latest=[previous.screen,previous.xr].filter(Boolean).sort((a,b)=>b.endedAt.localeCompare(a.endedAt))[0];
  if(latest)display(latest,t.saved);else status.textContent=t.ready;
  function begin(kind){
    const ext=gl.getExtension('WEBGL_debug_renderer_info');
    active={kind,series:new FrameSeries(),startedAt:new Date().toISOString(),
      device:{operatorLabel:label.value.trim(),userAgent:navigator.userAgent,renderer:gl.getParameter(ext?ext.UNMASKED_RENDERER_WEBGL:gl.RENDERER),
        devicePixelRatio:window.devicePixelRatio,viewportCSS:[innerWidth,innerHeight],screenCSS:[screen.width,screen.height]}};
    armed=false;lastSecond=-1;status.textContent=t.active;refresh();
  }
  function finish(reason){
    if(!active){armed=false;status.textContent=t.ready;refresh();return;}
    const run=active;active=null;armed=false;
    const report={schema:1,kind:run.kind,device:run.device,startedAt:run.startedAt,endedAt:new Date().toISOString(),
      page:location.pathname,stopReason:reason,timeSource:run.kind==='xr'?'XRSession.requestAnimationFrame callback timestamp':'window.requestAnimationFrame callback timestamp',
      xrRequest:run.kind==='xr'?{requestedHz:xr.requestedHz,status:xr.rateRequestStatus}:null,
      ...run.series.report(run.kind==='xr'?72:60)};
    previous[run.kind]=report;
    let message=t.saved;
    try{localStorage.setItem(KEY+run.kind,JSON.stringify(report));}catch{message=t.memory;}
    display(report,message);refresh();
  }
  box.querySelector('[data-action="screen"]').onclick=()=>begin('screen');
  box.querySelector('[data-action="xr"]').onclick=()=>{armed=true;status.textContent=t.armed;refresh();};
  stop.onclick=()=>finish('operator');
  for(const button of box.querySelectorAll('[data-file]')){
    button.onclick=()=>{
      const report=previous[button.dataset.file];if(!report)return;
      const link=document.createElement('a');
      link.href=URL.createObjectURL(new Blob([JSON.stringify(report)],{type:'application/json'}));
      link.download='earth-core-'+report.kind+'-'+report.endedAt.replace(/[:.]/g,'-')+'.json';
      document.body.append(link);link.click();link.remove();
      setTimeout(()=>URL.revokeObjectURL(link.href),1000);
    };
  }
  renderer.xr.addEventListener('sessionstart',()=>{
    if(active?.kind==='screen')finish('entered-xr');
    if(armed){
      begin('xr');
      const session=renderer.xr.getSession();
      const onVisibility=()=>{if(session.visibilityState==='hidden'&&active?.kind==='xr')finish('xr-hidden');};
      session.addEventListener('visibilitychange',onVisibility);
      session.addEventListener('end',()=>session.removeEventListener('visibilitychange',onVisibility),{once:true});
    }
  });
  renderer.xr.addEventListener('sessionend',()=>{if(active?.kind==='xr')finish('xr-session-ended');});
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&active?.kind==='screen')finish('page-hidden');});
  window.addEventListener('pagehide',()=>{if(active)finish('page-hidden');});
  refresh();
  return function sample(ms,xrFrame){
    if(!active)return;
    const immersive=Boolean(xrFrame&&renderer.xr.isPresenting);
    if((active.kind==='xr')!==immersive)return;
    const session=immersive?renderer.xr.getSession():null;
    if(session?.visibilityState==='hidden'){finish('xr-hidden');return;}
    const layer=immersive?renderer.xr.getBaseLayer():null;
    const eyes=immersive?renderer.xr.getCamera().cameras:null;
    const left=eyes?.[0]?.viewport,right=eyes?.[1]?.viewport;
    const info=renderer.info.render,series=active.series;
    series.record(ms,state.zone+1,immersive?(xr.displayMode==='cockpit'?2:1):0,
      immersive?(layer?.framebufferWidth??layer?.textureWidth??0):gl.drawingBufferWidth,
      immersive?(layer?.framebufferHeight??layer?.textureHeight??0):gl.drawingBufferHeight,
      left?.z??0,left?.w??0,right?.z??0,right?.w??0,info.calls,info.triangles,info.points,
      session?.frameRate??0);
    if(series.elapsed>=WINDOW_MS||series.count>=series.capacity){finish(series.elapsed>=WINDOW_MS?'duration':'capacity');return;}
    const second=Math.floor(series.elapsed/1000);
    if(second!==lastSecond){lastSecond=second;status.textContent=t.active+' '+second+' / 30 s';}
  };
}
