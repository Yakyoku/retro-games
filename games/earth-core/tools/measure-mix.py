"""Render a 24-second scene through Chromium's actual Web Audio graph and audit the output."""
import base64, importlib.util, json, os, sys, threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import numpy as np
from playwright.sync_api import sync_playwright

root=Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location("audio_render",root/"tools/render-audio.py")
render=importlib.util.module_from_spec(spec)
sys.dont_write_bytecode=True
spec.loader.exec_module(render)

class Quiet(SimpleHTTPRequestHandler):
    def log_message(self,*args):pass

def measure():
    server=ThreadingHTTPServer(('127.0.0.1',0),partial(Quiet,directory=root))
    threading.Thread(target=server.serve_forever,daemon=True).start()
    try:
        with sync_playwright() as playwright:
            browser=playwright.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox'])
            page=browser.new_page()
            page.goto(f'http://127.0.0.1:{server.server_port}/sound-test.html')
            encoded=page.evaluate("""async()=>{
              const {ExpeditionAudio}=await import('./shared/audio/engine.js');
              const ctx=new OfflineAudioContext(2,48000*24,48000);
              // Swap only the audio destination clock; use the production engine's graph.
              window.AudioContext=function(){return ctx};
              const resume=ctx.resume.bind(ctx);ctx.resume=async()=>{};
              const sound=new ExpeditionAudio();await sound.start();
              if(!(sound.slots[0].src instanceof AudioWorkletNode))throw Error('Worklet unavailable');
              const timeline=[[2,'drill'],[3,'sonar'],[4.2,'echo'],[8,'rock'],[9,'drill'],[14,'drip'],[17,'sample'],[21,'drill']];
              let timelineDone=Promise.all(timeline.map(([t,id])=>ctx.suspend(t).then(()=>{
                sound.play(id,[id==='drip'?-1.8:.25,-.55,-1.4],id==='rock'?.32:.1);return resume();
              })));
              const buf=await ctx.startRendering();await timelineDone;
              const l=buf.getChannelData(0),r=buf.getChannelData(1),pcm=new Float32Array(l.length*2);
              for(let i=0;i<l.length;i++){pcm[i*2]=l[i];pcm[i*2+1]=r[i]}
              let text='';const bytes=new Uint8Array(pcm.buffer);
              for(let i=0;i<bytes.length;i+=16384)text+=String.fromCharCode(...bytes.subarray(i,i+16384));
              return btoa(text);
            }""")
            browser.close()
    finally:
        server.shutdown();server.server_close()
    x=np.frombuffer(base64.b64decode(encoded),'<f4').reshape(-1,2)
    row=render.analyze(x,'browser-mix','mix','ブラウザのしゅつりょく',True)
    if row['clipped'] or not row['finite'] or row['peakDb']>=0:raise ValueError(row)
    path=render.AUDIT/'audit.json';doc=json.loads(path.read_text())
    doc['clips']=[c for c in doc['clips'] if c['id']!='browser-mix']+[row]
    doc['browserNote']='ChromiumのOfflineAudioContextで製品版と同じ音源、HRTF、畳み込み、最終段を通した24秒の浅層シーン。実機での聞こえ方は未確認。'
    path.write_text(json.dumps(doc,ensure_ascii=False,indent=2))
    print(row)
if __name__=='__main__':measure()
