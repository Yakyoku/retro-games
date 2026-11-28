"""Bake land and ocean pigments. Pass Natural Earth's ne_110m_land.geojson."""
from pathlib import Path
import json, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
w,h=1024,512
mask=Image.new("L",(w,h))
draw=ImageDraw.Draw(mask)
for feature in json.load(open(sys.argv[1]))['features']:
    geom=feature['geometry']
    for poly in (geom['coordinates'] if geom['type']=='MultiPolygon' else [geom['coordinates']]):
        for ring_index, ring in enumerate(poly):
            draw.polygon([((lon+180)/360*(w-1),(90-lat)/180*(h-1)) for lon,lat in ring], fill=0 if ring_index else 255)
land=np.asarray(mask)/255
coast=np.maximum(0,np.asarray(mask.filter(ImageFilter.GaussianBlur(5)))/255-land)
y,x=np.mgrid[0:h,0:w]
rng=np.random.default_rng(6371)
texture=rng.uniform(-.4,.4,(h,w))
for size,weight in [(12,1.6),(42,.8),(128,.4)]:
    noise=Image.fromarray(rng.integers(0,255,(size,size*2),dtype=np.uint8)).resize((w,h),Image.Resampling.BICUBIC)
    texture+=(np.asarray(noise)/255-.5)*weight
desert=np.clip((np.cos((y/h-.36)*9)+.4*texture)*1.7,0,1)
ice=np.clip((np.abs(y/h-.5)-.40+.024*texture)*21,0,1)
rock=np.array([79,105,85])+desert[:,:,None]*np.array([83,37,10])+texture[:,:,None]*20
water=np.array([20,57,79])+coast[:,:,None]*np.array([56,99,85])+texture[:,:,None]*8
pixels=water*(1-land[:,:,None])+rock*land[:,:,None]
pixels=pixels*(1-ice[:,:,None])+ice[:,:,None]*np.array([208,215,201])
Image.fromarray(np.clip(pixels,0,255).astype('uint8')).save(Path(__file__).resolve().parents[1]/'assets/xr/surface.webp',quality=90)
