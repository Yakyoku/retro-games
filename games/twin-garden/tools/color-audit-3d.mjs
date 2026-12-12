// 色の見分けやすさの自動点検（3D 版）: 3 テーマの面を卓上の既定の視点で描き、撮影した画素から
// 自機・敵・キノコの子・杭・地面の代表色（物の 3D の中心を画面に写した点のまわりの中央値）を取り、
// ふつう・1 型・2 型・3 型の色覚（Machado 2009）で CIELAB の色差を測る（color-math.mjs）。自機は縁（体のまわりの帯の明るいほう 15%。縁どりの位置は視点で変わるので広めの帯から拾う）も測る。
// 結果 docs/color-audit-3d.json。使い方（作品フォルダで）: VARIANT=all node tools/build.js && node tools/color-audit-3d.mjs
import { readFileSync, existsSync, statSync, writeFileSync } from 'node:fs';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { lab, dE, hex } from './color-math.mjs';
const here = join(dirname(fileURLToPath(import.meta.url)), '..');
const { chromium } = await import(process.env.PLAYWRIGHT || '/opt/node-tools/node_modules/playwright/index.mjs');
const dist = join(here, 'dist');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };

// 1 回の処理の中で「描く → 画素を読む → 物の 3D の中心を同じカメラで画面に写す」をまとめて行う
// （撮影は時間がかかり、そのあいだにカメラが動くと位置がずれるため）
function snap() {
  const r3 = window.__r3, R = window.__renderer, V = r3.camera.position.constructor, cam = r3.camera;
  cam.updateMatrixWorld(true); R.render(r3.scene, cam);
  const gl = R.getContext(), W = gl.drawingBufferWidth, H = gl.drawingBufferHeight, buf = new Uint8Array(W * H * 4);
  gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, buf); // 下から上の並び
  const scr = (v) => { const q = v.clone().project(cam); return [(q.x + 1) / 2 * W, (1 - q.y) / 2 * H]; };
  const center = (o) => { o.updateMatrixWorld(true); const acc = new V(); let n = 0, rad = 0; o.traverse((m) => { if (!m.isMesh || !m.visible || !m.geometry) return; if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere(); const bs = m.geometry.boundingSphere; const w = bs.center.clone().applyMatrix4(m.matrixWorld); const sc = m.matrixWorld.getMaxScaleOnAxis() * bs.radius; acc.add(w.multiplyScalar(sc)); n += sc; rad = Math.max(rad, sc); }); if (!n) return null; acc.divideScalar(n); const [x, y] = scr(acc); const [x2] = scr(acc.clone().add(new V(rad * 0.35, 0, 0))); return { x, y, r: Math.max(2, Math.abs(x2 - x)) }; };
  const spots = { red: [center(r3.red)], blue: [center(r3.blue)], enemy: r3.enemies.filter((o) => o.visible).map(center), mush: r3.mush.filter((o) => o.visible).slice(0, 10).map(center), peg: r3.pegs.map(center), bg: [] };
  const g = window.__app.game, things = [g.red, g.blue, ...g.enemies, ...g.mush, ...g.pegs, ...(g.plants || [])];
  for (let y = 1.5; y < 17; y += 2.2) for (let x = 1.5; x < 23; x += 2.7) if (things.every((q) => Math.hypot(q.x - x, q.y - y) > 1.8)) { const w = r3.garden.localToWorld(new V(x - 12, 0.01, y - 9)); const [sx, sy] = scr(w); spots.bg.push({ x: sx, y: sy, r: 6 * W / R.domElement.clientWidth }); }
  for (const k in spots) spots[k] = spots[k].filter(Boolean);
  const take = (sp, r0, r1, top, dark) => { const px = [];
    for (let y = Math.round(sp.y - r1); y <= sp.y + r1; y++) for (let x = Math.round(sp.x - r1); x <= sp.x + r1; x++) { const q = (x - sp.x) ** 2 + (y - sp.y) ** 2; if (q > r1 * r1 || q < r0 * r0 || x < 0 || y < 0 || x >= W || y >= H) continue; const i = ((H - 1 - y) * W + x) * 4; px.push([buf[i], buf[i + 1], buf[i + 2]]); }
    if (!px.length) return null;
    if (dark) px.sort((a, b) => a[0] + a[1] + a[2] - b[0] - b[1] - b[2]);
    const use = dark ? px.slice(0, Math.max(1, Math.round(px.length * 0.15))) : top ? px.sort((a, b) => b[0] + b[1] + b[2] - a[0] - a[1] - a[2]).slice(0, Math.max(1, Math.round(px.length * 0.15))) : px;
    return [0, 1, 2].map((k) => use.map((p) => p[k]).sort((u, v) => u - v)[use.length >> 1]); };
  const out = {};
  for (const k in spots) out[k] = spots[k].map((sp) => take(sp, 0, sp.r)).filter(Boolean);
  // キノコの子のかさの色: かさの上（高さ 0.35）の半径 0.14〜0.26 の帯（真ん中の白い斑点と縁を避ける）。
  // 部品の外接球から中心を出すやり方は、部品を結合すると（改善 160）中心と半径がずれて斑点を拾ったため
  out.mush = r3.mush.filter((o) => o.visible).slice(0, 10).map((o) => { o.updateMatrixWorld(true); const [x, y] = scr(o.localToWorld(new V(0, 0.35, 0))), [xi] = scr(o.localToWorld(new V(0.14, 0.35, 0))), [xo] = scr(o.localToWorld(new V(0.26, 0.35, 0))); return take({ x, y }, Math.abs(xi - x), Math.max(Math.abs(xo - x), 2)); }).filter(Boolean);
  // 自機の明るい縁どり（shell、体の 1.14〜1.16 倍）: 体のメッシュの外接球を写した円の 1.0〜1.15 倍の帯の明るいほう 15%。
  // 前は中心から決めた半径の 1.8〜3.6 倍の輪で、芝の明るいところを拾って値が回ごとに 5〜20 と揺れた
  const rimOf = (o) => { let m = null; o.traverse((q) => { if (!m && q.isMesh && q.material && q.material.side !== 1 && q.geometry && q.parent && q.parent.parent === o) m = q; }); if (!m) return null; m.updateMatrixWorld(true); if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere(); const bs = m.geometry.boundingSphere, c = bs.center.clone().applyMatrix4(m.matrixWorld), R = bs.radius * m.matrixWorld.getMaxScaleOnAxis(); const [x, y] = scr(c), [x2] = scr(c.clone().add(new V(R, 0, 0))); const r = Math.abs(x2 - x); return take({ x, y }, r * 1.0, Math.max(r * 1.15, r + 2), true); };
  out.redEdge = [rimOf(r3.red)].filter(Boolean); out.blueEdge = [rimOf(r3.blue)].filter(Boolean);
  // 杭の根もとの濃い輪: 根もと（高さ 0）を写した点のまわり、輪の内径〜外径（0.27〜0.46）の帯の暗いほう 15%
  out.pegEdge = r3.pegs.map((o) => { const b = o.localToWorld(new V(0, 0.02, 0)), [x, y] = scr(b), [xi] = scr(o.localToWorld(new V(0.3, 0.02, 0))), [xo] = scr(o.localToWorld(new V(0.46, 0.02, 0))); return take({ x, y }, Math.abs(xi - x), Math.abs(xo - x), false, true); }).filter(Boolean);
  // キノコの子のかさの縁: かさの高さ（0.33）で半径 0.29〜0.40 の帯の暗いほう 15%（月夜は縁が明るいので明るいほう 15%）
  const moon = window.__app.game.def.theme === 'moon';
  out.mushEdge = r3.mush.filter((o) => o.visible).slice(0, 10).map((o) => { const b = o.localToWorld(new V(0, 0.33, 0)), [x, y] = scr(b), [xi] = scr(o.localToWorld(new V(0.29, 0.33, 0))), [xo] = scr(o.localToWorld(new V(0.40, 0.33, 0))); return take({ x, y }, Math.abs(xi - x), Math.abs(xo - x), moon, !moon); }).filter(Boolean);
  // イガ火の芯の黄色い縁: 芯の中心（高さ 0.45）で半径 0.27〜0.33 の帯の明るいほう 15%
  out.burr = r3.enemies.filter((o) => o.visible && o.userData.spikes).map(center).filter(Boolean).map((sp) => take(sp, 0, sp.r)).filter(Boolean);
  out.beetle = r3.enemies.filter((o) => o.visible && !o.userData.spikes).map(center).filter(Boolean).map((sp) => take(sp, 0, sp.r)).filter(Boolean);
  out.burrEdge = r3.enemies.filter((o) => o.visible && o.userData.spikes).map((o) => { const [x, y] = scr(o.localToWorld(new V(0, 0.45, 0))), [xi] = scr(o.localToWorld(new V(0.27, 0.45, 0))), [xo] = scr(o.localToWorld(new V(0.33, 0.45, 0))); return take({ x, y }, Math.abs(xi - x), Math.max(Math.abs(xo - x), 2), true); }).filter(Boolean);
  return out;
}

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
await ctx.route('https://tg.test/**', (r) => {
  let f = join(dist, decodeURIComponent(new URL(r.request().url()).pathname));
  if (existsSync(f) && statSync(f).isDirectory()) f = join(f, 'index.html');
  if (!existsSync(f)) return r.fulfill({ status: 404, body: '' });
  r.fulfill({ status: 200, body: readFileSync(f), headers: { 'content-type': MIME[extname(f)] || 'application/octet-stream' } });
});
const page = await ctx.newPage();
await page.goto('https://tg.test/experiments/02-vr/'); await page.waitForTimeout(3000);
const PAIRS = [['enemy', 'mush', '敵とキノコの子'], ['enemy', 'bg', '敵と地面'], ['mush', 'bg', 'キノコの子と地面'], ['red', 'blue', '赤と青'], ['peg', 'bg', '杭と地面'], ['red', 'bg', '赤と地面'], ['blue', 'bg', '青と地面'], ['redEdge', 'bg', '赤の縁と地面'], ['blueEdge', 'bg', '青の縁と地面'], ['pegEdge', 'bg', '杭の縁と地面'], ['mushEdge', 'bg', 'キノコの子の縁と地面'], ['burrEdge', 'bg', 'イガ火の縁と地面'], ['burrEdge', 'mush', 'イガ火の縁とキノコの子']];
// 見分けの組（本体と縁を合わせて見る）: [名前, 部品, 比べる相手]
const SEEN = [['見分け:赤と地面', ['red', 'redEdge'], 'bg'], ['見分け:青と地面', ['blue', 'blueEdge'], 'bg'], ['見分け:杭と地面', ['peg', 'pegEdge'], 'bg'], ['見分け:キノコの子と地面', ['mush', 'mushEdge'], 'bg'], ['見分け:トゲムシと地面', ['beetle'], 'bg'], ['見分け:イガ火と地面', ['burr', 'burrEdge'], 'bg'], ['見分け:トゲムシとキノコの子', ['beetle'], 'mush'], ['見分け:イガ火とキノコの子', ['burr', 'burrEdge'], 'mush']];
const report = [];
for (const [st, theme] of [[0, '春'], [4, '夕暮れ'], [8, '月夜']]) {
  await page.evaluate((st) => window.__app.startGame('normal', 'arcade', st), st); await page.waitForTimeout(3500);
  await page.evaluate(() => { window.__app.pause(); document.querySelectorAll('.menu,.banner,.panel').forEach((e) => { e.style.visibility = 'hidden'; }); });
  await page.waitForTimeout(1500);
  const s = await page.evaluate(`(${snap})()`);
  await page.evaluate(() => { document.querySelectorAll('.menu,.banner,.panel').forEach((e) => { e.style.visibility = ''; }); window.__app.resume(); });
  for (const sim of ['normal', 'P', 'D', 'T']) for (const [a, b, label] of PAIRS) {
    let min = Infinity, pk = null;
    for (const ca of s[a] || []) for (const cb of s[b] || []) { const d = dE(lab(ca, sim), lab(cb, sim)); if (d < min) { min = d; pk = [hex(ca), hex(cb)]; } }
    if (pk) report.push({ theme, stage: st + 1, sim, pair: label, minDE: +min.toFixed(1), colors: pk });
  }
  // 見分け（本体か縁のどちらかで）: 背景の色 1 つずつについて、本体と縁のうち差の大きいほう。その背景の中でいちばん近いもの
  for (const sim of ['normal', 'P', 'D', 'T']) for (const [label, parts, against] of SEEN) {
    const bgs = s[against] || []; if (!bgs.length || !parts.some((k) => (s[k] || []).length)) continue;
    let worst = Infinity;
    for (const cb of bgs) { const best = Math.max(...parts.map((k) => Math.min(...(s[k] || []).map((ca) => dE(lab(ca, sim), lab(cb, sim)))))); worst = Math.min(worst, best); }
    report.push({ theme, stage: st + 1, sim, pair: label, seen: true, minDE: +worst.toFixed(1) });
  }
}
await browser.close();
writeFileSync(join(here, 'docs/color-audit-3d.json'), JSON.stringify(report, null, 1) + '\n');
const SIM = { normal: 'ふつう', P: '1型', D: '2型', T: '3型' };
for (const th of ['春', '夕暮れ', '月夜']) {
  console.log(`── ${th}`);
  for (const [, , label] of PAIRS) { const rs = ['normal', 'P', 'D', 'T'].map((sm) => report.find((q) => q.theme === th && q.sim === sm && q.pair === label)); if (!rs[0]) continue; console.log('  ' + label.padEnd(9, '　') + ' ' + rs.map((r, i) => `${SIM[['normal', 'P', 'D', 'T'][i]]} ${String(r.minDE).padStart(5)}${r.minDE < 10 ? '⚠' : ' '}`).join('  ') + '  ' + rs[2].colors.join('/')); }
}
