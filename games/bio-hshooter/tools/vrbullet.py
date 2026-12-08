# 自走 123: tools/vrbullet.mjs の画像（a=弾あり b=弾なし）の差から弾を見つけ（赤く・芯が明るく・盤面の中）、芯と 1.6〜2.6r の背景の Lab 差を通常・2 型・1 型で出す。scipy が要る
import os
worst=[]
import math, numpy as np
from PIL import Image
from scipy import ndimage
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'bulletcontrast.py')).read().split("for st in sorted")[0].replace("bc.json","vb.json"))
for st in range(4):
    A=np.asarray(Image.open(f'vb{st}a.png').convert('RGB')).astype(float); B=np.asarray(Image.open(f'vb{st}b.png').convert('RGB')).astype(float)
    diff=(A-B).sum(2); m=diff>90; lab_,n=ndimage.label(m); objs=ndimage.find_objects(lab_)
    res={k:[] for k in MAT}; H,W=m.shape
    for i,sl in enumerate(objs):
        ys,xs=np.where(lab_[sl]==i+1)
        if not 20<=len(ys)<=600: continue
        cc=A[sl][ys,xs].mean(0)
        if cc[0] < cc[1]*1.25 or A[sl][ys,xs].sum(1).max() < 450: continue
        cy,cx=ys.mean()+sl[0].start, xs.mean()+sl[1].start; rr=math.sqrt(len(ys)/math.pi)
        if not (145 <= cx <= 815 and 80 <= cy <= 460): continue
        c=A[sl][ys,xs]; c=c[np.argsort(c.sum(1))][len(c)//2:]
        yy,xx=np.mgrid[0:H,0:W]; d=np.hypot(yy-cy,xx-cx); ring=B[(d>=1.6*rr)&(d<=2.6*rr)]
        for k,mm in MAT.items():
            lc=np.mean([lab(p,mm) for p in c],0); lr=np.mean([lab(p,mm) for p in ring],0)
            res[k].append(float(np.linalg.norm(lc-lr)))
    worst.append((st,res)); print(f'面{st+1} 弾 {len(res["n"])} 発', '  '.join(f'{k}: 最小{min(v):.0f} 中央{sorted(v)[len(v)//2]:.0f}' for k,v in res.items()))
