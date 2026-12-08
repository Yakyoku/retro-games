// AEGIS RELAY — 敵弾が背景から浮いて見えるかを、8 エリアすべてで測る（2D 版・サーバーは立てない。Playwright が要る）
// 使い方: node tools/contrast.js
// やり方: 各エリアで敵弾が 4 発以上出たところで一時停止（ポーズの幕は隠す）して画面を撮り、
//   弾ごとに「弾のいちばん明るい所」と「弾のまわり（半径 2.5〜4 倍の輪）の明るさの中央値」の明るさの比（WCAG の式）を出す。
// あわせて、弾のふちの色とまわりの色の差（Lab の ΔE）も出す。明るさが十分でも色が似ていると紛らわしいため。
// 1 エリアで SHOTS 枚（少し進めてから）撮り、全部の弾をまとめる（101 回目。1 枚だと揺れが大きかった）。
// 見るもの: エリアごとの最小値と中央値。どれかが LIMITS を下回るエリアがあれば NG。
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2', '.png': 'image/png', '.txt': 'text/plain' };
export const SHOTS = 3; // 1 エリアで撮る枚数
export const LIMITS = { min: 3, median: 6, deMedian: 68 }; // 明るさの比: 弾 1 発ずつ最小 3 倍・エリアの中央値 6 倍／色の差（ΔE）: エリアの中央値 68（94 回目より前の明るい紫の脈では、エリア 7 で 64〜66 になることが多いが、弾の位置しだいで 68 を超える回もあり、毎回は見分けられない。1 発ずつの最小は爆発に重なると大きく下がるので基準にしない）

