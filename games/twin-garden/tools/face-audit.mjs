// 表情の見分けやすさの点検（自動）。2D の drawRed / drawBlue で表情 8 種を、遊ぶ画面と同じ大きさ（スマホ 375×667 で
// 1 単位約 15px、PC 1280×800 で約 37px）で 1 体ずつ芝の色の上に描き、体のまわり（横 ±0.8・上 1.65・下 0.75 単位）で明るさが 0.2 以上違う画素の数で表情どうしを比べる。
// 区別のつかない組（画素の数が LIMIT 未満）を見つける。結果 docs/face-audit.json と、一覧 docs/face-audit-15px.png（4 倍）・face-audit-37px.png（2 倍）。
// 使い方（作品フォルダで）: VARIANT=all node tools/build.js && node tools/face-audit.mjs
import { readFileSync, existsSync, statSync, writeFileSync } from 'node:fs';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = join(dirname(fileURLToPath(import.meta.url)), '..');
const { chromium } = await import(process.env.PLAYWRIGHT || '/opt/node-tools/node_modules/playwright/index.mjs');
const dist = join(here, 'dist');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json' };
export const LIMIT = { 15: 6, 37: 40 }; // 違う画素の数の下限。15px は顔が約 10px 四方しかないので、跳ね・回りなどの動きと合わせて見分ける前提の最低限
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 640, height: 420 } });
await ctx.route('https://tg.test/**', (r) => {
  let f = join(dist, decodeURIComponent(new URL(r.request().url()).pathname));
  if (existsSync(f) && statSync(f).isDirectory()) f = join(f, 'index.html');
  if (!existsSync(f)) return r.fulfill({ status: 404, body: '' });
  r.fulfill({ status: 200, body: readFileSync(f), headers: { 'content-type': MIME[extname(f)] || 'application/octet-stream' } });
});
const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
await page.goto('https://tg.test/experiments/01-2d/'); await page.waitForTimeout(1500);
const res = await page.evaluate(async ({ LIMIT }) => {
  const { yawnK } = await import('/shared/anim/idle.js');
  // あくびの顔は待った秒数で決まる（yawnK）。いちばん口が開く時刻を形ごとに探す（アカネ 種 11・ソラ 種 29）
  const yawnAt = (seed) => { let bt = 7, bk = -1; for (let t = 6; t < 14; t += 0.02) { const k = yawnK(t, seed); if (k > bk) { bk = k; bt = t; } } return bt; };
  const r = window.__r2d, FACES = ['normal', 'happy', 'hurt', 'scared', 'grumpy', 'phew', 'puzzled', 'yawn'];
  const label = { normal: 'ふだん', happy: 'よろこぶ', hurt: 'ミス', scared: 'こわい', grumpy: 'むっ', phew: 'ほっと', puzzled: 'こまる', yawn: 'あくび' };
  const draw = (fn, f, P) => {
    const B = Math.round(P * 1.6), BH = Math.round(P * 2.4), c = document.createElement('canvas'); c.width = B; c.height = BH; const x = c.getContext('2d');
    x.fillStyle = '#5c9a4a'; x.fillRect(0, 0, B, BH);
    // 頭の上の「？」や星が入るよう上を広く
    x.save(); x.translate(B / 2, BH - P * 0.75); x.scale(P, P);
    r.mood.phew = f === 'phew' ? 0.55 : 0; r.mood.puzzle = f === 'puzzled' ? 1.2 : 0;
    r._threat = f === 'scared' || f === 'grumpy' ? { x: 1, y: 0 } : null; r._idle = f === 'yawn' ? 'yawn' : null; r.idleT = f === 'yawn' ? yawnAt(fn === 'drawRed' ? 11 : 29) : 0; r._partner = { x: fn === 'drawBlue' ? -2 : 2, y: 0 }; r._hurtP = null;
    const ff = f === 'yawn' ? 'normal' : f;
    r.faceSt = {}; // 表情の重ね合わせ（0.15 秒）を使わず、その顔だけを描く（motion-audit の一覧と同じ）
    r[fn](x, { x: 0, y: 0 }, { x: 0, y: 0, px: 0, py: 0 }, 1.1, false, false, ff);
    x.restore();
    return c;
  };
  const lum = (c) => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, L = new Float32Array(d.length / 4); for (let i = 0; i < L.length; i++) L[i] = (0.2126 * d[i * 4] + 0.7152 * d[i * 4 + 1] + 0.0722 * d[i * 4 + 2]) / 255; return L; };
  const out = { sizes: {}, pairs: [] };
  const sheets = {};
  for (const P of [15, 37]) {
    out.sizes[P] = {};
    for (const fn of ['drawRed', 'drawBlue']) {
      const cs = FACES.map((f) => draw(fn, f, P)), Ls = cs.map(lum);
      {
        const Z = P === 15 ? 4 : 2;
        if (!sheets[P]) { const sh = document.createElement('canvas'); sh.width = cs[0].width * FACES.length * Z; sh.height = cs[0].height * 2 * Z + 40; const sx = sh.getContext('2d'); sx.fillStyle = '#20301c'; sx.fillRect(0, 0, sh.width, sh.height); sheets[P] = sh; }
        const sheet = sheets[P];
        const sx = sheet.getContext('2d'); sx.imageSmoothingEnabled = false; const row = fn === 'drawRed' ? 0 : 1;
        cs.forEach((c, i) => sx.drawImage(c, i * c.width * Z, row * c.height * Z, c.width * Z, c.height * Z));
        if (row) { sx.fillStyle = '#fff'; sx.font = 'bold 18px system-ui, sans-serif'; sx.textAlign = 'center'; FACES.forEach((f, i) => sx.fillText(label[f], (i + 0.5) * cs[0].width * Z, sheet.height - 12)); }
      }
      for (let i = 0; i < FACES.length; i++) for (let j = i + 1; j < FACES.length; j++) {
        // 明るさが 0.2 以上違う画素の数（目に見える違いは「何画素ちがうか」で決まるので、平均ではなく数で見る）
        let s = 0, n = 0; for (let k = 0; k < Ls[i].length; k++) { const d = Math.abs(Ls[i][k] - Ls[j][k]); s += d; if (d >= 0.2) n++; }
        out.pairs.push({ px: P, who: fn === 'drawRed' ? 'アカネ' : 'ソラ', a: FACES[i], b: FACES[j], diff: +(s / Ls[i].length).toFixed(4), changed: n });
      }
    }
  }
  r._threat = null; r._idle = null; r.mood.phew = 0; r.mood.puzzle = 0; r.idleT = 0; r.faceSt = {};
  out.sheets = Object.fromEntries(Object.entries(sheets).map(([k, v]) => [k, v.toDataURL('image/png')]));
  return out;
}, { LIMIT });
await browser.close();
for (const [P, u] of Object.entries(res.sheets)) writeFileSync(join(here, `docs/face-audit-${P}px.png`), Buffer.from(u.split(',')[1], 'base64'));
const issues = res.pairs.filter((p) => p.changed < LIMIT[p.px]).map((p) => `${p.px}px ${p.who}: ${p.a} と ${p.b} が ${p.changed} 画素`);
const sorted = [...res.pairs].sort((a, b) => a.changed - b.changed);
writeFileSync(join(here, 'docs/face-audit.json'), JSON.stringify({ at: new Date().toISOString(), limit: LIMIT, issues, errs, closest: sorted.slice(0, 12), pairs: res.pairs }, null, 1) + '\n');
console.log(`組 ${res.pairs.length}・問題 ${issues.length} 件・エラー ${errs.length}`);
for (const p of sorted.slice(0, 12)) console.log(' ', p.px, p.who, p.a, p.b, p.diff, p.changed);
