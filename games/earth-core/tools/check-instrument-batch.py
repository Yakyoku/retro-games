"""Compare one legacy save and the same touch inputs on two served game builds."""
import argparse
import json
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

cli=argparse.ArgumentParser()
cli.add_argument('baseline')
cli.add_argument('candidate')
cli.add_argument('output',type=Path)
args=cli.parse_args()
args.output.mkdir(exist_ok=True,parents=True)
os.environ.setdefault('EGL_PLATFORM','surfaceless')
os.environ.setdefault('LIBGL_ALWAYS_SOFTWARE','1')
base='hidden-world:earth-core:'
with sync_playwright() as driver:
    browser=driver.chromium.launch(executable_path='/usr/bin/chromium',args=['--use-gl=angle','--use-angle=gl-egl','--ignore-gpu-blocklist','--no-sandbox','--disable-dev-shm-usage'])
    def tab():
        page=browser.new_page(viewport={'width':934,'height':775},device_scale_factor=.8,has_touch=True,is_mobile=True)
        page.set_default_timeout(90000)
        return page
    # Build the same six-photo legacy fixture for both origins from real frames.
    seed=tab()
    seed.goto(args.baseline+'/experiments/03-tablet/?review=1')
    seed.wait_for_function('window.earthReady')
    for zone in range(1,7):
        seed.evaluate('z=>renderReview(z,"mid",12)',zone)
        seed.tap('#photo');seed.tap('#snap');seed.tap('#dismiss')
    photos=seed.evaluate('k=>localStorage.getItem(k)',base+'photos')
    seed.close()
    report={}
    for tag,url in [('before',args.baseline),('after',args.candidate)]:
        after=tag=='after'
        page=tab();errors=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        seed_voyage=json.dumps({'version':1,'depth':0,'elapsed':990,'finished':True,'samples':63,'notes':63})
        page.add_init_script('''window.packetStarts=[];for(let name of ['OscillatorNode','AudioBufferSourceNode']){
          const prototype=window[name].prototype,start=prototype.start;prototype.start=function(w){
            if(name==='OscillatorNode'||this.receiverPhase)window.packetStarts.push([this.receiverPhase||this.type,w]);
            return start.apply(this,arguments);};}''')
        page.goto(url+'/experiments/03-tablet/')
        page.evaluate('([prefix,v,f])=>{localStorage.setItem(prefix+"voyage",v);localStorage.setItem(prefix+"collection","63");localStorage.setItem(prefix+"photos",f)}',[base,seed_voyage,photos])
        page.reload();page.wait_for_function('window.earthReady')
        tap=page.tap
        tap('#title-book')
        def back():
            tap('#obs-back')
        def capture(name):
            page.screenshot(path=args.output/(tag+'-'+name+'.jpg'),quality=85)
        def record():
            if after:tap('[data-note-save]')
        tap('#book-lamp');page.locator('#lamp-bearing').fill('65')
        page.wait_for_timeout(350);capture('lamp');record();tap('#lamp-book')
        tap('[data-slide="1"]');page.locator('#slide-angle').fill('63')
        tap('#analyzer');tap('#analyzer')
        capture('loupe');record();tap('#loupe-book')
        tap('#open-receiver')
        packets={}
        for m in ['solid','liquid']:
            tap('#obs-'+m)
            page.evaluate('packetStarts.length=0');tap('#obs-both')
            page.wait_for_function("document.querySelector('#obs-message').textContent && !document.querySelector('#obs-message').textContent.includes('…')")
            packets[m]=page.evaluate('packetStarts.map(([type])=>type)')
            record()
        assert [len(packets[x]) for x in ['solid','liquid']]==[2,1],packets
        if after:page.locator('#obs-comparison').scroll_into_view_if_needed()
        capture('receiver');back()
        tap('#open-compass');page.locator('#obs-lon').fill('98');page.locator('#obs-age').fill('95')
        page.wait_for_timeout(450);capture('compass');record();back()
        tap('#open-atlas');tap('[data-obs-layer="2"]');capture('atlas');record();back()
        count=page.evaluate('k=>JSON.parse(localStorage.getItem(k)||"[]").length',base+'observations-v1')
        notes=page.evaluate('k=>JSON.parse(localStorage.getItem(k)||"[]").map(({kind,settings,result})=>({kind,settings,result}))',base+'observations-v1')
        assert count==(6 if after else 0),notes
        page.reload();page.wait_for_function('window.earthReady');tap('#title-book')
        assert page.evaluate('k=>localStorage.getItem(k)',base+'voyage')==seed_voyage
        assert page.evaluate('k=>localStorage.getItem(k)',base+'photos')==photos
        if after:
            tap('#open-fieldNotes');capture('notes')
            assert page.locator('[data-repeat]').count()==6
            for kind,key,value,back_button in [('lamp','#lamp-bearing','65','#lamp-book'),('loupe','#slide-angle','63','#loupe-book'),('compass','#obs-age','95','#obs-back')]:
                tap('[data-repeat="'+kind+'"]');assert page.locator(key).input_value()==value;tap(back_button)
            tap('[data-repeat="receiver"]');assert page.locator('#obs-liquid').get_attribute('aria-pressed')=='true'
            assert 'S' in page.locator('#obs-message').inner_text();back()
            tap('[data-repeat="atlas"]');assert page.locator('[data-obs-layer="2"]').get_attribute('aria-pressed')=='true';back()
            # The original six records have now been restored. Exercise both
            # large tablet lighting presets and check their measured pictures.
            tap('[data-repeat="lamp"]')
            for side in ['left','right']:
                tap('#lamp-'+side);tap('[data-note-save]')
            presets=page.evaluate('''k=>JSON.parse(localStorage.getItem(k)).filter(n=>n.kind==="lamp")''',base+'observations-v1')
            fresh={angle:next(n for n in presets if n['settings']['angle']==angle) for angle in [65,-65]}
            assert all(n['image'].startswith('data:image/jpeg;base64,') for n in fresh.values())
            assert fresh[65]['image']!=fresh[-65]['image']
            preset_readings=[{'angle':angle,'reading':n['result']} for angle,n in fresh.items()]
            (args.output/'lamp-preset-readings.json').write_text(json.dumps(preset_readings,ensure_ascii=False,indent=2)+'\n')
        assert not errors,errors
        report[tag]={'recordCountAfterReload':count,'notes':notes,'receiverPackets':packets,'runtimeErrors':errors,'legacyVoyageUnchanged':True,'sixLegacyPhotosUnchanged':True}
        page.close()
        print(tag,count,flush=True)
    report['method']='Same touch-enabled Chromium tablet dimensions and numeric conditions. The fixture uses six camera images from the baseline game and a legacy completed voyage. Neither branch modifies the saved voyage or its six photos.'
    (args.output/'comparison.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
    browser.close()
