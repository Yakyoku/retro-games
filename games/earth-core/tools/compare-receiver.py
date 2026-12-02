"""Replay the same receiver buttons through the old and new Web Audio graphs.

Run from the game folder:
python tools/compare-receiver.py --before /path/to/old/dist --after .
Both paths may be built sites or source trees containing shared/ and assets/.
The HTTP servers only listen on loopback. No external requests are needed.
"""
import argparse
import base64
import hashlib
import json
import os
import re
import subprocess
import threading
from functools import partial
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw
from scipy.signal import spectrogram
from playwright.sync_api import sync_playwright

ROOT=Path(__file__).resolve().parents[1]
SR=48000
CASES=[('solid','both',False),('liquid','both',False),('liquid','sOnly',False),('solid','both',True)]

class Quiet(SimpleHTTPRequestHandler):
    def log_message(self,*args): pass

# Drive the production click handlers; preserve load/decoding, levels, effect
# bus, limiter and output trim. OfflineAudioContext advances on sample time.
CAPTURE="""async ({material,mode,background})=>{
  const {createAudio}=await import('/shared/audio/audio.js');
  const {installObservations}=await import('/shared/observations.js');
  const ctx=new OfflineAudioContext(2,48000*3,48000);
  window.AudioContext=function(){return ctx};
  ctx.resume=async()=>{};
  const audio=createAudio(); await audio.start();
  audio.update({zone:0,depth:0,speed:0,panel:true});
  if(!background){audio.airBus.disconnect();audio.musicBus.disconnect()}
  const strings=await fetch('/shared/text/observations.json').then(r=>r.json());
  const sheet=(panel,title,html)=>{document.getElementById('sheet').innerHTML=html};
  const obs=installObservations({strings,ruby:x=>x,sheet,state:{zone:0},
    audio,volume:()=>1,photos:{},zoneNames:[],availableAtlas:()=>false,
    notebook:{attach:element=>element.appendChild(document.createElement('button'))}});
  obs.receiver(()=>{});
  document.querySelector('#obs-'+material).click();
  document.querySelector('#obs-'+mode).click();
  await new Promise(resolve=>setTimeout(resolve,30));
  const buffer=await ctx.startRendering();
  obs.stop();
  const pcm=new Float32Array(2*buffer.length);
  const l=buffer.getChannelData(0),r=buffer.getChannelData(1);
  for(let i=0;i<l.length;i++){pcm[2*i]=l[i];pcm[2*i+1]=r[i]}
  const bytes=new Uint8Array(pcm.buffer);let encoded='';
  for(let i=0;i<bytes.length;i+=16384)encoded+=String.fromCharCode(...bytes.subarray(i,i+16384));
  return btoa(encoded);
}"""

def capture(browser,site):
    server=ThreadingHTTPServer(('127.0.0.1',0),partial(Quiet,directory=site))
    threading.Thread(target=server.serve_forever,daemon=True).start()
    out={}
    try:
        for material,mode,background in CASES:
            page=browser.new_page()
            page.route('**/__receiver_audit__',lambda route:route.fulfill(content_type='text/html',body='<div id="sheet"></div>'))
            page.goto(f'http://127.0.0.1:{server.server_port}/__receiver_audit__')
            errors=[]
            page.on('pageerror',lambda error:errors.append(str(error)))
            encoded=page.evaluate(CAPTURE,dict(material=material,mode=mode,background=background))
            x=np.frombuffer(base64.b64decode(encoded),'<f4').reshape(-1,2)
            assert not errors,errors
            assert np.isfinite(x).all()
            name='mix' if background else material if mode=='both' else 'liquid-s'
            out[name]=x
            page.close()
    finally:
        server.shutdown();server.server_close()
    return out

def ffmpeg(x,args):
    return subprocess.run(['ffmpeg','-hide_banner','-nostats','-y','-f','f32le','-ac','2','-ar',str(SR),'-i','-',*args],input=x.astype('<f4').tobytes(),capture_output=True,check=True)

def stats(x):
    peak=float(np.max(abs(x)))
    measured=ffmpeg(x,['-af','ebur128','-f','null','-']).stderr.decode()
    return dict(peakDbFS=round(20*np.log10(peak),2) if peak else None,
                lufs=float(re.findall(r'I:\s+([-\d.]+) LUFS',measured)[-1]) if peak else None,
                dc=round(float(np.mean(x,dtype='float64')),8),nonFinite=int((~np.isfinite(x)).sum()),
                peak=round(peak,7),clipSamples=int((abs(x)>=1).sum()))

