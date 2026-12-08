# tools/shotpair.mjs の撮影から、敵弾の縁と自弾の胴の色の差（Lab）を出す
import json,math
from PIL import Image
import os
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'bulletcontrast.py')).read().split("for st in sorted")[0].replace("bc.json","ps.json"))
def ring(pa,cx,cy,r0,r1,W,H,sx=1):
    c=[pa[int(cx+i),int(cy+j)] for j in range(-int(r1),int(r1)+1) for i in range(-int(r1*sx),int(r1*sx)+1) if r0<=math.hypot(i/sx,j)<=r1 and 0<=cx+i<W and 0<=cy+j<H]
    return sorted(c,key=sum)[len(c)//3:]
for st in sorted(d,key=int):
    A=Image.open(f'ps{st}a.png').convert('RGB'); W,H=A.size; pa=A.load(); rr=W/32*0.35
    out=[f'面{int(st)+1}']
    for k,m in MAT.items():
        v=[]
        for x,y in d[st]:
            e=ring(pa,x/32*W,(1-y/18)*H,rr*0.5,rr*0.9,W,H); p=ring(pa,(x+1.6)/32*W,(1-y/18)*H,rr*0.35,rr*0.7,W,H,sx=3)
            le=[sum(lab(q,m)[i] for q in e)/len(e) for i in range(3)]; lp=[sum(lab(q,m)[i] for q in p)/len(p) for i in range(3)]
            if le[0]<30: continue
            v.append((math.dist(le,lp),[round(t) for t in le],[round(t) for t in lp]))
        v.sort(); out.append(f"{k}: 最小{v[0][0]:.0f} 中央{v[len(v)//2][0]:.0f} 敵{v[0][1]} 自{v[0][2]}")
    print('  '.join(out))