export async function measure(areas = [0, 1, 2, 3, 4, 5, 6, 7]) {
  let chromium; try { ({ chromium } = require('playwright')); } catch { throw new Error('Playwright が見つかりません（この計測はブラウザを使います）'); }
  const dist = fs.mkdtempSync(path.join(os.tmpdir(), 'aegis-contrast-'));
  execFileSync(process.execPath, [path.join(here, 'build.js')], { env: { ...process.env, AEGIS_DIST: dist, VARIANT: '2d' }, stdio: 'ignore' });
  const b = await chromium.launch();
  try {
    const ctx = await b.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
    await ctx.route('https://aegis.test/**', (r) => { let p = decodeURIComponent(new URL(r.request().url()).pathname); if (p.endsWith('/')) p += 'index.html'; const f = path.join(dist, p); if (!fs.existsSync(f)) return r.fulfill({ status: 404, body: 'nf' }); r.fulfill({ status: 200, body: fs.readFileSync(f), headers: { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' } }); });
    const p = await ctx.newPage(); const errors = []; p.on('pageerror', (e) => errors.push(e.message));
    const out = [];
    for (const area of areas) {
      await p.goto(`https://aegis.test/play2d/?debug=1&inv&area=${area}`, { timeout: 60000 }); await p.waitForTimeout(2500);
      await p.evaluate(() => { window.__app.select(0); });
      let ok = false; for (let i = 0; i < 80 && !ok; i++) { await p.waitForTimeout(400); ok = await p.evaluate(() => { const g = window.__app.game; return !!g && g.bullets.filter((b) => b.y > 30 && b.y < 290 && b.x > 10 && b.x < 230).length >= 4; }); }
      if (!ok) { out.push({ area, n: 0 }); continue; }
      /* 101 回目: 1 枚だけだと、弾が爆発に重なった瞬間などで ΔE が 64〜76 と揺れた → 1 エリア SHOTS 枚撮って全部の弾をまとめて中央値を出す */
      const res = { ratios: [], des: [] };
      for (let shot = 0; shot < SHOTS; shot++) {
        if (shot) { await p.evaluate(() => window.__app.resume()); let ok2 = false; await p.waitForTimeout(900); for (let i = 0; i < 40 && !ok2; i++) { await p.waitForTimeout(250); ok2 = await p.evaluate(() => { const g = window.__app.game; return !!g && g.bullets.filter((b) => b.y > 30 && b.y < 290 && b.x > 10 && b.x < 230).length >= 4; }); } if (!ok2) break; }
        const shots = await p.evaluate(() => { window.__app.pause('measure'); for (const s of ['.menu', '.dim', '.banner', '.say']) { const el = document.querySelector(s); if (el) el.style.visibility = 'hidden'; } const L = window.__ui.layout, u = L.fw / 240; return { L: { fx: L.fx, fy: L.fy, u }, b: window.__app.game.bullets.filter((b) => b.y > 30 && b.y < 290 && b.x > 10 && b.x < 230).map((b) => ({ x: b.x, y: b.y, px: b.px, py: b.py, r: b.r })) }; });
        await p.waitForTimeout(250);
        const png = (await p.screenshot()).toString('base64');
        const res1 = await p.evaluate(async ({ png, shots }) => {
          const img = new Image(); img.src = 'data:image/png;base64,' + png; await img.decode();
          const cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height; const c = cv.getContext('2d'); c.drawImage(img, 0, 0); const d = c.getImageData(0, 0, cv.width, cv.height).data;
          const lum = (i) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(d[i]) + 0.7152 * f(d[i + 1]) + 0.0722 * f(d[i + 2]); };
          const at = (x, y) => { x = Math.round(x); y = Math.round(y); if (x < 0 || y < 0 || x >= cv.width || y >= cv.height) return null; return lum((y * cv.width + x) * 4); };
          const lab = (i) => { const f = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; const r = f(d[i]), g = f(d[i + 1]), b = f(d[i + 2]);
            const X = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047, Y = 0.2126 * r + 0.7152 * g + 0.0722 * b, Z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883, t = (v) => (v > 0.008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116);
            return [116 * t(Y) - 16, 500 * (t(X) - t(Y)), 200 * (t(Y) - t(Z))]; };
          const labAt = (x, y) => { x = Math.round(x); y = Math.round(y); if (x < 0 || y < 0 || x >= cv.width || y >= cv.height) return null; return lab((y * cv.width + x) * 4); };
          const med = (arr, k) => { const v = arr.map((q) => q[k]).sort((a, b) => a - b); return v[v.length >> 1] ?? 0; };
          const { L } = shots, ratios = [], des = [];
          for (const b of shots.b) {
            const cx = L.fx + ((b.x + b.px) / 2) * L.u, cy = L.fy + ((b.y + b.py) / 2) * L.u, r = Math.max(3, b.r * L.u), mv = Math.hypot(b.x - b.px, b.y - b.py) * L.u;
            let top = 0; for (let dy = -r - mv; dy <= r + mv; dy++) for (let dx = -r - mv; dx <= r + mv; dx++) { const v = at(cx + dx, cy + dy); if (v != null && v > top) top = v; }
            const ring = []; for (let k = 0; k < 64; k++) { const a = (k / 64) * Math.PI * 2; for (const rr of [2.5, 3.2, 4]) { const v = at(cx + Math.cos(a) * r * rr, cy + Math.sin(a) * r * rr); if (v != null) ring.push(v); } }
            ring.sort((x, y) => x - y); const bg = ring[ring.length >> 1] ?? 0; ratios.push(Math.round(((top + 0.05) / (bg + 0.05)) * 10) / 10);
            /* 色の差: 弾のふち（桃色の部分。半径 0.6〜1.1 倍）の色と、まわりの輪の色の中央値の差（Lab の ΔE）。明るさが十分でも色が似ていると紛らわしい */
            const rim = [], bgc = []; for (let k = 0; k < 48; k++) { const a = (k / 48) * Math.PI * 2; for (const rr of [0.6, 0.85, 1.1]) { const v = labAt(cx + Math.cos(a) * r * rr, cy + Math.sin(a) * r * rr); if (v) rim.push(v); } for (const rr of [2.5, 3.2, 4]) { const v = labAt(cx + Math.cos(a) * r * rr, cy + Math.sin(a) * r * rr); if (v) bgc.push(v); } }
            const A = [0, 1, 2].map((k) => med(rim, k)), B = [0, 1, 2].map((k) => med(bgc, k)); des.push(Math.round(Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2])));
          }
          return { ratios, des };
        }, { png, shots });
        res.ratios.push(...res1.ratios); res.des.push(...res1.des);
      }
      const R = res.ratios.sort((x, y) => x - y), E = res.des.sort((x, y) => x - y);
      out.push({ area, n: R.length, min: R[0], median: R[R.length >> 1], deMin: E[0], deMedian: E[E.length >> 1] });
    }
    const ok = !errors.length && out.every((a) => a.n > 0 && a.min >= LIMITS.min && a.median >= LIMITS.median && a.deMedian >= LIMITS.deMedian);
    return { areas: out, errors, ok };
  } finally { await b.close(); fs.rmSync(dist, { recursive: true, force: true }); }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const r = await measure(process.argv[2] ? process.argv[2].split(',').map(Number) : undefined);
  for (const a of r.areas) console.log(a.n ? `エリア ${a.area + 1}: 弾 ${a.n} 発／明るさの比 最小 ${a.min} 倍・中央値 ${a.median} 倍／色の差 ΔE 最小 ${a.deMin}・中央値 ${a.deMedian}` : `エリア ${a.area + 1}: 敵弾が 4 発そろわなかった（測れず）`);
  console.log(`基準: 明るさの比 最小 ${LIMITS.min} 倍以上・中央値 ${LIMITS.median} 倍以上／色の差 ΔE 中央値 ${LIMITS.deMedian} 以上`);
  if (r.errors.length) console.log('エラー: ' + r.errors.join(' / '));
  console.log(r.ok ? 'OK' : 'NG'); process.exit(r.ok ? 0 : 1);
}