def event(x,a,b):
    y=x[int(SR*a):int(SR*b)].mean(axis=1).astype(float)
    # Integrate event energy in its own arrival window; bandwidth as power median.
    cum=np.cumsum(y*y)
    lo,hi=np.searchsorted(cum,cum[-1]*np.array([.05,.95]))
    pow=np.abs(np.fft.rfft(y*np.hanning(len(y))))**2
    hz=np.fft.rfftfreq(len(y),1/SR)
    median=hz[np.searchsorted(np.cumsum(pow),pow.sum()/2)]
    onset=np.flatnonzero(abs(y)>=.001)[0]
    return dict(firstAboveMinus60dBFS=round(a+onset/SR,5),
                energy90ms=round(1000*(hi-lo)/SR,1),medianHz=round(median,1),
                energyStart5s=round(a+lo/SR,4),energyEnd95s=round(a+hi/SR,4))

def plate(out,version,x):
    y=x.mean(axis=1)
    width=800;h=240;offset=44;span=width-offset-8
    canvas=Image.new('RGB',(width,h),'#102124');draw=ImageDraw.Draw(canvas)
    draw.text((8,3),version+'   |   solid   P + S   |   48 kHz',fill='#fff4dc')
    mid=69;draw.line((offset,mid,width-8,mid),fill='#44595a')
    for i,col in enumerate(np.array_split(y[:int(SR*2.2)],span)):
        draw.line((offset+i,mid-160*max(col),offset+i,mid-160*min(col)),fill='#edbe7e')
    freq,ts,sp=spectrogram(y[:int(SR*2.2)],SR,nperseg=768,noverlap=640,mode='magnitude')
    bands=np.argmin(abs(freq[:,None]-np.geomspace(2400,60,91)[None,:]),axis=0)
    db=np.clip((20*np.log10(sp[bands]+1e-12)+97)/65,0,1)
    rgb=np.stack([16+226*db,35+165*db**1.4,37+86*db],axis=-1).astype('uint8')
    canvas.paste(Image.fromarray(rgb).resize((span,91)),(offset,122))
    for sec,label in [(.62,'P'),(1.18,'S')]:
        xx=offset+sec/2.2*span;draw.line((xx,22,xx,114),fill='#627a78');draw.text((xx+4,21),label,fill='#d7f8df')
    draw.text((4,123),'2.4k',fill='white');draw.text((8,199),'60Hz',fill='white')
    for sec in [0,.5,1,1.5,2]:
        xx=offset+sec/2.2*span;draw.text((xx-3,218),f'{sec:g}s',fill='#dfe6df')
    canvas.save(out/(version+'.webp'),quality=88)

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--before',type=Path,required=True)
    parser.add_argument('--after',type=Path,default=ROOT)
    parser.add_argument('--out',type=Path,default=ROOT/'docs/batch1/audio')
    args=parser.parse_args();args.out.mkdir(parents=True,exist_ok=True)
    report={'rate':SR,'channels':2,'seconds':3,'initialDepthKm':0,'volume':1,
            'audioStartLeadMs':60,'predictionArrivalsSeconds':[.56,1.12],
            'condition':'same receiver buttons, panel open, engine output, music/air disconnected except mix',
            'threshold':'90% energy interval = 5th..95th percentile of squared voltage per arrival'}
    with sync_playwright() as p:
        browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox'])
        report['browser']=browser.version
        for version,site in [('before',args.before),('after',args.after)]:
            corpus=capture(browser,site)
            result={}
            for name,x in corpus.items():
                result[name]=stats(x)
                assert result[name]['clipSamples']==0
                ffmpeg(x,['-c:a','flac','-sample_fmt','s32',str(args.out/(version+'-'+name+'.flac'))])
            assert corpus['solid'].any() and corpus['liquid'].any() and not corpus['liquid-s'].any()
            # Direct S must vanish exactly; P in liquid is the same modelled arrival.
            assert np.array_equal(corpus['solid'][:SR],corpus['liquid'][:SR])
            assert np.max(abs(corpus['liquid'][int(SR*1.16):]))<.00001
            result['events']={'P':event(corpus['solid'],.61,1.13),'S':event(corpus['solid'],1.16,2.09)}
            result['inputHashes']={}
            for name in ['shared/observations.js','shared/audio/receiver.js','shared/audio/engine.js']:
                path=site/name
                if path.exists():result['inputHashes'][name]=hashlib.sha256(path.read_bytes()).hexdigest()
            report[version]=result
            plate(args.out,version,corpus['solid'])
        browser.close()
    (args.out/'comparison.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
    print(json.dumps({v:report[v]['events'] for v in ['before','after']}))
if __name__=='__main__':main()
