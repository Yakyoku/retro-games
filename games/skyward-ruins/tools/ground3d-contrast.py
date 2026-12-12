# 3D の地上の目標（砲台・戦車・トーチカ・レーダー・石柱・旗・砦の砲台）が、地表の色に紛れないかを色差（CIE ΔE76）で測る。
# 目標の色は models.json の三角形ごとの色。重みは「カメラ（約 42° の見下ろし、View3D）から見える面積」＝三角形の面積 × |法線・視線|。
# 明るさは面ごとに太陽（ProjectBuilder の Sun：Euler(52,-35)）と法線から出し（環境光 0.4 ＋ 0.6×n・L）、平らな地面の明るさに対する比を掛ける。
# 全体に 0.85・1.0・1.15 のゆらぎも掛け、地表と ΔE 20 以上ちがう面積の割合を出す。
# 目安：どの地表でも 35% 以上がはっきり違えば「形が浮く」。満たさない組を NG と表示する（地表は Core/TerrainPainter.cs のパレット 4 系統の草・森・砂・道など）。
# 初版は三角形の数で重みを付けていたが、細い側面の三角形が多い形ほど側面の色に偏るので、見える面積に直した。
# 2026-12-12 play3d の「画面の 3D の読みやすさ」の測定の 3 つ目として作った（1 つ目は敵弾、2 つ目は敵の大きさ＝bullet3d-size.mjs）。
# 使い方: python3 tools/ground3d-contrast.py
import re, os, sys, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
HERE = os.path.dirname(os.path.abspath(__file__)); A = os.path.join(HERE, '..', 'unity', 'SkywardRuins', 'Assets', 'SkywardRuins')
src = open(os.path.join(A, 'Core', 'TerrainPainter.cs')).read()
pals = [[int(h, 16) for h in re.findall(r'0x([0-9a-f]{6})', l)] for l in re.findall(r'new uint\[\]\{([^}]*)\}', src)]
names = "grass grassDark forestDark forest forestLight waterDeep water waterLight sand sandDark road roadLine base baseLine glyph rock".split()
use = [0, 1, 2, 3, 4, 8, 9, 10, 12, 13, 15]   # 地上の目標が置かれる地表（水・飾りの線と文字は除く）
models = json.load(open(os.path.join(A, 'Data', 'models.json')))
def rgb(h): return ((h >> 16) & 255, (h >> 8) & 255, h & 255)
def lin(v): v /= 255; return v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4
def lab(c):
    r, g, b = [lin(min(255, v)) for v in c]
    X = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047; Y = 0.2126 * r + 0.7152 * g + 0.0722 * b; Z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883
    f = lambda t: t ** (1 / 3) if t > 0.008856 else 7.787 * t + 16 / 116
    return (116 * f(Y) - 16, 500 * (f(X) - f(Y)), 200 * (f(Y) - f(Z)))
import math
L = (math.sin(math.radians(35)) * math.cos(math.radians(52)), math.sin(math.radians(52)), -math.cos(math.radians(35)) * math.cos(math.radians(52)))
V = (0, math.sin(math.radians(42)), -math.cos(math.radians(42)))
def faces(name):
    m = models[name]; out = []
    for t, c in zip(m['tris'], m['cols']):
        a, b, d = t[0:3], t[3:6], t[6:9]; u = [b[i] - a[i] for i in range(3)]; v = [d[i] - a[i] for i in range(3)]
        n = (u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]); ln = math.hypot(*n) or 1; n = [x / ln for x in n]
        nv = sum(n[i] * V[i] for i in range(3))
        if nv < 0: n = [-x for x in n]; nv = -nv
        light = (0.4 + 0.6 * max(0, sum(n[i] * L[i] for i in range(3)))) / (0.4 + 0.6 * L[1])
        out.append((ln / 2 * nv, int(c[1:], 16), light))
    return out
def dE(a, b): return sum((a[i] - b[i]) ** 2 for i in range(3)) ** 0.5
targets = sys.argv[1:] or ['turret', 'tank', 'bunker', 'radar', 'obelisk', 'banner', 'fortturret']
bad = 0
for t in targets:
    fs = faces(t) + (faces('radar_dish') if t == 'radar' else []); tot = sum(f[0] for f in fs)
    worst = (2, '')
    grounds = [(f'砦 {c}', int(c[1:], 16)) for c in sorted(set(models['fortress']['cols']))] if t == 'fortturret' else \
        [(f'パレット {pi} {names[ni]}', p[ni]) for pi, p in enumerate(pals) for ni in ([10, 11] if t == 'tank' else use)]   # 戦車は道だけを走る（Sim.DriveTank）、砦の砲台は砦の上
    for gname, gc in grounds:
            g = lab(rgb(gc))
            for k in (0.85, 1.0, 1.15):
                share = sum(w for w, c, lt in fs if dE(lab(tuple(int(v * k * lt) for v in rgb(c))), g) >= 20) / tot
                if share < worst[0]: worst = (share, f'{gname} 明るさ×{k}')
    ok = worst[0] >= 0.35; bad += not ok
    print(f"{'OK' if ok else 'NG'} {t:11s} いちばん紛れる地表でも {worst[0] * 100:.0f}% がはっきり違う（{worst[1]}）")
print('すべて OK' if not bad else f'NG {bad} 件'); sys.exit(1 if bad else 0)
