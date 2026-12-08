# 自走 121: tools/shotpair.mjs の撮影（b=弾なしの背景）から、背景の光る粒（胞子など）の大きさと、敵弾の縁との色差（通常・2 型・1 型）を出す。
# 敵弾と同じ大きさ（直径 10〜30px）で色差 15 未満のものを risk<面>.png に赤紫の枠で示す。使い方: python3 tools/sporecheck.py <OUT>
import json,math
from PIL import Image
import os
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'bulletcontrast.py')).read().split("for st in sorted")[0].replace("bc.json","ps.json"))
import numpy as np
from scipy import ndimage
for st in sorted(d,key=int):
    B=np.asarray(Image.open(f'ps{st}b.png').convert('RGB')).astype(float); A=Image.open(f'ps{st}a.png').convert('RGB'); pa=A.load(); W,H=A.size; rr=W/32*0.35
    L=B.sum(2); bg=ndimage.uniform_filter(L,15); m=(L-bg)>60
    lab_,n=ndimage.label(m); sizes=ndimage.sum(m,lab_,range(1,n+1))
    blobs=[]
    for i,sz in enumerate(sizes):
        if sz<2: continue
        ys,xs=np.where(lab_==i+1); c=B[ys,xs].mean(0); blobs.append((sz,c))
    # enemy ring colour
    rings=[]
    for x,y in d[st]:
        cx,cy=x/32*W,(1-y/18)*H
        px=[pa[int(cx+i),int(cy+j)] for j in range(-10,11) for i in range(-10,11) if rr*0.5<=math.hypot(i,j)<=rr*0.9]
        rings.append([sum(p[k] for p in px)/len(px) for k in range(3)])
    ring=[sum(r[k] for r in rings)/len(rings) for k in range(3)]
    dia=[2*math.sqrt(s/math.pi) for s,_ in blobs]
    out=[f'面{int(st)+1} 胞子らしき粒 {len(blobs)} 個 直径 中央{np.median(dia) if dia else 0:.1f}px 最大{max(dia) if dia else 0:.1f}px（敵弾 約{2*rr*0.9:.0f}px）']
    for k,mm in MAT.items():
        if not blobs: break
        dd=sorted(math.dist(lab(c,mm),lab(ring,mm)) for _,c in blobs)
        out.append(f'{k}: 色差 最小{dd[0]:.0f} 中央{dd[len(dd)//2]:.0f}')
    print('  '.join(out))
print('--- 敵弾と同じくらいの大きさ（直径 10〜30px）で色差 15 未満の粒')
from PIL import ImageDraw
for st in sorted(d,key=int):
    B=np.asarray(Image.open(f'ps{st}b.png').convert('RGB')).astype(float); A=Image.open(f'ps{st}a.png').convert('RGB'); pa=A.load(); W,H=A.size; rr=W/32*0.35
    L=B.sum(2); bg=ndimage.uniform_filter(L,15); m=(L-bg)>60
    lab_,n=ndimage.label(m); objs=ndimage.find_objects(lab_)
    rings=[]
    for x,y in d[st]:
        cx,cy=x/32*W,(1-y/18)*H
        px=[pa[int(cx+i),int(cy+j)] for j in range(-10,11) for i in range(-10,11) if rr*0.5<=math.hypot(i,j)<=rr*0.9]
        rings.append([sum(p[k] for p in px)/len(px) for k in range(3)])
    ring=[sum(r[k] for r in rings)/len(rings) for k in range(3)]
    im=Image.open(f'ps{st}b.png').convert('RGB'); dr=ImageDraw.Draw(im); risk={k:0 for k in MAT}
    for i,sl in enumerate(objs):
        ys,xs=np.where(lab_[sl]==i+1); sz=len(ys); dia=2*math.sqrt(sz/math.pi)
        if not 10<=dia<=30: continue
        c=B[sl][ys,xs].mean(0); hit=False
        for k,mm in MAT.items():
            if math.dist(lab(c,mm),lab(ring,mm))<15: risk[k]+=1; hit=True
        if hit: dr.rectangle([sl[1].start-3,sl[0].start-3,sl[1].stop+3,sl[0].stop+3],outline=(255,0,255))
    im.save(f'risk{st}.png'); print(f'面{int(st)+1}', risk, '敵弾の縁', [round(v) for v in ring])
