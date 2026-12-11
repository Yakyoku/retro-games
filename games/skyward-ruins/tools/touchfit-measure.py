# webgl-shots.mjs の touchfit で撮った画像から、タッチの対空・対地ボタンの中心と半径を測り、
# Unity の TouchLayout と同じ式（tools/touch-layout.mjs）の計算と比べる。安全領域はヘッドレスでは 0。
# 使い方: python3 tools/touchfit-measure.py <幅x高さ> <touchfit.png> [画素比 2]
import sys
from PIL import Image
v, path = sys.argv[1], sys.argv[2]; dpr = float(sys.argv[3]) if len(sys.argv) > 3 else 2
W, H = map(int, v.split('x')); im = Image.open(path).convert('RGB'); s = im.width / W; px = im.load()
U = min(max(min(W, H) * dpr / 6.5, 56 * dpr), 150 * dpr) / dpr; R = U * 0.95
exp = {'対空': (W - U * 1.25, U * 2.75), '対地': (W - U * 2.65, U * 1.35)}
# ボタンの色味（対空は水色、対地は橙）。対地は r > g + 25 も見る（iPad 横で窓に入る 2D の畑 (133,116,71) を橙と数えて中心が 15px ずれた。12/11）。地表の色を拾わないよう、計算の位置から半径 2R の窓だけを見る
tests = {'対空': lambda r, g, b: b > r + 25 and b > 40 and g < b + 10, '対地': lambda r, g, b: r > b + 25 and r > 40 and r > g + 25}
bad = 0
for k in exp:
    ex, ey = exp[k]; xs = []; ys = []
    for y in range(max(0, int((H - ey - 2 * R) * s)), min(im.height, int((H - ey + 2 * R) * s))):
        for x in range(max(0, int((ex - 2 * R) * s)), min(im.width, int((ex + 2 * R) * s))):
            if tests[k](*px[x, y]): xs.append(x); ys.append(y)
    if not xs: print(f'NG {v} {k}: ボタンが見つからない'); bad += 1; continue
    n = len(xs); cx = sum(xs) / n / s; cy = H - sum(ys) / n / s; r = (n / 3.14159) ** .5 / s
    d = ((cx - ex) ** 2 + (cy - ey) ** 2) ** .5; ok = d < 4 and abs(r - R) < R * 0.15
    bad += not ok
    print(f'{"OK" if ok else "NG"} {v} {k}: 撮影 中心({cx:.0f},{cy:.0f}) 半径約{r:.0f}  計算 中心({ex:.0f},{ey:.0f}) 半径{R:.0f}  ずれ {d:.1f}px')
sys.exit(1 if bad else 0)
