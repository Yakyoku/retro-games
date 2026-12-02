"""Exercise the XR session loop using synthetic head and controller poses.
Start a local build server. Pass its origin. No physical-device timings are produced."""
from pathlib import Path
import sys,json,os
from playwright.sync_api import sync_playwright
folder=Path(sys.argv[2]) if len(sys.argv)>2 else Path(__file__).resolve().parents[1]/'docs/shots/quest'
folder.mkdir(parents=True,exist_ok=True)
origin=sys.argv[1].rstrip('/')
fixture="""<!doctype html><meta name="generator" content="OpenAI Codex"><style>*{margin:0}button{position:fixed}</style><script type="importmap">{"imports":{"three":"/vendor/three.module.js","three/addons/":"/vendor/addons/"}}</script><button hidden>VR</button><canvas></canvas>
<script type="module">
import * as T from 'three';
import {createState,scan,collect,tick} from '/shared/game-core.js';
import {createView} from '/shared/render-kit/view.js';
import {installXR} from '/shared/xr.js';
const W=640,H=320;
window.XRWebGLBinding=undefined;
WebGL2RenderingContext.prototype.makeXRCompatible=async()=>{};
window.XRWebGLLayer=class {constructor(){this.framebufferWidth=W;this.framebufferHeight=H;this.framebuffer=null;}
getViewport(v){return{x:v.eye==='left'?0:W/2,y:0,width:W/2,height:H};}};
const cam=new T.PerspectiveCamera(75,(W/2)/H,.04,80);
const views=[-.032,.032].map((x,i)=>({eye:i?'right':'left',projectionMatrix:cam.projectionMatrix.elements,transform:{matrix:new T.Matrix4().makeTranslation(x,0,0).elements}}));
const pose={views, transform:{position:{x:0,y:0,z:0},orientation:{x:0,y:0,z:0,w:1}}};
const frame={getViewerPose:()=>pose};
const events={sessionType:'',hzRequested:0,maxDrive:0,sonar:0,collected:0,photoBytes:0,hapticRequests:0};
const left={axes:[0,0,0,0],buttons:Array.from({length:6},()=>({pressed:false}))};
const pad={hapticActuators:[{pulse:async()=>{events.hapticRequests++;}}],buttons:Array.from({length:6},()=>({pressed:false})),axes:[0,0,0,0]};
const session=new EventTarget();Object.assign(session,{supportedFrameRates:[90],inputSources:[{handedness:'left',gamepad:left},{handedness:'right',gamepad:pad}],renderState:{},frameRate:90,updateTargetFrameRate:async hz=>{events.hzRequested=hz;},requestReferenceSpace:async()=>({}),updateRenderState:()=>{},requestAnimationFrame:f=>requestAnimationFrame(t=>f(t,frame)),cancelAnimationFrame:i=>cancelAnimationFrame(i),end:async()=>session.dispatchEvent(new Event('end'))});
Object.defineProperty(navigator,'xr',{value:{isSessionSupported:async()=>true,requestSession:async type=>{events.sessionType=type;return session;}}});
const canvas=document.querySelector('canvas'),button=document.querySelector('button'),state=createState();
const view=createView(canvas,{quest:true});view.resize(W,H,1);
const gl=view.renderer.getContext(),ext=gl.getExtension('WEBGL_debug_renderer_info');
window.graphicsDriver=gl.getParameter(ext?ext.UNMASKED_RENDERER_WEBGL:gl.RENDERER);
let testingControls=false;
const input={drive:0,fast:false};
const actions={start(){},close(){},drive(v){input.drive=v;events.maxDrive=Math.max(events.maxDrive,v);},getPanel(){return '';},
 sonar(){scan(state);events.sonar++;},collect(photo){if(collect(state)){events.collected++;events.photoBytes=atob(photo.split(',')[1]).length;}}};
window.thrust=v=>{testingControls=true;left.axes[3]=-v;};
window.events=events;window.state=state;
const xr=installXR({view,state,actions,button});
let count=0;view.renderer.setAnimationLoop((t,fr)=>{if(fr){if(testingControls)tick(state,input);view.renderer.info.reset();xr.frame(t,1/90,fr);window.count=++count;window.stats={calls:view.renderer.info.render.calls,triangles:view.renderer.info.render.triangles,points:view.renderer.info.render.points};}});
window.cmd=(button,axis)=>{for(let i=0;i<6;i++)pad.buttons[i].pressed=i===button;pad.axes[3]=axis;};
window.layer=(i)=>{state.zone=i;state.depth=[1,23,250,1800,3900,6000][i];};
</script>"""
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle='+os.getenv('ANGLE_BACKEND','gl-egl'),'--ignore-gpu-blocklist','--enable-unsafe-swiftshader'])
    page=browser.new_page(viewport={'width':640,'height':320})
    errors=[];page.on('pageerror',lambda e: (errors.append(str(e)),print('page error',str(e),flush=True)));page.on('console',lambda m: print(m.text) if m.type=='error' else None)
    page.route('**/xr-session-test',lambda r:r.fulfill(content_type='text/html',body=fixture))
    page.goto(origin+'/xr-session-test')
    page.locator('button').click(timeout=90000)
    def advance(n=1):
        current=page.evaluate('window.count||0')
        page.wait_for_function('window.count>'+str(current+n),timeout=90000)
    advance()
    page.locator('button').evaluate('(e)=>e.style.display="none"');page.screenshot(path=folder/'diorama-stereo.png')
    audit={'render':'Chromium / '+page.evaluate('graphicsDriver')+' / synthetic stereo views 2 × 320 × 320','diorama':page.evaluate('stats'),'cockpit':[]}
    # Press B, move down one menu item, trigger to switch to cockpit.
    for button,axis in [(5,0),(-1,0),(-1,1),(-1,0),(0,0),(-1,0)]:
        page.evaluate('([b,a])=>cmd(b,a)',[button,axis]);advance()
    for i in range(6):
        page.evaluate('i=>layer(i)',i);advance()
        audit['cockpit'].append(page.evaluate('stats'))
        print(i,audit['cockpit'][-1],flush=True)
        if i==0:page.screenshot(path=folder/'cockpit-stereo.png')
    # Inject movement and trigger transitions only after all geometry measurements.
    page.evaluate('layer(0);thrust(1)');advance(4)
    page.evaluate('cmd(0,0)');advance();page.evaluate('cmd(-1,0)')
    page.wait_for_function('window.state.echo===1',timeout=150000)
    page.evaluate('cmd(0,0)');advance();page.evaluate('cmd(-1,0);thrust(0)');advance()
    audit['controlEvents']=page.evaluate('({...events,depthAfter:state.depth,samples:state.samples})')
    e=audit['controlEvents']
    assert e['sessionType']=='immersive-vr' and e['hzRequested']==90 and e['maxDrive']==1,e
    assert e['depthAfter']>1 and e['sonar']==e['collected']==1 and e['samples']==1,e
    assert e['photoBytes']>100 and e['hapticRequests']>0,e
    audit['errors']=errors
    print(json.dumps(audit));(folder/'stereo-budget.json').write_text(json.dumps(audit,indent=2))
    browser.close()
    if errors:raise RuntimeError(errors)
    for count in [audit['diorama'],*audit['cockpit']]:
        assert count['calls']<=100 and count['triangles']<=300000 and count['points']<=800, count
