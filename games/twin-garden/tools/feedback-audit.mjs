// 手応えの点検（自動）。2D のページで遊ぶ画面を止め、共通コアのイベントを 1 つずつ本物の描画（render2d の onEvents）に入れて、
// 同じ時刻・同じ状態から 0.48 秒・0.96 秒ぶん描いた絵（多く変わったほう）を「イベントなし」と画素で比べる。イベントで変わった画素が少なければ「見えない反応」。
// 静的な試験（tests/feedback.test.js）は文字列があるかだけを見るので、こちらは実際に絵が変わるかを見る。
// 比べ方: 描画の内部の時刻 t・演出の配列・表情を毎回同じ値に戻し、イベントなし 2 回の差（ばねなどの揺らぎ）を雑音とする。
// 基準: 変わった画素が盤の画素の 0.15% 以上、かつ雑音の 4 倍以上。結果 docs/feedback-audit.json と docs/feedback-audit.png（各イベントの差の絵）。
// 使い方（作品フォルダで）: VARIANT=all node tools/build.js && node tools/feedback-audit.mjs
import { readFileSync, existsSync, statSync, writeFileSync } from 'node:fs';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = join(dirname(fileURLToPath(import.meta.url)), '..');
const { chromium } = await import(process.env.PLAYWRIGHT || '/opt/node-tools/node_modules/playwright/index.mjs');
const dist = join(here, 'dist');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json' };
// 画面以外で反応するイベント（理由つき）。onEvents の外で扱う
const ELSEWHERE = {
  wrap: '杭の光（rope.anchors から描く）', unwrap: '杭の光が消える・はじかれる（rope.anchors から描く）', go: '始まりの帯（DOM）', stage: '面の帯（DOM）',
  bonusStart: 'ボーナスの帯（DOM）', grow: '植物の芽（plant.grow から描く）', danger: 'こわがりの顔（敵との距離から描く）', gem: 'HUD の宝のマーク（DOM）',
  gameover: 'ゲームオーバーの画面（DOM）', complete: '全面クリアの画面（DOM）',
};
// 面の番号（0 始まり）と、ゲームの状態からイベントを作る関数
const CASES = [
  ['capture', 0, (g) => { const m = g.mush.find((q) => q.alive); return { type: 'capture', items: [{ ...m, kind: 'mush' }], n: 1, poly: [{ x: m.x - 1, y: m.y - 1 }, { x: m.x + 1, y: m.y - 1 }, { x: m.x + 1, y: m.y + 1 }, { x: m.x - 1, y: m.y + 1 }], points: 100, mult: 1 }; }],
  ['chest', 0, (g) => ({ type: 'chest', x: 12, y: 9 })],
  ['hint', 0, () => ({ type: 'hint', poly: [{ x: 8, y: 6 }, { x: 16, y: 6 }, { x: 16, y: 12 }, { x: 8, y: 12 }], tooBig: false })],
  ['miss', 0, () => ({ type: 'miss', who: 'red', cause: 'line' })],
  ['power', 0, () => ({ type: 'power' })],
  ['plant', 0, () => ({ type: 'plant', id: 0, heal: 30 })],
  ['gemsOut', 0, (g) => (g.chest ? { type: 'gemsOut' } : null)],
  ['tangleHint', 0, () => ({ type: 'tangleHint', x: 12, y: 9, n: 3 })],
  ['untangle', 0, () => ({ type: 'untangle', x: 12, y: 9, n: 2 })],
  ['huddle', 0, () => ({ type: 'huddle', x: 12, y: 9, n: 3 })],
  ['corner', 0, () => ({ type: 'corner', x: 2, y: 2, n: 2 })],
  ['chain', 0, () => ({ type: 'chain', x: 12, y: 9, n: 2, extra: 40 })],
  ['freeze', 8, () => ({ type: 'freeze', id: 0 })],
  ['bloom', 8, () => ({ type: 'bloom', id: 0 })],
  ['unfreeze', 8, () => ({ type: 'unfreeze' })],
  ['powerEnd', 0, () => ({ type: 'powerEnd' })],
  ['hurry', 0, () => ({ type: 'hurry' })],
  ['spring', 3, () => ({ type: 'spring', id: 0 })],
  ['bonusHit', 0, () => ({ type: 'bonusHit', x: 12, y: 9, points: 500 })],
  ['bonusEnd', 0, () => ({ type: 'bonusEnd', great: true })],
  ['clear', 0, () => ({ type: 'clear' })],
];
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
await ctx.route('https://tg.test/**', (r) => {
  let f = join(dist, decodeURIComponent(new URL(r.request().url()).pathname));
  if (existsSync(f) && statSync(f).isDirectory()) f = join(f, 'index.html');
  if (!existsSync(f)) return r.fulfill({ status: 404, body: '' });
  r.fulfill({ status: 200, body: readFileSync(f), headers: { 'content-type': MIME[extname(f)] || 'application/octet-stream' } });
});
const page = await ctx.newPage(); const errs = [];
page.on('pageerror', (e) => errs.push('例外: ' + e.message)); page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
await page.goto('https://tg.test/experiments/01-2d/'); await page.waitForTimeout(2000);
await page.mouse.click(640, 400);
const out = []; const thumbs = [];
let stage = -1;
for (const [type, st, make] of CASES) {
  if (st !== stage) {
    await page.evaluate((s) => { window.__app.view.render = window.__keepRender || window.__app.view.render; window.__app.startGame('normal', 'arcade', s); }, st);
    await page.waitForTimeout(2600); // 面の帯が消えて遊ぶ画面になるまで
    stage = st;
  }
  const res = await page.evaluate(({ type, src }) => {
    const app = window.__app, r = window.__r2d, g = app.game;
    window.__keepRender = window.__keepRender || app.view.render;
    app.view.render = () => {}; // ページの繰り返しの描画を止め、ここでだけ描く
    const make = (0, eval)('(' + src + ')'); const ev = make(g);
    if (!ev) return { skip: 'この面に必要なものが無い' };
    // 描画の内部の状態（ばね・まばたき・演出の配列など）を丸ごと写し、毎回そこへ戻す（DOM・関数・ゲームそのものは除く）
    const snap = {};
    for (const k of Object.keys(r)) { const v = r[k]; if (v === g || v instanceof Node || v instanceof CanvasRenderingContext2D || typeof v === 'function') continue; try { snap[k] = structuredClone(v); } catch (_) { (window.__skipped = window.__skipped || new Set()).add(k); } }
    let seed = 1; const rnd0 = Math.random; Math.random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647); // 土ぼこりの乱数も毎回同じ並びに
    const skip = [...(window.__skipped || [])]; // 乱数の関数を持つ状態（まばたき・待機）は写せないので、毎回作り直させる
    const reset = () => { seed = 1; for (const k of Object.keys(snap)) r[k] = structuredClone(snap[k]); for (const k of skip) r[k] = undefined; };
    const grab = () => { const c = r.cv; return c.getContext('2d').getImageData(0, 0, c.width, c.height).data; };
    const draw = () => { for (let i = 0; i < 4; i++) r.render(g, 1, 0.12); const p = grab(); for (let i = 0; i < 4; i++) r.render(g, 1, 0.12); return [p, grab()]; }; // 0.48 秒と 0.96 秒
    reset(); const [a0, a1] = draw(); reset(); const [b0, b1] = draw(); reset(); r.onEvents([ev], g); const [e0, e1] = draw();
    const W = r.cv.width, H = r.cv.height;
    const diff = (p, q, mark) => { let n = 0; for (let i = 0; i < p.length; i += 4) { const d = Math.abs(p[i] - q[i]) + Math.abs(p[i + 1] - q[i + 1]) + Math.abs(p[i + 2] - q[i + 2]); if (d > 48) { n++; if (mark) { mark[i] = 255; mark[i + 1] = 60; mark[i + 2] = 60; mark[i + 3] = 255; } } } return n; };
    const noise = Math.max(diff(a0, b0), diff(a1, b1)); const late = diff(b1, e1) > diff(b0, e0); const b = late ? b1 : b0, e = late ? e1 : e0; // 変わった画素の多いほうの時点
    const m = new Uint8ClampedArray(e); for (let i = 0; i < m.length; i += 4) { m[i] = m[i] * 0.35; m[i + 1] = m[i + 1] * 0.35; m[i + 2] = m[i + 2] * 0.35; }
    const changed = diff(b, e, m);
    const c2 = document.createElement('canvas'); c2.width = 320; c2.height = Math.round(320 * H / W);
    const tmp = document.createElement('canvas'); tmp.width = W; tmp.height = H; tmp.getContext('2d').putImageData(new ImageData(m, W, H), 0, 0);
    const x2 = c2.getContext('2d'); x2.drawImage(tmp, 0, 0, c2.width, c2.height); x2.fillStyle = '#fff'; x2.font = 'bold 22px sans-serif'; x2.fillText(type, 8, 26);
    reset(); Math.random = rnd0; app.view.render = window.__keepRender;
    return { skipped: [...(window.__skipped || [])], noise, changed, total: W * H, thumb: c2.toDataURL('image/png') };
  }, { type, src: make.toString() });
  if (res.skip) { out.push({ type, skip: res.skip }); console.log(type, '対象外', res.skip); continue; }
  const rate = res.changed / res.total;
  const ok = rate >= 0.0015 && res.changed >= res.noise * 4;
  out.push({ type, stage: st + 1, changed: res.changed, noise: res.noise, rate: +(rate * 100).toFixed(3), ok });
  thumbs.push(res.thumb);
  console.log(type, ok ? 'OK' : 'NG', `${(rate * 100).toFixed(2)}%`, '雑音', res.noise, res.skipped.join(','));
}
// 差の絵を 1 枚に並べる
const sheet = await page.evaluate(async (list) => {
  const imgs = await Promise.all(list.map((u) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.src = u; })));
  const cols = 5, w = imgs[0].width, h = imgs[0].height, c = document.createElement('canvas');
  c.width = cols * w; c.height = Math.ceil(imgs.length / cols) * h; const x = c.getContext('2d');
  imgs.forEach((im, i) => x.drawImage(im, (i % cols) * w, Math.floor(i / cols) * h)); return c.toDataURL('image/png');
}, thumbs);
writeFileSync(join(here, 'docs/feedback-audit.png'), Buffer.from(sheet.split(',')[1], 'base64'));
await browser.close();
const issues = out.filter((o) => o.ok === false);
writeFileSync(join(here, 'docs/feedback-audit.json'), JSON.stringify({ at: new Date().toISOString(), issues: issues.length, errors: [...new Set(errs)], elsewhere: ELSEWHERE, cases: out }, null, 1) + '\n');
console.log(`イベント ${out.length}・見えない反応 ${issues.length} 件・エラー ${errs.length}`);
for (const o of issues) console.log(' ', o.type, o.rate + '%', '雑音', o.noise);
