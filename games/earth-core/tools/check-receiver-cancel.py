"""Test superseded receiver requests from the normal PC menu and its actual final audio bus."""
import argparse
import base64
import json
import os
from functools import partial
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from pathlib import Path
import threading
import numpy as np
from playwright.sync_api import sync_playwright

ROOT=Path(__file__).resolve().parents[1]
RATE=48000
class Quiet(SimpleHTTPRequestHandler):
    def log_message(self,*args):pass

# Replace the destination clock for deterministic action times. Suppress only
# loop sources during this receiver-isolation measurement. Do not synthesize
# receiver sounds or bypass the application's buttons, cancellation, or mixer.
INSTALL="""window.sources=[];window.loadedLoops=0;
window.AudioContext=function(){
  const ctx=new OfflineAudioContext(2,48000*3,48000);
  window.realResume=ctx.resume.bind(ctx);ctx.resume=async()=>{};window.measuredContext=ctx;return ctx;
};
const start=AudioBufferSourceNode.prototype.start,stop=AudioBufferSourceNode.prototype.stop;
AudioBufferSourceNode.prototype.start=function(t,...args){
  if(this.loop){window.loadedLoops++;return;}
  if(this.receiverPhase){
    const entry={phase:this.receiverPhase,start:t};this.__receipt=entry;window.sources.push(entry);
  }
  return start.call(this,t,...args)
};
AudioBufferSourceNode.prototype.stop=function(t=0){
  if(this.__receipt)this.__receipt.stoppedAt=this.context.currentTime;
  return stop.call(this,t)
};"""

CAPTURE="""async scenario=>{
  const click=id=>document.getElementById(id).click();
  const ctx=window.measuredContext;
  click('obs-solid');
  if(scenario!=='reference')click('obs-both');
  await new Promise(r=>setTimeout(r,30));
  const time=scenario==='medium'?.84:.32;
  const switched=ctx.suspend(time).then(async()=>{
    if(scenario==='medium'){click('obs-liquid');click('obs-sOnly')}
    else click('obs-pOnly');
    await new Promise(r=>setTimeout(r,30));await window.realResume();
  });
  const output=await ctx.startRendering();await switched;
  const pcm=output.getChannelData(0);const bytes=new Uint8Array(pcm.buffer);
  let b='';for(let i=0;i<bytes.length;i+=8192)b+=String.fromCharCode(...bytes.subarray(i,i+8192));
  return [btoa(b),window.sources];
}"""

def run(site,out):
    os.environ.setdefault('EGL_PLATFORM','surfaceless');os.environ.setdefault('LIBGL_ALWAYS_SOFTWARE','1')
    server=ThreadingHTTPServer(('127.0.0.1',0),partial(Quiet,directory=site))
    threading.Thread(target=server.serve_forever,daemon=True).start()
    results={};signals={}
    try:
        with sync_playwright() as p:
            browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox','--use-gl=angle','--use-angle=gl-egl','--ignore-gpu-blocklist','--disable-dev-shm-usage'])
            for case in ['reference','restart','medium']:
                page=browser.new_page(viewport={'width':900,'height':640},device_scale_factor=.5)
                errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
                page.add_init_script(INSTALL)
                page.goto(f'http://127.0.0.1:{server.server_port}/experiments/01-pc/')
                page.wait_for_function('window.earthReady',timeout=90000)
                for id in ['start','dismiss','menu','open-receiver']:page.click('#'+id,timeout=30000)
                page.wait_for_function('loadedLoops===10')
                pcm,sources=page.evaluate(CAPTURE,case)
                assert not errors,errors
                signals[case]=np.frombuffer(base64.b64decode(pcm),'<f4')
                assert np.isfinite(signals[case]).all()
                results[case]={'scheduled':sources}
                page.close()
            browser.close()
    finally:
        server.shutdown();server.server_close()
    diff=float(np.max(abs(signals['reference']-signals['restart'])))
    assert np.max(abs(signals['reference']))>.05 and diff<1e-7,diff
    # A solid P had already sounded. Liquid/S-only must not leave the previously
    # scheduled solid S audible at ~1.18 s, or anywhere after the settling interval.
    m=signals['medium']
    assert np.max(abs(m[:round(.84*RATE)]))>.05
    tail=float(np.max(abs(m[round(1.12*RATE):])))
    assert tail<1e-7,tail
    for case in ['restart','medium']:
        assert {s['phase'] for s in results[case]['scheduled'] if 'stoppedAt' in s}=={'P','S'}
    doc={'sampleRate':RATE,'entry':'PC title > start > close memo > menu > receiver',
        'condition':'OfflineAudioContext 3s, loop sources held silent for waveform isolation, left final bus, no movement',
        'restartReferenceDifferencePeak':diff,'liquidSOnlyPeakAfter1120ms':tail,'cases':results}
    out.write_text(json.dumps(doc,ensure_ascii=False,indent=2)+'\n')
    print(json.dumps(doc))
if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--site',type=Path,default=ROOT);parser.add_argument('--out',type=Path,default=ROOT/'docs/batch1/audio/cancellation.json')
    args=parser.parse_args();run(args.site,args.out)
