"""Render fixed cameras and eight successive animation samples in Chromium."""
from pathlib import Path
from io import BytesIO
import sys, json, os, base64, subprocess
from PIL import Image
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
r=int(sys.argv[1]); out=root/'docs/shots'/f'r{r}';out.mkdir(parents=True,exist_ok=True)
w=int(os.getenv('SHOT_W','864'));h=int(os.getenv('SHOT_H','486'))
os.environ.setdefault('EGL_PLATFORM','surfaceless')
os.environ.setdefault('LIBGL_ALWAYS_SOFTWARE','1')
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox','--use-gl=angle','--use-angle=gl-egl','--ignore-gpu-blocklist','--enable-unsafe-swiftshader','--disable-dev-shm-usage'])
 page=b.new_page(viewport={'width':w,'height':h})
 if r==1:
  def initial(route):
   name=route.request.url.rsplit('/',1)[-1]
   src=subprocess.check_output(['git','show','earth-core-v1-kit:games/earth-core/shared/render-kit/'+name],cwd=root)
   route.fulfill(content_type='text/javascript',body=src)
  page.route('**/shared/render-kit/*.js',initial)
 page.on('pageerror',lambda err:print('PAGE ERROR',str(err),flush=True))
 page.goto('http://localhost:3000/experiments/01-pc/?review=1&zone=1&shot=wide',wait_until='domcontentloaded',timeout=200000)
 page.wait_for_function('window.earthReady === true',timeout=240000)
 page.evaluate('earthView.renderer.setAnimationLoop(null)')
 print('RENDER READY',flush=True);cdp=page.context.new_cdp_session(page);budget=[]
 for z in map(int,sys.argv[2:] or range(1,7)):
  page.evaluate('([w,h])=>earthView.resize(w,h,1)',[w,h])
  for view in ['wide','mid','close']:
   stats=page.evaluate('([z,v])=>{const r=renderReview(z,v,12);earthView.renderer.getContext().finish();return [r.calls,r.triangles,r.points]}',[z,view])
   budget.append([z,view,*stats])
   pic=cdp.send('Page.captureScreenshot',{'format':'jpeg','quality':85,'fromSurface':True,'optimizeForSpeed':True})
   (out/f'z{z}-{view}.jpg').write_bytes(base64.b64decode(pic['data']))
   print(z,view,stats,flush=True)
  page.evaluate('earthView.resize(256,144,1)')
  film=Image.new('RGB',(1024,288))
  for j in range(8):
   url=page.evaluate('([z,t])=>{renderReview(z,"mid",t);return earthView.renderer.domElement.toDataURL("image/jpeg",.86)}',[z,12+j*.14])
   im=Image.open(BytesIO(base64.b64decode(url.split(',')[1])));film.paste(im,(256*(j%4),144*(j//4)))
  film.save(out/f'z{z}-motion.jpg',quality=88)
  (out/'budget.json').write_text(json.dumps(budget))
 b.close()
