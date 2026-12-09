# UI（自走 166）: tools/hudcontrast.mjs の結果から、HUD の文字ごとのコントラスト比を出す。python3 tools/hudcontrast.py <OUT>
# 文字色は不透明度（要素と親の opacity・色の α）で背景の平均に混ぜた色。背景は HUD を隠した画面の文字の枠の中の、明るい方から 5% の明るさ（最悪に近い所）。
# 基準（WCAG 1.4.3）: 普通の文字 4.5、大きい文字（24px 以上か 18.66px 以上の太字）3.0。text-shadow は考えない（厳しめ）
import sys, json, re
import numpy as np
from PIL import Image
D = sys.argv[1]
def lin(c):
    c = np.asarray(c, dtype=float) / 255
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
def L(rgb):
    l = lin(rgb); return 0.2126 * l[..., 0] + 0.7152 * l[..., 1] + 0.0722 * l[..., 2]
rows = []; worst = []
for S in json.load(open(f'{D}/hud.json')):
    bg = np.asarray(Image.open(f"{D}/bg{S['stage']}.png").convert('RGB')).astype(float)
    for e in S['els']:
        x0, y0 = max(0, int(e['x'])), max(0, int(e['y'])); x1, y1 = min(bg.shape[1], int(e['x'] + e['w']) + 1), min(bg.shape[0], int(e['y'] + e['h']) + 1)
        if x1 <= x0 or y1 <= y0: continue
        reg = bg[y0:y1, x0:x1].reshape(-1, 3); lum = L(reg); idx = np.argsort(lum)
        hi = reg[idx[int(len(idx) * 0.95)]]; mean = reg.mean(0)
        m = re.findall(r'[\d.]+', e['color']); c = np.array([float(v) for v in m[:3]]); a = (float(m[3]) if len(m) > 3 else 1) * e['op']
        txt = c * a + mean * (1 - a)
        lt, lb = float(L(txt)), float(L(hi))
        cr = (max(lt, lb) + 0.05) / (min(lt, lb) + 0.05)
        large = e['size'] >= 24 or (e['size'] >= 18.66 and e['weight'] >= 700)
        need = 3.0 if large else 4.5
        r = dict(stage=S['stage'], id=str(e['id'])[:18], text=e['text'][:16], size=round(e['size'], 1), alpha=round(a, 2), cr=round(cr, 2), need=need, ok=cr >= need)
        rows.append(r)
        if not r['ok']: worst.append(r)
for r in sorted(rows, key=lambda r: r['cr'])[:14]: print(r)
print(f"要素 {len(rows)}・基準に届かない {len(worst)}: {sorted(set((w['id'], w['text']) for w in worst))}")
