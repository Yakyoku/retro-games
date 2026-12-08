# 自走 118: tools/bulletcontrast.mjs の画像から、敵弾の芯と背景の差（通常・2 型・1 型）の最小と中央を面ごとに出す
import os, sys; os.chdir(sys.argv[1] if len(sys.argv) > 1 else '.')
import json, math, sys
from PIL import Image
d = json.load(open('bc.json'))
def lin(c): c/=255; return c/12.92 if c<=0.04045 else ((c+0.055)/1.055)**2.4
def gam(c): c=max(0,min(1,c)); return 255*(12.92*c if c<=0.0031308 else 1.055*c**(1/2.4)-0.055)
MAT={'n':None,'deut':[[0.367322,0.860646,-0.227968],[0.280085,0.672501,0.047413],[-0.011820,0.042940,0.968881]],
     'prot':[[0.152286,1.052583,-0.204868],[0.114503,0.786281,0.099216],[-0.003882,-0.048116,1.051998]]}
def lab(rgb, m):
    R,G,B=[lin(v) for v in rgb]
    if m: R,G,B=[m[i][0]*R+m[i][1]*G+m[i][2]*B for i in range(3)]; R,G,B=[max(0,v) for v in (R,G,B)]
    X=(0.4124*R+0.3576*G+0.1805*B)/0.9505; Y=0.2126*R+0.7152*G+0.0722*B; Z=(0.0193*R+0.1192*G+0.9505*B)/1.089
    f=lambda t: t**(1/3) if t>0.008856 else 7.787*t+16/116
    return (116*f(Y)-16, 500*(f(X)-f(Y)), 200*(f(Y)-f(Z)))
for st in sorted(d, key=int):
    A=Image.open(f'bc{st}a.png').convert('RGB'); B=Image.open(f'bc{st}b.png').convert('RGB'); W,H=A.size; pa=A.load(); pb=B.load()
    res={k:[] for k in MAT}
    for x,y,kind in d[st]:
        cx,cy=x/32*W,(1-y/18)*H; rr=int(W/32*0.35); core=[]; ring=[]
        for j in range(-3*rr,3*rr+1):
            for i in range(-3*rr,3*rr+1):
                px,py=int(cx+i),int(cy+j)
                if not(0<=px<W and 0<=py<H): continue
                dd=math.hypot(i,j)
                if dd<=rr*0.6: core.append(pa[px,py])
                elif 2*rr<=dd<=3*rr: ring.append(pb[px,py])
        if not core or not ring: continue
        core=sorted(core,key=sum)[len(core)//2:]
        for k,m in MAT.items():
            c=[sum(lab(p,m)[i] for p in core)/len(core) for i in range(3)]
            g=[sum(lab(p,m)[i] for p in ring)/len(ring) for i in range(3)]
            res[k].append((math.dist(c,g),x,y,kind))
    line=[f'面 {int(st)+1}']
    for k,v in res.items():
        v.sort(); med=v[len(v)//2][0]
        line.append(f"{k}: 最小 {v[0][0]:.0f}（{v[0][3]} x{v[0][1]} y{v[0][2]:.1f}） 中央 {med:.0f}")
    print('  '.join(line))
