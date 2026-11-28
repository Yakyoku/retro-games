"""Play the shipped touch controls through a full voyage using Chromium touch input."""
import argparse
import json
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser()
parser.add_argument('origin', nargs='?', default='http://localhost:3000')
parser.add_argument('--scale', type=float, default=1, help='device pixel ratio; reduce for CPU-only runs')
parser.add_argument('--output', type=Path)
args = parser.parse_args()
os.environ.setdefault('EGL_PLATFORM', 'surfaceless')
os.environ.setdefault('LIBGL_ALWAYS_SOFTWARE', '1')
if args.output:
    args.output.mkdir(parents=True, exist_ok=True)
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path='/usr/bin/chromium', args=[
        '--use-gl=angle','--use-angle=gl-egl','--ignore-gpu-blocklist','--disable-dev-shm-usage',
    ])
    page = browser.new_page(viewport={'width':1024,'height':768}, is_mobile=True,
                            has_touch=True, device_scale_factor=args.scale)
    page.set_default_timeout(120000)
    errors=[]
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.goto(args.origin)
    def tap(selector):
        page.locator(selector).first.tap()
    def shot(name):
        if args.output:
            page.screenshot(path=args.output/(name+'.jpg'),quality=83)
    def read(key):
        return page.evaluate("(key)=>JSON.parse(localStorage.getItem('hidden-world:earth-core:'+key))",key)
    tap('.tablet-entry')
    page.wait_for_function('window.earthReady')
    tap('#start')
    tap('.choice')
    tap('#photo');tap('#snap');tap('#dismiss')
    tap('#menu');tap('#open-receiver');tap('#obs-liquid');tap('#obs-sOnly')
    page.wait_for_function("document.querySelector('#obs-message').textContent.includes('とどかない')")
    tap('#obs-back');tap('#dismiss')
    tap('#fast')
    device=page.context.new_cdp_session(page)
    def drag():
        for event,x,y in [('touchStart',513,319),('touchMove',575,338),('touchEnd',575,338)]:
            device.send('Input.dispatchTouchEvent',{'type':event,'touchPoints':[] if event=='touchEnd' else [{'x':x,'y':y}]})
    drag()
    tap('#cruise');tap('#cruise')
    assert page.locator('#cruise').get_attribute('aria-pressed')=='false'
    for z,answer in enumerate([0,1,2,0,1,2]):
        if z:
            tap('.choice')
        if z==1:
            page.set_viewport_size({'width':768,'height':1024})
            shot('portrait')
        if z==2:
            page.set_viewport_size({'width':1024,'height':768})
        if z:
            tap('#photo');tap('#snap');tap('#dismiss')
        if z==4:
            tap('#core-observe');tap('#obs-lon');tap('#obs-age');tap('#obs-back')
        tap('#scan')
        page.wait_for_selector('#specimen',state='visible')
        tap('#collect')
        if page.locator('.choice').count():
            tap(f'.choice[data-index="{answer}"]')
        tap('#dismiss')
        tap('#book')
        if z==0:
            tap('#book-lamp');tap('#lamp-bearing');tap('#lamp-book')
        if z==1:
            tap('[data-slide="1"]');tap('#slide-angle');tap('#analyzer');tap('#loupe-book')
        assert page.locator('#sheet img').count()>=z+1
        tap('#dismiss')
        if z==0:
            shot('landscape')
        tap('#cruise')
        page.wait_for_function("!document.querySelector('#overlay').hidden", timeout=600000)
        assert page.locator('#cruise').get_attribute('aria-pressed')=='false'
        print('touch layer',z+1,'samples',read('voyage')['samples'],flush=True)
    state=read('voyage')
    assert state['finished'] and state['notes']==state['samples']==63 and state['depth']==0
    assert 'p0' in read('photos')
    shot('return')
    tap('#open-atlas')
    for z in range(6):
        tap(f'[data-obs-layer="{z}"]')
        assert page.locator('#obs-image img').get_attribute('src')==read('photos')['p'+str(z)]
    assert page.locator('#obs-section pattern').count()==6
    if args.output:
        device.send('Emulation.setDeviceMetricsOverride',{'width':1024,'height':768,'deviceScaleFactor':1,'mobile':True})
        shot('atlas')

    page.reload();page.wait_for_function('window.earthReady')
    assert read('voyage')==state
    assert not errors,errors
    if args.output:
        (args.output/'audit.json').write_text(json.dumps({'touchEmulation':True,'hardwareVerified':False,
           'deviceScaleFactor':args.scale,'viewports':[[1024,768],[768,1024]],'sampleMask':state['samples'],
           'memoMask':state['notes'],'finished':state['finished'],'reloadMatched':True,'atlasPhotos':6,'touchInstruments':5,'runtimeErrors':errors},indent=2)+'\n')
    browser.close()
