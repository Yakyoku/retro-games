# 自走 108: tools/incolor.mjs の画像から、敵ごとの輪郭の内側の明るさ・色と背景との差（ΔE）、光る部分の色が近い組を出す
import os, sys; os.chdir(sys.argv[1] if len(sys.argv) > 1 else '.')
import json, colorsys, math
from PIL import Image
d = json.load(open('ingame.json'))
def lab(r,g,b):
    def f(c):
        c/=255; return c/12.92 if c<=0.04045 else ((c+0.055)/1.055)**2.4
    R,G,B=f(r),f(g),f(b)
    X=(0.4124*R+0.3576*G+0.1805*B)/0.9505; Y=0.2126*R+0.7152*G+0.0722*B; Z=(0.0193*R+0.1192*G+0.9505*B)/1.089
    g_=lambda t: t**(1/3) if t>0.008856 else 7.787*t+16/116
    return (116*g_(Y)-16, 500*(g_(X)-g_(Y)), 200*(g_(Y)-g_(Z)))
allres={}
for st in sorted(d, key=int):
    A=Image.open(f'ig{st}a.png').convert('RGB'); B=Image.open(f'ig{st}b.png').convert('RGB')
    W,H=A.size; pa=A.load(); pb=B.load()
    m=[[0]*W for _ in range(H)]
    for y in range(H):
        for x in range(W):
            r,g,b=pb[x,y]
            if r>g+70 and b>g+60: m[y][x]=1
    slots=d[st]['slots']; acc={s[0]:[] for s in slots}; bg={s[0]:[] for s in slots}
    for y in range(2,H-2):
        for x in range(2,W-2):
            sx,sy=x/W*32,(1-y/H)*18
            near=min(slots,key=lambda s:(s[1]-sx)**2+(s[2]-sy)**2)
            dd=math.hypot(near[1]-sx,near[2]-sy)
            if dd>2.8: continue
            inner=all(m[y+j][x+i] for i,j in ((2,0),(-2,0),(0,2),(0,-2)))
            if inner: acc[near[0]].append(pa[x,y])
            elif not m[y][x] and dd>1.0: bg[near[0]].append(pa[x,y])
    print(f'=== 面 {int(st)+1}')
    res={}
    for t,px in acc.items():
        if len(px)<20: print(f'  {t:9s} 画素 {len(px)}（少なすぎ）'); continue
        L=[lab(*p) for p in px]; Lm=[sum(c[i] for c in L)/len(L) for i in range(3)]
        bgl=[lab(*p) for p in bg[t]] or [(0,0,0)]; Bm=[sum(c[i] for c in bgl)/len(bgl) for i in range(3)]
        # 光る部分（明るい上位 15%）の色
        Ls=sorted(L,key=lambda c:-c[0])[:max(5,len(L)//7)]; Hm=[sum(c[i] for c in Ls)/len(Ls) for i in range(3)]
        hue=math.degrees(math.atan2(Hm[2],Hm[1]))%360; ch=math.hypot(Hm[1],Hm[2])
        res[t]=(Lm,Hm,Bm)
        print(f'  {t:9s} 画素 {len(px):5d}  平均 L{Lm[0]:4.0f}  光る部分 L{Hm[0]:4.0f} 彩度{ch:4.0f} 色相{hue:4.0f}°  背景 L{Bm[0]:4.0f}  背景との差 ΔE {math.dist(Lm,Bm):4.0f}')
    ts=sorted(res); pairs=[]
    for i in range(len(ts)):
        for j in range(i+1,len(ts)): pairs.append((math.dist(res[ts[i]][1],res[ts[j]][1]),ts[i],ts[j]))
    pairs.sort(); print('  光る部分の色が近い組:', ', '.join(f'{a}-{b} {v:.0f}' for v,a,b in pairs[:4]))
    allres[st]={t:dict(L=v[0],H=v[1],B=v[2]) for t,v in res.items()}
json.dump(allres,open('ingame_res.json','w'))
