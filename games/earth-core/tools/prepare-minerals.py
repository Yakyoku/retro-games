"""Periodic, variable-size mineral grains and cleavage for the three mantle/crust sections."""
from pathlib import Path
import numpy as np
from scipy.spatial import cKDTree
from scipy.ndimage import gaussian_filter
from PIL import Image
out=Path(__file__).resolve().parents[1]/'assets/geology'
rng=np.random.default_rng(9612)
N=768
y,x=np.mgrid[:N,:N];uv=np.stack([x,y],axis=-1)/N
for k,palette in enumerate([
 [[56,53,52],[183,158,137],[186,187,179],[122,106,105],[85,84,85],[212,190,171]],
 [[71,69,37],[98,109,45],[130,128,62],[64,78,40],[43,51,37],[160,142,80]],
 [[91,50,49],[145,69,56],[77,58,54],[64,42,43],[124,83,67],[111,49,38]]]):
 warp=uv.copy()
 for i in range(2):
  grid=gaussian_filter(rng.normal(size=(N,N)),13,mode='wrap')
  warp[:,:,i]+=grid*.15
 if k==2: warp[:,:,0]+=np.sin(uv[:,:,1]*2*np.pi)*.38
 dist,idx=cKDTree(rng.random((1850,2)),boxsize=1).query(warp%1,k=2)
 ids=idx[:,:,0];gap=dist[:,:,1]-dist[:,:,0];colors=np.array(palette)[rng.integers(0,6,1850)][ids]
 fine=rng.normal(size=(N,N));vein=.5+.5*np.sin((x*.45+y*.39)+gaussian_filter(fine,4)*7)
 grains=.74+.25*np.minimum(gap*900,1)+.16*gaussian_filter(fine,1)+.06*vein
 # Photographed macro fractures break up the repeating mineral grain field.
 scan=np.array(Image.open(out/'rock_face-Diffuse.webp').resize((N,N)),dtype=float)
 macro=(scan.mean(axis=2)+65)/(scan.mean()+65)
 ribbons=np.sin(uv[:,:,0]*np.pi*8+uv[:,:,1]*np.pi*4+2.8*np.sin(uv[:,:,1]*2*np.pi))
 seam=np.exp(-abs(ribbons)*15)*.11
 mixture=(colors*.73+np.mean(palette,axis=0)*.27)*grains[:,:,None]
 mixture=mixture*(.79+.21*macro-seam)[:,:,None]
 Image.fromarray(np.uint8(np.clip(mixture,0,255))).save(out/f'mineral-{k}.webp',quality=93)
 height=gaussian_filter(grains,.7)+rng.random(1850)[ids]*.24
 dy,dx=np.gradient(height);normal=np.stack([-dx*2,-dy*2,np.ones_like(dx)],axis=2);normal/=np.linalg.norm(normal,axis=2)[:,:,None]
 Image.fromarray(np.uint8(127.5*(normal+1))).save(out/f'mineral-{k}-normal.webp',quality=92)
