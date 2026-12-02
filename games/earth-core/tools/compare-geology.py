"""Photograph the same cameras, light and clock from a baseline or candidate build."""
import argparse
import base64
from io import BytesIO
import json
import os
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter
from playwright.sync_api import sync_playwright

args = argparse.ArgumentParser()
args.add_argument('origin')
args.add_argument('output', type=Path)
args.add_argument('--zones', nargs='+', type=int, default=list(range(1, 7)))
opt = args.parse_args()
opt.output.mkdir(parents=True, exist_ok=True)
os.environ.setdefault('EGL_PLATFORM', 'surfaceless')
os.environ.setdefault('LIBGL_ALWAYS_SOFTWARE', '1')
size = (864, 486)
errors = []
metrics = {}
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path='/usr/bin/chromium', args=[
        '--use-gl=angle', '--use-angle=gl-egl', '--ignore-gpu-blocklist', '--disable-dev-shm-usage'])
    page = browser.new_page(viewport=dict(zip(['width', 'height'], size)))
    # Chromium requests a tab icon even though the game declares none.
    page.route('**/favicon.ico', lambda route: route.fulfill(status=204))
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
    page.goto(opt.origin + '/experiments/01-pc/?review=1', wait_until='networkidle', timeout=180000)
    page.wait_for_function('window.earthReady', timeout=240000)
    page.evaluate('earthView.renderer.setAnimationLoop(null)')
    page.evaluate('earthView.resize(864,486,1)')
    def capture(zone, shot, t):
        data = page.evaluate('''([z,v,t])=>{
          const stats=renderReview(z,v,t);
          return [earthView.renderer.domElement.toDataURL('image/png'),stats.calls,stats.triangles];
        }''', [zone, shot, t])
        img = Image.open(BytesIO(base64.b64decode(data[0].split(',')[1]))).convert('RGB')
        return img, data[1:]

    for z in opt.zones:
        for view in ['wide', 'mid', 'close']:
            # Refresh the time-throttled planar reflection for this camera.
            page.evaluate('([z,v])=>renderReview(z,v,11.5)', [z,view])
            im, stats = capture(z, view, 12)
            im.save(opt.output / f'z{z}-{view}.webp', quality=89)
            row = {'calls': stats[0], 'triangles': stats[1]}
            if z == 4 and view == 'close':
                # Determine the on-screen footprint from a second identical draw with the
                # specimen hidden. Use a small inner/outer band so framing cannot inflate contrast.
                page.evaluate('earthView.earth.sample.visible=false')
                bg, _ = capture(z, view, 12)
                page.evaluate('earthView.earth.sample.visible=true')
                rgb = np.array(im, dtype=float)
                diff = np.max(abs(rgb-np.array(bg, dtype=float)), axis=2)
                mask = Image.fromarray(np.uint8(diff > 6)*255)
                mask = mask.filter(ImageFilter.MedianFilter(3))
                inside = np.asarray(mask)>0
                inner_edge = inside & (np.asarray(mask.filter(ImageFilter.MinFilter(11)))==0)
                outer_edge = ~inside & (np.asarray(mask.filter(ImageFilter.MaxFilter(11)))>0)
                luma = rgb @ np.array([.2126,.7152,.0722])
                row.update(visiblePixels=int(inside.sum()),
                    insideEdgeLuma=float(luma[inner_edge].mean()),outsideEdgeLuma=float(luma[outer_edge].mean()))
                mask.save(opt.output / 'lower-sample-mask.png')
            metrics[f'{z}-{view}'] = row
        if z == 5:
            frames = []
            for i in range(8):
                im, _ = capture(z, 'close', 12 + i*.14)
                frames.append(im.resize((288,162),Image.Resampling.LANCZOS))
            sheet = Image.new('RGB', (1152,324))
            for i, im in enumerate(frames): sheet.paste(im, ((i%4)*288,(i//4)*162))
            sheet.save(opt.output / 'outer-motion.webp', quality=89)
            metrics['outerMotionMeanAbsoluteStep'] = float(np.abs(np.diff(np.array([np.asarray(f) for f in frames],dtype=float),axis=0)).mean())
        print('saved layer',z,flush=True)
    browser.close()
metrics['errors'] = errors
(opt.output / 'metrics.json').write_text(json.dumps(metrics, indent=2, allow_nan=False)+'\n')
assert not errors, errors
