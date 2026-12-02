"""Exercise wave arrivals, the magnetic field observation, and the saved atlas."""
import argparse
import json
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

cli=argparse.ArgumentParser()
cli.add_argument('origin',nargs='?',default='http://localhost:3000')
cli.add_argument('--output',type=Path,required=True)
args=cli.parse_args()
args.output.mkdir(exist_ok=True,parents=True)
os.environ.setdefault('EGL_PLATFORM','surfaceless')
os.environ.setdefault('LIBGL_ALWAYS_SOFTWARE','1')
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--use-gl=angle','--use-angle=gl-egl','--ignore-gpu-blocklist','--no-sandbox','--disable-dev-shm-usage'])
    page=b.new_page(viewport={'width':900,'height':760},has_touch=True,is_mobile=True,device_scale_factor=.85)
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.set_default_timeout(100000)
    # Observe production receiver packets and their scheduled audio time.
    page.add_init_script("""window.tones=[];const start=AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start=function(when){if(this.receiverPhase)window.tones.push([this.receiverPhase,when]);return start.apply(this,arguments)};""")
    page.goto(args.origin+'/experiments/03-tablet/?review=1')
    page.wait_for_function('window.earthReady')
    page.evaluate('renderReview(1,"wide",12)')
    page.tap('#book');page.tap('#open-receiver')
    for solid,mode,expected in [(True,'both',2),(False,'both',1),(False,'sOnly',0),(True,'sOnly',1)]:
        page.tap('#obs-'+('solid' if solid else 'liquid'))
        page.evaluate('tones.length=0')
        page.tap('#obs-'+mode)
        page.wait_for_function("document.querySelector('#obs-message').textContent && !document.querySelector('#obs-message').textContent.includes('…')")
        tones=page.evaluate('tones')
        assert len(tones)==expected,(mode,tones)
        if solid and mode=='both':
            assert abs(tones[1][1]-tones[0][1]-.56)<.01
            page.screenshot(path=args.output/'receiver.jpg',quality=91)
    page.tap('#obs-back');page.tap('#open-compass')
    before=page.locator('#obs-needle').get_attribute('style')
    page.locator('#obs-age').fill('95');page.locator('#obs-lon').fill('98')
    assert page.locator('#obs-needle').get_attribute('style')!=before
    page.screenshot(path=args.output/'compass.jpg',quality=91)
    page.tap('#obs-back');page.tap('#dismiss')
    # Each layer's actual game frame is captured through the photo controls.
    for zone in range(1,7):
        page.evaluate('z=>renderReview(z,"mid",12)',zone)
        page.tap('#photo');page.tap('#snap');page.tap('#dismiss')
    photoKeys=page.evaluate("Object.keys(JSON.parse(localStorage.getItem('hidden-world:earth-core:photos')))")
    assert len(set(photoKeys))==6
    # Only arrival state is seeded for this narrow UI test. Full journey is
    # independently exercised by check-tablet.py from genuine touch input.
    page.evaluate("""localStorage.setItem('hidden-world:earth-core:voyage',JSON.stringify({version:1,depth:0,finished:true,samples:63,notes:63}))""")
    page.goto(args.origin+'/experiments/03-tablet/')
    page.wait_for_function('window.earthReady');page.tap('#title-book');page.tap('#open-atlas')
    assert page.locator('#obs-section image').count()==6
    for z in range(6):
        page.tap('[data-obs-layer="'+str(z)+'"]')
        assert page.evaluate("z=>document.querySelector('#obs-image img').src===JSON.parse(localStorage.getItem('hidden-world:earth-core:photos'))['p'+z]",z)
    page.tap('[data-obs-layer="1"]')
    page.screenshot(path=args.output/'atlas.jpg',quality=91)
    audit={'method':'Chromium touch emulation, real Web Audio nodes, review cameras used for six photographs, finished state supplied for atlas isolation','solidBoth':['P','S'],'pToSSeconds':.56,'liquidBoth':['P'],'liquidSOnly':[],'solidSOnly':['S'],'compassChanged':True,'savedPlayerPhotosMatched':6,'errors':errors}
    (args.output/'audit.json').write_text(json.dumps(audit,indent=2)+'\n')
    assert not errors,errors
    b.close()
