# webgl-move-latency.mjs の書き出したフレームから自機の横位置を読み、押してから動き出すまで・離してから止まるまでを集計する。
# 自機＝2D のゲーム画面（撮影 960×600 の横長で x 257〜703）の下寄り（y 330〜525）にある、白に近い画素のかたまり。
# 使い方: python3 tools/move-latency-measure.py <出力 JSON（webgl-move-latency.mjs に渡したもの）>
import sys, json, os, glob
from PIL import Image
out = sys.argv[1]; raw = json.load(open(out.replace('.json', '-raw.json')))
files = sorted(glob.glob(out.replace('.json', '-frames') + '/*.png'))
pos = []; mk = []   # mk: 較正用の左上の印が白いか
for f in files:
    ts = float(os.path.basename(f).split('_')[1][:-4])
    im = Image.open(f).convert('RGB').crop((257, 330, 703, 525)); px = im.load(); xs = []
    for y in range(0, im.height, 2):
        for x in range(0, im.width, 2):
            r, g, b = px[x, y]
            if min(r, g, b) > 195 and max(r, g, b) - min(r, g, b) < 40: xs.append(x)
    pos.append((ts, sum(xs) / len(xs) + 257 if len(xs) >= 6 else None))
    mk.append((ts, sum(Image.open(f).convert('L').getpixel((8, 8)) for _ in [0]) > 128))
res = []
for m in raw['marks']:
    before = [p for t, p in pos if t <= m['down'] and p is not None]
    after = [(t, p) for t, p in pos if m['down'] < t <= m['up'] + 700 and p is not None]
    if not before or len(after) < 5: res.append({'key': m['k'], 'skip': '自機が見えない（やられ・復活中）'}); continue
    x0 = before[-1]; sign = 1 if m['k'] == 'ArrowRight' else -1
    start = next(((t, p) for t, p in after if (p - x0) * sign > 1.5), None)
    cal = next((t for t, w in mk if t > m['down'] - 5 and w), None)   # 印が白く見えた最初のフレーム
    # 離した後：位置が 1.5px 以内で 2 フレーム続いた最初の時刻を止まりとする
    rel = [(t, p) for t, p in after if t > m['up']]
    stop = None
    for i in range(1, len(rel)):
        if abs(rel[i][1] - rel[i - 1][1]) <= 1.5: stop = rel[i - 1]; break
    moving = [(t, p) for t, p in after if t <= m['up']]
    speed = None
    if len(moving) >= 4:
        (ta, pa), (tb, pb) = moving[len(moving) // 2], moving[-1]
        speed = abs(pb - pa) / max(1e-3, (tb - ta) / 1000)
    over = None
    if stop:
        last = [p for t, p in after if t <= m['up']][-1] if moving else x0
        over = (stop[1] - last) * sign
    res.append({'key': m['k'], 'calMs': round(cal - m['down'], 1) if cal else None, 'gameMs': round(start[0] - cal, 1) if start and cal else None, 'startMs': round(start[0] - m['down'], 1) if start else None, 'stopMs': round(stop[0] - m['up'], 1) if stop else None,
                'cruisePxPerSec': round(speed, 1) if speed else None, 'driftAfterReleasePx': round(over, 1) if over is not None else None})
ok = [r for r in res if r.get('startMs') is not None]
st = sorted(r['startMs'] for r in ok); sp = sorted(r['cruisePxPerSec'] for r in ok if r['cruisePxPerSec'])
gaps = sorted(b[0] - a[0] for a, b in zip(pos, pos[1:]))
gm = sorted(r['gameMs'] for r in ok if r.get('gameMs') is not None); cm = sorted(r['calMs'] for r in ok if r.get('calMs') is not None)
summary = {'presses': len(res), 'measured': len(ok), 'calMsMedian': cm[len(cm) // 2] if cm else None, 'gameMsMedian': gm[len(gm) // 2] if gm else None, 'gameMsMax': gm[-1] if gm else None, 'startMsMedian': st[len(st) // 2] if st else None, 'startMsMax': st[-1] if st else None,
           'stopMsMedian': sorted(r['stopMs'] for r in ok if r['stopMs'] is not None)[len(ok) // 2] if ok else None,
           'cruisePxPerSecMedian': sp[len(sp) // 2] if sp else None, 'captureFrameMsMedian': round(gaps[len(gaps) // 2], 1), 'presses_detail': res}
json.dump(summary, open(out, 'w'), ensure_ascii=False, indent=2); print(json.dumps({k: v for k, v in summary.items() if k != 'presses_detail'}, ensure_ascii=False))
for r in res: print(r)
