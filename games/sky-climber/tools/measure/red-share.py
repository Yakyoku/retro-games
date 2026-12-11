import sys, colorsys
from PIL import Image
for f in sys.argv[1:]:
  im=Image.open(f).convert('RGB'); px=im.load(); W,H=im.size; n=t=0
  for y in range(90,H-60,2):
    for x in range(0,W-60,2):
      if 540<=x<=760 and y>=380: continue
      r,g,b=[v/255 for v in px[x,y]]; h,s,v=colorsys.rgb_to_hsv(r,g,b); t+=1
      if (h<0.045 or h>0.97) and s>0.55 and v>0.35: n+=1
  print(f.split('/')[-1], '主人公の赤に近い背景の割合 %.1f%%' % (100*n/t))
