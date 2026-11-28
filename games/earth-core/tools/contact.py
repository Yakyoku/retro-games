"""Assemble the three fixed cameras and eight animation poses for visual review."""
import sys
from pathlib import Path
from PIL import Image, ImageDraw
round=int(sys.argv[1]);root=Path(__file__).resolve().parents[1]/'docs/shots'/f'r{round}'
sheet=Image.new('RGB',(1200,6*183),(17,21,20))
for z in range(1,7):
 for j,view in enumerate(('wide','mid','close','motion')):
  path=root/f'z{z}-{view}.jpg'
  if path.exists():
   image=Image.open(path);image.thumbnail((300,168));sheet.paste(image,(j*300,(z-1)*183));ImageDraw.Draw(sheet).text((j*300,(z-1)*183+168),f'{z} / {view}',fill='white')
sheet.save(f'/tmp/ec-review-{round}.jpg',quality=90)
