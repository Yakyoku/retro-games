from playwright.sync_api import sync_playwright
from pathlib import Path
import json,base64
out=Path(__file__).resolve().parents[1]/'docs/shots/layout';out.mkdir(exist_ok=True,parents=True)
import os
os.environ.setdefault('EGL_PLATFORM','surfaceless')
os.environ.setdefault('LIBGL_ALWAYS_SOFTWARE','1')
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox','--use-gl=angle','--use-angle=gl-egl','--ignore-gpu-blocklist','--enable-unsafe-swiftshader','--disable-dev-shm-usage'])
 page=b.new_page()
 page.set_viewport_size({'width':600,'height':400})
 page.goto('http://localhost:3000/experiments/01-pc/?review=1&zone=1&shot=wide',timeout=240000)
 page.wait_for_function('window.earthReady',timeout=240000)
 page.evaluate('earthView.renderer.setAnimationLoop(null)')
 cdp=page.context.new_cdp_session(page)
 for w,h in [(390,844),(1920,1080),(3840,2160)]:
  page.set_viewport_size({'width':w,'height':h})
  result=page.evaluate('([w,h])=>{earthView.resize(w,h,1);let info=renderReview(1,"wide",12); earthView.renderer.getContext().finish();return {width:document.documentElement.scrollWidth,canvas:[earthView.renderer.domElement.width,earthView.renderer.domElement.height],calls:info.calls,triangles:info.triangles}}',[w,h])
  img=cdp.send('Page.captureScreenshot',{'format':'jpeg','quality':90,'fromSurface':True})
  (out/f'{w}.jpg').write_bytes(base64.b64decode(img['data']));print(result,flush=True)
 b.close()
