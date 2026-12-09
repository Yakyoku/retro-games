// 手応えの点検 3D 版（自動）。3D のページで繰り返しの描画を止め、ここで scene.render を同じ dt で呼ぶ。three の状態は丸ごと写せないので、
// 同じページを 2 つ開いて繰り返しを止め、同じ手順（面を始める → 6 フレーム → 片方だけイベント → 4＋4 フレーム）で動かして同じフレームどうしを比べる。
// Math.random は種つきに差し替える。基準: 変わった画素が 0.15% 以上かつ、3 つ目のイベントなしのページとの差（雑音）の 3 倍以上。
// 結果 docs/feedback-audit-3d.json と docs/feedback-audit-3d.png。使い方（作品フォルダで）: VARIANT=all node tools/build.js && node tools/feedback-audit-3d.mjs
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
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 640, height: 400 } });
await ctx.route('https://tg.test/**', (r) => {
  let f = join(dist, decodeURIComponent(new URL(r.request().url()).pathname));
  if (existsSync(f) && statSync(f).isDirectory()) f = join(f, 'index.html');
  if (!existsSync(f)) return r.fulfill({ status: 404, body: '' });
  r.fulfill({ status: 200, body: readFileSync(f), headers: { 'content-type': MIME[extname(f)] || 'application/octet-stream' } });
});
const errs = [];
const open = async () => {
  const pg = await ctx.newPage();
  pg.on('pageerror', (e) => errs.push('例外: ' + e.message)); pg.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  await pg.goto('https://tg.test/experiments/02-vr/'); await pg.waitForTimeout(4000);
  await pg.evaluate(() => { window.__app.frame = () => {}; }); // 繰り返しを止める（ゲームも描画も進まない。ここで呼ぶ分だけ進む）
  return pg;
};
const P = await open(), Q = await open(), N = await open(); // P はイベントなし、Q はイベントあり、N はもう 1 つのイベントなし（その回の雑音）。同じ手順で動かし、同じフレームどうしを比べる
const page = P;
// 1 ページ分の手順。ev が null ならイベントを入れない
const run = (pg, type, st, src, withEv) => pg.evaluate(({ st, src, withEv }) => {
  const app = window.__app, r = window.__r3, R = window.__renderer, gl = R.getContext();
  let seed = 7; const rnd0 = Math.random; Math.random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  app.startGame('normal', 'arcade', st); const g = app.game;
  g.phase = 'play'; // 面の帯の間ではなく遊ぶ画面の姿で比べる
  const W = gl.drawingBufferWidth, H = gl.drawingBufferHeight;
  const frames = (n) => { for (let i = 0; i < n; i++) r.render(g, 1, 0.12); const b = new Uint8Array(W * H * 4); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, b); let t = ''; for (let i = 0; i < b.length; i += 0x8000) t += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); return btoa(t); }; // 画素は base64 で渡す（配列のままだと遅い）
  r.t = 0; r.parts.i = 0; // 時刻と粒の書き込み位置を 2 ページでそろえる
  frames(26); // 面の作り直しと、前のイベントの演出（ポップは最長 3.4 秒）が消えるまで
  const ev = (0, eval)('(' + src + ')')(g);
  if (!ev) { Math.random = rnd0; return { skip: true }; }
  if (withEv) r.onEvents([ev], g);
  const p = frames(4), q = frames(4); // 0.48 秒・0.96 秒
  Math.random = rnd0;
  return { W, H, p, q };
}, { st, src, withEv }).then((o) => (o.skip ? o : { ...o, p: Buffer.from(o.p, 'base64'), q: Buffer.from(o.q, 'base64') }));
const diff = (p, q, mark) => { let n = 0; for (let i = 0; i < p.length; i += 4) { const d = Math.abs(p[i] - q[i]) + Math.abs(p[i + 1] - q[i + 1]) + Math.abs(p[i + 2] - q[i + 2]); if (d > 48) { n++; if (mark) { mark[i] = 255; mark[i + 1] = 60; mark[i + 2] = 60; } } } return n; };
const out = []; const thumbs = [];
// 雑音: 2 ページともイベントなしで同じ手順
for (const [type, st, make] of CASES) {
  const src = make.toString();
  const [a, b, n] = await Promise.all([run(P, type, st, src, false), run(Q, type, st, src, true), run(N, type, st, src, false)]);
  if (a.skip) { out.push({ type, skip: 'この面に必要なものが無い' }); console.log(type, '対象外'); continue; }
  const c0 = diff(a.p, b.p), c1 = diff(a.q, b.q), late = c1 > c0, e = late ? b.q : b.p, base = late ? a.q : a.p;
  const m = Array.from(e, (v, i) => (i % 4 === 3 ? 255 : Math.round(v * 0.35))); diff(base, e, m);
  const thumb = await page.evaluate(({ m, W, H, type }) => {
    const tmp = document.createElement('canvas'); tmp.width = W; tmp.height = H; tmp.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(m), W, H), 0, 0);
    const c2 = document.createElement('canvas'); c2.width = 320; c2.height = Math.round(320 * H / W); const x2 = c2.getContext('2d');
    x2.translate(0, c2.height); x2.scale(1, -1); x2.drawImage(tmp, 0, 0, c2.width, c2.height); x2.setTransform(1, 0, 0, 1, 0, 0); // readPixels は下から上
    x2.fillStyle = '#fff'; x2.font = 'bold 22px sans-serif'; x2.fillText(type, 8, 26); return c2.toDataURL('image/png');
  }, { m, W: b.W, H: b.H, type });
  const noise = late ? diff(a.q, n.q) : diff(a.p, n.p); // ばね・まばたきなど、前の回までの違いが残る分
  const changed = Math.max(c0, c1), rate = changed / (b.W * b.H), ok = rate >= 0.0015 && changed >= noise * 3;
  out.push({ type, stage: st + 1, changed, noise, rate: +(rate * 100).toFixed(3), at: late ? 0.96 : 0.48, ok });
  thumbs.push(thumb);
  console.log(type, ok ? 'OK' : 'NG', `${(rate * 100).toFixed(2)}%`, '雑音', noise);
}
const sheet = await page.evaluate(async (list) => {
  const imgs = await Promise.all(list.map((u) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.src = u; })));
  const cols = 5, w = imgs[0].width, h = imgs[0].height, c = document.createElement('canvas');
  c.width = cols * w; c.height = Math.ceil(imgs.length / cols) * h; const x = c.getContext('2d');
  imgs.forEach((im, i) => x.drawImage(im, (i % cols) * w, Math.floor(i / cols) * h)); return c.toDataURL('image/png');
}, thumbs);
writeFileSync(join(here, 'docs/feedback-audit-3d.png'), Buffer.from(sheet.split(',')[1], 'base64'));
await browser.close();
const issues = out.filter((o) => o.ok === false);
writeFileSync(join(here, 'docs/feedback-audit-3d.json'), JSON.stringify({ at: new Date().toISOString(), issues: issues.length, errors: [...new Set(errs)], elsewhere: ELSEWHERE, cases: out }, null, 1) + '\n');
console.log(`イベント ${out.length}・見えない反応 ${issues.length} 件・エラー ${errs.length}`);
for (const o of issues) console.log(' ', o.type, o.rate + '%');
for (const e of [...new Set(errs)].slice(0, 5)) console.log(' ', e);
