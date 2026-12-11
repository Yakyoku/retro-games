# 2D の敵弾（7×7 ドット：赤／橙の輪・白い芯・暗い縁）が、地表のどの色の上でも見分けられるかを色差（CIE ΔE76）で測る。
# 地表の色は Core/TerrainPainter.cs のパレット 4 系統 × 16 色 × 明るさのゆらし（0.85・1.0・1.15）。
# 弾が見えるのは、輪か縁のどちらかが地面とはっきり違うとき → 地面ごとに max(輪, 縁) の ΔE を出し、いちばん悪い組を表示する（目安：30 以上ではっきり、10 未満は紛れる）。
# 2026-12-12 「3 回上がらなければ視点を変える」決まりで、2D を配置の確認から「遊ぶ人が弾を見分けられるか」の測定に切り替えて作った。
# 使い方: python3 tools/bullet-visibility.py
import re, os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
src = open(os.path.join(HERE, '..', 'unity', 'SkywardRuins', 'Assets', 'SkywardRuins', 'Core', 'TerrainPainter.cs')).read()
pals = [[int(h, 16) for h in re.findall(r'0x([0-9a-f]{6})', l)] for l in re.findall(r'new uint\[\]\{([^}]*)\}', src)]
names = "grass grassDark forestDark forest forestLight waterDeep water waterLight sand sandDark road roadLine base baseLine glyph rock".split()
spr = open(os.path.join(HERE, 'gen-sprites.mjs')).read()
m = re.search(r"function bullet\(f\).*?'(#[0-9a-f]{6})' : '(#[0-9a-f]{6})'.*?'(#[0-9a-f]{6})'.*?outline\('(#[0-9a-f]{6})'\)", spr)
ringA, ringB, core, edge = [int(c[1:], 16) for c in m.groups()]
def rgb(h): return ((h >> 16) & 255, (h >> 8) & 255, h & 255)
def lin(v): v /= 255; return v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4
def lab(c):
    r, g, b = [lin(v) for v in c]
    X = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047; Y = 0.2126 * r + 0.7152 * g + 0.0722 * b; Z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883
    f = lambda t: t ** (1 / 3) if t > 0.008856 else 7.787 * t + 16 / 116
    return (116 * f(Y) - 16, 500 * (f(X) - f(Y)), 200 * (f(Y) - f(Z)))
def dE(a, b): return sum((a[i] - b[i]) ** 2 for i in range(3)) ** 0.5
rows = []
for pi, p in enumerate(pals):
    for ni, h in enumerate(p):
        for k in (0.85, 1.0, 1.15):
            c = lab(tuple(min(255, int(v * k)) for v in rgb(h)))
            v = min(max(dE(lab(rgb(ringA)), c), dE(lab(rgb(edge)), c)), max(dE(lab(rgb(ringB)), c), dE(lab(rgb(edge)), c)))
            rows.append((v, pi, names[ni], k))
rows.sort()
print(f"弾の色 輪 #{ringA:06x}/#{ringB:06x} 芯 #{core:06x} 縁 #{edge:06x}・地表 {len(rows)} 通り")
for v, pi, n, k in rows[:5]: print(f"  ΔE {v:.0f}  パレット {pi} {n} 明るさ×{k}")
bad = sum(1 for r in rows if r[0] < 30)
print("すべての地表ではっきり見分けられる（ΔE 30 以上）" if not bad else f"紛れやすい地表 {bad} 通り"); sys.exit(1 if bad else 0)
