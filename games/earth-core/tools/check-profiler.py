"""Check the debug recorder through the game's normal entry points.
Uses Chromium's software renderer and a synthetic XRSession; no headset/GPU benchmark.
Usage: python tools/check-profiler.py [origin] (otherwise starts a loopback server).
"""
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
import json, os, sys
from playwright.sync_api import sync_playwright

root=Path(__file__).resolve().parents[1]
out=root/'docs/batch1/profiler'
os.chdir(root)
class Quiet(SimpleHTTPRequestHandler):
    def log_message(self,*args): pass

XR_FIXTURE = """
WebGL2RenderingContext.prototype.makeXRCompatible=async()=>{};
window.XRWebGLBinding=undefined;
window.XRWebGLLayer=class {
  constructor(){this.framebuffer=null;this.framebufferWidth=480;this.framebufferHeight=240;}
  getViewport(view){return{x:view.eye==='left'?0:240,y:0,width:240,height:240};}
};
const views=['left','right'].map((eye,i)=>({eye,
  projectionMatrix:[1,0,0,0,0,1,0,0,0,0,-1.001,-1,0,0,-.08,0],
  transform:{matrix:[1,0,0,0,0,1,0,0,0,0,1,0,i?.032:-.032,0,0,1]}}));
const pose={views,transform:{position:{x:0,y:0,z:0},orientation:{x:0,y:0,z:0,w:1}}};
const session=new EventTarget(),frame={session,getViewerPose:()=>pose};window.fixtureCount=0;
Object.assign(session,{supportedFrameRates:[72,90],frameRate:72,inputSources:[],renderState:{},
  updateTargetFrameRate:async hz=>{window.fixtureRequestedHz=hz;},
  requestReferenceSpace:async()=>({}),updateRenderState:()=>{},
  requestAnimationFrame:cb=>requestAnimationFrame(t=>{window.fixtureCount++;cb(t,frame);}),
  cancelAnimationFrame:i=>cancelAnimationFrame(i),end:async()=>session.dispatchEvent(new Event('end'))});
window.fixtureEnd=()=>session.end();
Object.defineProperty(navigator,'xr',{value:{isSessionSupported:async()=>true,requestSession:async()=>session}});
"""
def main(origin):
    os.environ.setdefault('EGL_PLATFORM','surfaceless')
    os.environ.setdefault('LIBGL_ALWAYS_SOFTWARE','1')
    with sync_playwright() as p:
        b=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox','--use-gl=angle','--use-angle=gl-egl','--ignore-gpu-blocklist','--disable-dev-shm-usage'])
        page=b.new_page(viewport={'width':800,'height':560},device_scale_factor=.6)
        page.set_default_timeout(150000)
        errors=[]
        page.on('pageerror',lambda err:errors.append(str(err)))
        page.add_init_script(XR_FIXTURE)
        page.goto(origin+'/experiments/02-quest3/?debug=1')
        page.wait_for_function('window.earthReady === true')
        def click(selector): page.locator(selector).click()
        def export(kind):
            with page.expect_download() as pending: click(f'[data-file="{kind}"]')
            result=json.loads(Path(pending.value.path()).read_text())
            key='hidden-world:earth-core:frame-profile:'+kind
            stored=page.evaluate('(key)=>JSON.parse(localStorage.getItem(key))',key)
            assert result==stored and result['sampleCount']>=2
            assert result['p95Ms']>=result['p50Ms']>0
            assert result['peakTriangles']>0 and result['peakCalls']>0
            assert result['device']['operatorLabel']=='VM software fixture'
            return result
        click('#frame-profiler summary')
        page.locator('#frame-profiler input').fill('VM software fixture')
        click('[data-action="screen"]')
        page.wait_for_function("document.querySelector('[data-status]').textContent.match(/ [1-9][0-9]* \\/ 30 s/)")
        click('[data-action="stop"]')
        flat=export('screen')
        assert flat['observedModes']==['screen'] and flat['reportedXRRates']==[]
        click('[data-action="xr"]')
        click('#vr')
        page.wait_for_function('window.fixtureCount >= 9')
        page.evaluate('fixtureEnd()')
        page.locator('[data-file="xr"]:enabled').wait_for()
        xr=export('xr')
        assert xr['xrRequest']=={'requestedHz':90,'status':'accepted'}
        assert xr['reportedXRRates']==[72] and xr['observedModes']==['diorama']
        assert xr['renderDimensions']==[{'buffer':[480,240],'views':[[240,240],[240,240]]}]
        assert xr['stopReason']=='xr-session-ended'
        page.reload()
        page.wait_for_function('window.earthReady')
        click('#frame-profiler summary')
        assert export('screen')==flat and export('xr')==xr
        page.screenshot(path=str(out/'screen-panel.jpg'),type='jpeg',quality=84)
        page.goto(origin+'/experiments/01-pc/')
        page.wait_for_function('window.earthReady')
        assert page.locator('#frame-profiler').count()==0
        assert not errors,errors
        printed=['sampleCount','stopReason','renderDimensions','peakCalls','peakTriangles','xrRequest','reportedXRRates','timeSource']
        evidence={'environment':'Chromium / Mesa llvmpipe; XRSession and headset views simulated; fixture asserts the recording path only.',
                  'screen':{k:flat[k] for k in printed},'syntheticXR':{k:xr[k] for k in printed},'reloadAndDownloadMatched':True,'normalPageProfilerAbsent':True,'errors':errors}
        (out/'browser-check.json').write_text(json.dumps(evidence,indent=2)+'\n')
        print(json.dumps(evidence,indent=2));b.close()

if __name__=='__main__':
    if len(sys.argv)>1: main(sys.argv[1].rstrip('/'))
    else:
        server=ThreadingHTTPServer(('127.0.0.1',0),Quiet)
        Thread(target=server.serve_forever,daemon=True).start()
        try: main('http://127.0.0.1:'+str(server.server_port))
        finally:server.shutdown();server.server_close()
