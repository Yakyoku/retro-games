# 自走 122: tools/boomcover.mjs の画像から、敵弾の芯と 1.4〜2.4r の輪の Lab 差（爆発前・150ms・500ms）。使い方: python3 tools/boomcover.py <OUT> [bulwark]
import os
import json,math,sys
from PIL import Image
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'bulletcontrast.py')).read().split("for st in sorted")[0].replace("bc.json","bx.json"))
suf=sys.argv[2] if len(sys.argv)>2 else ''
for st in sorted(d,key=int):
    line=[f'面{int(st)+1} {suf}']
    for t in ('0','150','500'):
        try: A=Image.open(f'bx{st}_{t}{suf}.png').convert('RGB')
        except FileNotFoundError: break
        W,H=A.size; pa=A.load(); rr=W/32*0.35; v=[]
        for x,y in d[st]:
            cx,cy=x/32*W,(1-y/18)*H; c=[];r=[]
            for j in range(-int(3*rr),int(3*rr)+1):
                for i in range(-int(3*rr),int(3*rr)+1):
                    px,py=int(cx+i),int(cy+j); dd=math.hypot(i,j)
                    if not(0<=px<W and 0<=py<H): continue
                    if dd<=rr*0.6: c.append(pa[px,py])
                    elif 1.4*rr<=dd<=2.4*rr: r.append(pa[px,py])
            c=sorted(c,key=sum)[len(c)//2:]
            if sum(map(sum,c))/len(c)<150: continue
            lc=[sum(lab(p,None)[i] for p in c)/len(c) for i in range(3)]; lr=[sum(lab(p,None)[i] for p in r)/len(r) for i in range(3)]
            v.append(math.dist(lc,lr))
        v.sort(); line.append(f'{t}ms 最小{v[0]:.0f} 中央{v[len(v)//2]:.0f}')
    print('  '.join(line))
