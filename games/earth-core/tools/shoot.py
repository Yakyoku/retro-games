"""Capture deterministic in-game frames, including continuous motion samples."""
from pathlib import Path
from io import BytesIO
import sys, json, os
from PIL import Image,ImageDraw
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
round=int(sys.argv[1]); out=root/'docs/shots'/f'r{round}';out.mkdir(parents=True,exist_ok=True)
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage'])
 page=b.new_page(viewport={'width':int(os.getenv('SHOT_W','960')),'height':int(os.getenv('SHOT_H','540'))})
 page.on('pageerror',lambda err:print('PAGE ERROR',str(err),flush=True))
 kit=os.getenv('KIT')=='1'
 page.goto('http://localhost:3000/'+('gallery.html' if kit else 'experiments/01-pc/?review=1&zone=1&shot=wide'),timeout=90000)
 page.wait_for_function('window.earthReady === true',timeout=150000)
 def capture(z,view,t):
  page.evaluate('async ([z,v,t])=>{await window.earthReview(z,v,t);await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))}',[z,view,t])
  return Image.open(BytesIO(page.screenshot(type='jpeg',quality=89,timeout=90000))).convert('RGB')
 for z in map(int,sys.argv[2:] or range(1,7)):
  for view in ['wide','mid','close']:
   capture(z,view,12).save(out/f'z{z}-{view}.jpg',quality=90)
  film=Image.new('RGB',(4*250,2*141))
  for j in range(8):
   im=capture(z,'mid',12+j*.14);im.thumbnail((250,141));film.paste(im,(250*(j%4),141*(j//4)))
  film.save(out/f'z{z}-motion.jpg',quality=88)
  print('captured',round,z,flush=True)
 b.close()
