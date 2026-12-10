#!/usr/bin/env node
// 122 回目: 敵の見分けやすさの計測。shared/cast/*.png（紹介の絵）を headless Chromium の canvas で読み、
// 形（48×48 に縮めた輪郭の重なり IoU）と色（彩度の高い画素の平均の色相）を組ごとに比べる。
// 形がよく似ていて（IoU ≥ 0.75）、しかも色も近い（色相の差 < 40°）組があれば NG。サーバーは立てない（data URL で読む）。
// つかいかた: node tools/cast.js
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs'; import path from 'node:path';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const { chromium } = createRequire(import.meta.url)('playwright');
const DIR = path.join(__dirname, '..', 'shared', 'cast');
const KINDS = ['scout', 'diver', 'gunner', 'lancer', 'slicer', 'spinner', 'twinM', 'weaver', 'core'];
const LIMIT = { iou: 0.75, hue: 40 }; // 179 回目: 不透明度のしきい値 60→110（177 回目の敵の外光〈不透明度 0.3〉を体の形・色に数えない） 195 回目: 形（外枠と重なり）は不透明度 230 超の画素だけで測る（半透明の外光・縁の線の太さで形の重なりが動かないように。色相は 110 のまま）

(async () => {
  const b = await chromium.launch(); const p = await b.newPage();
  const imgs = Object.fromEntries(KINDS.map((k) => [k, 'data:image/png;base64,' + fs.readFileSync(path.join(DIR, k + '.png')).toString('base64')]));
  const res = await p.evaluate(async (imgs) => {
    const out = {};
    for (const [k, src] of Object.entries(imgs)) {
      const im = new Image(); im.src = src; await im.decode();
      const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const x = c.getContext('2d'); x.drawImage(im, 0, 0);
      const d = x.getImageData(0, 0, c.width, c.height).data; let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1;
      for (let y = 0; y < c.height; y++) for (let i = 0; i < c.width; i++) if (d[(y * c.width + i) * 4 + 3] > 230) { x0 = Math.min(x0, i); x1 = Math.max(x1, i); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
      const s = document.createElement('canvas'); s.width = s.height = 48; const sx = s.getContext('2d'); sx.drawImage(c, x0, y0, x1 - x0 + 1, y1 - y0 + 1, 0, 0, 48, 48);
      const e = sx.getImageData(0, 0, 48, 48).data, mask = []; let hx = 0, hy = 0;
      for (let i = 0; i < 48 * 48; i++) {
        const r = e[i * 4] / 255, g = e[i * 4 + 1] / 255, bl = e[i * 4 + 2] / 255, a = e[i * 4 + 3]; mask.push(a > 230 ? 1 : 0);
        const mx = Math.max(r, g, bl), mn = Math.min(r, g, bl); if (a <= 110 || mx < 0.24 || (mx - mn) / mx < 0.35) continue;
        let h = mx === r ? ((g - bl) / (mx - mn)) % 6 : mx === g ? (bl - r) / (mx - mn) + 2 : (r - g) / (mx - mn) + 4; h *= Math.PI / 3; hx += Math.cos(h); hy += Math.sin(h);
      }
      out[k] = { mask, hue: ((Math.atan2(hy, hx) * 180 / Math.PI) + 360) % 360 };
    }
    return out;
  }, imgs);
  await b.close();
  const rows = []; let ng = 0;
  for (let i = 0; i < KINDS.length; i++) for (let j = i + 1; j < KINDS.length; j++) {
    const A = res[KINDS[i]], B = res[KINDS[j]]; let n = 0, u = 0;
    for (let q = 0; q < A.mask.length; q++) { n += A.mask[q] & B.mask[q]; u += A.mask[q] | B.mask[q]; }
    const iou = n / u, dh = Math.min(Math.abs(A.hue - B.hue), 360 - Math.abs(A.hue - B.hue)), bad = iou >= LIMIT.iou && dh < LIMIT.hue;
    if (bad) ng++; rows.push({ pair: KINDS[i] + '-' + KINDS[j], iou, dh, bad });
  }
  rows.sort((a, b) => b.iou - a.iou);
  for (const r of rows.slice(0, 10)) console.log(`${r.bad ? 'NG' : 'ok'} ${r.pair.padEnd(16)} 形の重なり ${r.iou.toFixed(2)}  色相の差 ${r.dh.toFixed(0)}°`);
  console.log(ng ? `[cast] NG ${ng} 組（形も色も似ている）` : `[cast] OK（形が似ている組は色で見分けられる）`);
  process.exit(ng ? 1 : 0);
})();
