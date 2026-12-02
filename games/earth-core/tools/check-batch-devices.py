"""Compare frozen site builds without drawing device performance conclusions from a software GPU."""
import argparse
import base64
import functools
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread

from PIL import Image
from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('build', type=Path, help='Built static site directory')
parser.add_argument('output', type=Path, help='Output directory for one revision')
parser.add_argument('--only', choices=['pc', 'tablet', 'xr', 'textures'], help='Rerun a single group')
args = parser.parse_args()
build = args.build.resolve()
out = args.output.resolve()
out.mkdir(parents=True, exist_ok=True)
os.environ.setdefault('EGL_PLATFORM', 'surfaceless')
os.environ.setdefault('LIBGL_ALWAYS_SOFTWARE', '1')

class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

class Site(ThreadingHTTPServer):
    daemon_threads = True

def audit_image_files():
    dimensions = {}
    for folder in ['geology','xr']:
        for path in sorted((build/'assets'/folder).glob('*.webp')):
            with Image.open(path) as image:
                dimensions[str(path.relative_to(build))] = list(image.size)
    assert dimensions and any(key.startswith('assets/xr/') for key in dimensions)
    assert all(max(size) <= 2048 for size in dimensions.values()), dimensions
    (out/'texture-files.json').write_text(json.dumps(dimensions, indent=2)+'\n')

if args.only in (None, 'textures'):
    audit_image_files()
if args.only == 'textures':
    sys.exit(0)

server = Site(('127.0.0.1', 0), functools.partial(Quiet, directory=build))
Thread(target=server.serve_forever,daemon=True).start()
origin = 'http://127.0.0.1:' + str(server.server_port)

def stop_loop(page):
    page.wait_for_function('window.earthReady && window.earthView && window.renderReview')
    page.evaluate('earthView.renderer.setAnimationLoop(null)')

def capture(page, filename):
    image = page.context.new_cdp_session(page)
    try:
        result = image.send('Page.captureScreenshot', {'format':'jpeg','quality':85,'fromSurface':True})
        (out/filename).write_bytes(base64.b64decode(result['data']))
    finally:
        image.detach()

def sample(page, w, h, zone, shot):
    page.set_viewport_size({'width':w,'height':h})
    stats=page.evaluate('''([w,h,z,shot])=>{
      const view=earthView, renderer=view.renderer;
      view.resize(w,h,1);
      const gl=renderer.getContext(), ext=gl.getExtension('WEBGL_debug_renderer_info');
      function frame(t) {
        const r=renderReview(z,shot,t);gl.finish();
        return {draws:r.calls,triangles:r.triangles,points:r.points,
                textures:renderer.info.memory.textures,geometries:renderer.info.memory.geometries};
      }
      frame(11.5);
      return {viewport:[innerWidth,innerHeight],buffer:[gl.drawingBufferWidth,gl.drawingBufferHeight],
              viewportFits:document.documentElement.scrollWidth<=innerWidth,
              driver:gl.getParameter(ext?ext.UNMASKED_RENDERER_WEBGL:gl.RENDERER),
              refresh:frame(12),static:frame(12)};
    }''',[w,h,zone,shot])
    assert stats['buffer']==[w,h] and stats['viewportFits'],stats
    for frame in [stats['refresh'],stats['static']]:
        assert 0<frame['draws']<=300 and 0<frame['triangles']<=2000000 and frame['points']<=5000,stats
    return stats

