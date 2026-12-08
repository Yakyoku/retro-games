// AEGIS RELAY — 敵弾が背景から浮いて見えるかを、8 エリアすべてで測る（2D 版・サーバーは立てない。Playwright が要る）
// 使い方: node tools/contrast.js
// やり方: 各エリアで敵弾が 4 発以上出たところで一時停止（ポーズの幕は隠す）して画面を撮り、
//   弾ごとに「弾のいちばん明るい所」と「弾のまわり（半径 2.5〜4 倍の輪）の明るさの中央値」の明るさの比（WCAG の式）を出す。
// 見るもの: エリアごとの最小値と中央値。最小値が LIMITS.min を下回るエリアがあれば NG。
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2', '.png': 'image/png', '.txt': 'text/plain' };
export const LIMITS = { min: 3, median: 6 }; // 弾 1 発ずつの最小 3 倍・エリアの中央値 6 倍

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
      const shots = await p.evaluate(() => { window.__app.pause('measure'); for (const s of ['.menu', '.dim', '.banner', '.say']) { const el = document.querySelector(s); if (el) el.style.visibility = 'hidden'; } const L = window.__ui.layout, u = L.fw / 240; return { L: { fx: L.fx, fy: L.fy, u }, b: window.__app.game.bullets.filter((b) => b.y > 30 && b.y < 290 && b.x > 10 && b.x < 230).map((b) => ({ x: b.x, y: b.y, px: b.px, py: b.py, r: b.r })) }; });
      await p.waitForTimeout(250);
      const png = (await p.screenshot()).toString('base64');
      const res = await p.evaluate(async ({ png, shots }) => {
        const img = new Image(); img.src = 'data:image/png;base64,' + png; await img.decode();
        const cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height; const c = cv.getContext('2d'); c.drawImage(img, 0, 0); const d = c.getImageData(0, 0, cv.width, cv.height).data;
        const lum = (i) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(d[i]) + 0.7152 * f(d[i + 1]) + 0.0722 * f(d[i + 2]); };
        const at = (x, y) => { x = Math.round(x); y = Math.round(y); if (x < 0 || y < 0 || x >= cv.width || y >= cv.height) return null; return lum((y * cv.width + x) * 4); };
        const { L } = shots, ratios = [];
        for (const b of shots.b) {
          const cx = L.fx + ((b.x + b.px) / 2) * L.u, cy = L.fy + ((b.y + b.py) / 2) * L.u, r = Math.max(3, b.r * L.u), mv = Math.hypot(b.x - b.px, b.y - b.py) * L.u;
          let top = 0; for (let dy = -r - mv; dy <= r + mv; dy++) for (let dx = -r - mv; dx <= r + mv; dx++) { const v = at(cx + dx, cy + dy); if (v != null && v > top) top = v; }
          const ring = []; for (let k = 0; k < 64; k++) { const a = (k / 64) * Math.PI * 2; for (const rr of [2.5, 3.2, 4]) { const v = at(cx + Math.cos(a) * r * rr, cy + Math.sin(a) * r * rr); if (v != null) ring.push(v); } }
          ring.sort((x, y) => x - y); const bg = ring[ring.length >> 1] ?? 0; ratios.push(Math.round(((top + 0.05) / (bg + 0.05)) * 10) / 10);
        }
        return ratios;
      }, { png, shots });
      res.sort((x, y) => x - y);
      out.push({ area, n: res.length, min: res[0], median: res[res.length >> 1] });
    }
    const ok = !errors.length && out.every((a) => a.n > 0 && a.min >= LIMITS.min && a.median >= LIMITS.median);
    return { areas: out, errors, ok };
  } finally { await b.close(); fs.rmSync(dist, { recursive: true, force: true }); }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const r = await measure(process.argv[2] ? process.argv[2].split(',').map(Number) : undefined);
  for (const a of r.areas) console.log(a.n ? `エリア ${a.area + 1}: 弾 ${a.n} 発／明るさの比 最小 ${a.min} 倍・中央値 ${a.median} 倍` : `エリア ${a.area + 1}: 敵弾が 4 発そろわなかった（測れず）`);
  console.log(`基準: 最小 ${LIMITS.min} 倍以上・中央値 ${LIMITS.median} 倍以上`);
  if (r.errors.length) console.log('エラー: ' + r.errors.join(' / '));
  console.log(r.ok ? 'OK' : 'NG'); process.exit(r.ok ? 0 : 1);
}
