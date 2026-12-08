# 自走 128: tools/layers.mjs の画像から、各面・各層の明るさ（輝度 0〜255 の平均 / 上位 5%）を出す。python3 tools/layers.py <OUT>
import sys, json
import numpy as np
from PIL import Image
out = sys.argv[1]; res = json.load(open(out + '/ly.json'))
def lum(f):
    a = np.asarray(Image.open(f).convert('RGB')).astype(float)
    return 0.2126 * a[..., 0] + 0.7152 * a[..., 1] + 0.0722 * a[..., 2]
for mode, sts in res.items():
    for st, bands in sts.items():
        row = []
        for name in ('far', 'mid', 'near', 'all'):
            L = lum(bands[name]); row.append(f'{name} {L.mean():4.1f}/{np.percentile(L, 95):4.0f}')
        print(mode, '面', int(st) + 1, ' '.join(row))