def tab_checks(browser, errors):
    ctx=browser.new_context(viewport={'width':1024,'height':768},device_scale_factor=1,has_touch=True,is_mobile=True)
    page=ctx.new_page()
    page.set_default_timeout(180000)
    page.on('pageerror',lambda e:errors.append(str(e)))
    route=origin+'/experiments/03-tablet/'
    page.goto(route+'?review=1&zone=1&shot=wide');stop_loop(page)
    shots={}
    for name,w,h in [('landscape',1024,768),('portrait',768,1024)]:
        stats=sample(page,w,h,1,'wide')
        targets=page.locator('.controls button,.topnav button').evaluate_all("""list=>list.filter(b=>!b.hidden).map(b=>{
          const r=b.getBoundingClientRect();return {id:b.id,width:r.width,height:r.height,inside:r.left>=0&&r.top>=0&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1};
        })""")
        assert all(b['width']>=44 and b['height']>=44 and b['inside'] for b in targets),targets
        shots[name]={'zone':1,'shot':'wide',**stats,'targets':targets}
        capture(page,'tablet-'+name+'.jpg')
    # Normal page, touch events, no injected save or diagnostic setter.
    page.goto(route)
    page.wait_for_function('window.earthReady')
    def tap(selector):
        print('Touch', selector, flush=True)
        page.locator(selector).first.tap()
    tap('#start');tap('.choice');tap('#cruise')
    page.wait_for_function("Number(document.querySelector('#depth').textContent)>0")
    tap('#cruise');assert page.locator('#cruise').get_attribute('aria-pressed')=='false'
    tap('#scan');page.wait_for_selector('#specimen',state='visible');tap('#collect')
    if page.locator('.choice').count(): tap('.choice[data-index="0"]')
    tap('#dismiss');tap('#photo');tap('#snap');tap('#dismiss')
    page.set_viewport_size({'width':1024,'height':768})
    tap('#book');images=page.locator('#sheet img[src^="data:image/jpeg"]').count()
    assert images>=2,images
    tap('#dismiss');tap('#menu');tap('#dismiss')
    page.reload();page.wait_for_function('window.earthReady')
    tap('#title-book')
    images_saved=page.locator('#sheet img[src^="data:image/jpeg"]').count()
    assert images_saved>=2,images_saved
    ctx.close()
    return {'frames':shots,'touchActions':['start','prediction','cruise','brake','scan','collect','photo','rotate','book','menu','reload','title-book'],
            'bookPhotosBeforeReload':images,'bookPhotosAfterReload':images_saved}

def run():
    if not (build/'vendor/three.module.js').is_file():
        raise ValueError('Expected built site with vendor/three.module.js')
    if args.only!='xr':
        with sync_playwright() as p:
            flags=['--no-sandbox','--use-gl=angle','--use-angle=gl-egl','--ignore-gpu-blocklist','--disable-dev-shm-usage']
            browser=p.chromium.launch(executable_path='/usr/bin/chromium',args=flags)
            for group in ['pc','tablet']:
                if args.only and args.only!=group:continue
                errors=[]
                report={'group':group,'browser':browser.version,'sourceSHA256':hashlib.sha256((build/'shared/play.js').read_bytes()).hexdigest()}
                if group=='pc':
                    page=browser.new_page(viewport={'width':640,'height':360},device_scale_factor=1)
                    page.set_default_timeout(180000)
                    page.on('pageerror',lambda e:errors.append(str(e)))
                    page.goto(origin+'/experiments/01-pc/?review=1&zone=1&shot=wide');stop_loop(page)
                    shots={}
                    for zone,shot in [(1,'wide'),(1,'mid'),(5,'wide')]:
                        label=f'z{zone}-{shot}'
                        shots[label]=sample(page,3840,2160,zone,shot)
                        capture(page,'pc-'+label+'.jpg')
                        print('PC 4K',label,shots[label]['refresh'],flush=True)
                    report['frames']=shots
                    page.close()
                else:
                    report.update(tab_checks(browser,errors))
                report['runtimeErrors']=errors
                (out/(group+'.json')).write_text(json.dumps(report,indent=2)+'\n')
                assert not errors, errors
            browser.close()
    if args.only in (None,'xr'):
        subprocess.run([sys.executable,str(Path(__file__).with_name('verify-xr.py')),origin,str(out)],check=True)
try:
    run()
finally:
    server.shutdown()
    server.server_close()
