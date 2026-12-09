// 表情の見分けやすさの点検（3D 版・自動）。3D のページ（画面の 3D、卓上の既定の視点）で 1 面を始めて止め、
// アカネ・ソラを 1 人ずつ盤の空いた場所に置いて scene.placeActor で表情 8 種にし（表情のつなぎが落ち着くまで 1/60 秒で 40 回）、
// 遊ぶときと同じカメラで描いて頭のまわりを切り出し、明るさが 0.2 以上違う画素の数で表情どうしを比べる（2D の face-audit.mjs と同じ物差し）。
// 画面の大きさ 1280×800（PC）と 800×500（小さな窓）。結果 docs/face-audit-3d.json と一覧 docs/face-audit-3d.png。
// 使い方（作品フォルダで）: VARIANT=all node tools/build.js && node tools/face-audit-3d.mjs
import { readFileSync, existsSync, statSync, writeFileSync } from 'node:fs';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = join(dirname(fileURLToPath(import.meta.url)), '..');
const { chromium } = await import(process.env.PLAYWRIGHT || '/opt/node-tools/node_modules/playwright/index.mjs');
const dist = join(here, 'dist');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };
export const LIMIT = { 1280: 30, 800: 8 }; // 違う画素の数の下限（画面の幅ごと。800×500 は 1 単位約 23px で、見下ろす卓上では顔が体の下の帯にしか写らないので、頭の上の印〔星・怒り・？〕と合わせて見分ける前提）
const FACES = ['normal', 'happy', 'hurt', 'scared', 'grumpy', 'phew', 'puzzled', 'yawn'];
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
await ctx.route('https://tg.test/**', (r) => {
  let f = join(dist, decodeURIComponent(new URL(r.request().url()).pathname));
  if (existsSync(f) && statSync(f).isDirectory()) f = join(f, 'index.html');
  if (!existsSync(f)) return r.fulfill({ status: 404, body: '' });
  r.fulfill({ status: 200, body: readFileSync(f), headers: { 'content-type': MIME[extname(f)] || 'application/octet-stream' } });
});
const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
await page.goto('https://tg.test/experiments/02-vr/'); await page.waitForTimeout(3000);
await page.evaluate(() => window.__app.startGame('normal', 'arcade', 0)); await page.waitForTimeout(3500);
await page.evaluate(() => { window.__app.pause(); document.querySelectorAll('.menu,.banner,.panel').forEach((e) => { e.style.visibility = 'hidden'; }); });
const sizes = [];
for (const [w, h] of [[1280, 800], [800, 500]]) {
  await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(1500);
  sizes.push(await page.evaluate(async ({ FACES, w, h }) => {
    const { yawnK } = await import('/shared/anim/idle.js');
    const yawnAt = (seed) => { let bt = 7, bk = -1; for (let t = 6; t < 14; t += 0.02) { const k = yawnK(t, seed); if (k > bk) { bk = k; bt = t; } } return bt; };
    const r3 = window.__r3, R = window.__renderer, cam = r3.camera, V = cam.position.constructor;
    // 盤の中央寄りで、杭・植物・キノコの子・敵からいちばん離れた場所に置く（ほかの物が顔に重ならないように）
    const g = window.__app.game, things = [...g.enemies, ...g.mush, ...g.pegs, ...(g.plants || [])]; let P = { x: 12, y: 9 }, best = -1;
    for (let y = 5; y <= 13; y += 0.5) for (let x = 6; x <= 18; x += 0.5) { const d = Math.min(...things.map((q) => Math.hypot(q.x - x, q.y - y))); if (d > best) { best = d; P = { x, y }; } }
    const orig = Object.getPrototypeOf(r3).placeActor, keep = r3.placeActor; r3.placeActor = () => {}; // 止めている間も描画の繰り返しが表情を上書きしないように
    const save = { happy: r3.happy, phew: r3.phew, puzzle: r3.puzzle, joy: r3.joy, hurtP: r3.hurtP, idleT: r3.idleT, lastDt: r3.lastDt };
    const shot = (o, other, f) => {
      r3.happy = 0; r3.joy = null; r3.hurtP = null; r3.phew = f === 'phew' ? 0.55 : 0; r3.puzzle = f === 'puzzled' ? 1.2 : 0; r3.idleT = f === 'yawn' ? yawnAt(o === r3.red ? 11 : 29) : 0; r3.lastDt = 1 / 60;
      const mood = f === 'yawn' ? 'normal' : f, idle = f === 'yawn' ? 'yawn' : null;
      for (let i = 0; i < 40; i++) { orig.call(r3, o, P, { x: 0, y: 0 }, 0.5, false, mood, idle, null); orig.call(r3, other, { x: 1, y: 1 }, { x: 0, y: 0 }, 0.5, false); }
      o.visible = true; other.visible = false; o.updateMatrixWorld(true); cam.updateMatrixWorld(true); R.render(r3.scene, cam);
      const gl = R.getContext(), W = gl.drawingBufferWidth, H = gl.drawingBufferHeight;
      const scr = (v) => { const q = v.clone().project(cam); return [(q.x + 1) / 2 * W, (1 - q.y) / 2 * H]; };
      const head = o.localToWorld(new V(0, 0.55, 0)), [cx, cy] = scr(head), [ex] = scr(o.localToWorld(new V(1, 0.55, 0))), ppu = Math.abs(ex - cx); // 1 単位の画素数
      const bw = Math.round(ppu * 1.6), bh = Math.round(ppu * 1.8), x0 = Math.round(cx - bw / 2), y0 = Math.round(cy - bh * 0.6);
      const buf = new Uint8Array(bw * bh * 4); gl.readPixels(x0, H - y0 - bh, bw, bh, gl.RGBA, gl.UNSIGNED_BYTE, buf); // 下から上の並び
      const c = document.createElement('canvas'); c.width = bw; c.height = bh; const im = c.getContext('2d').createImageData(bw, bh);
      for (let y = 0; y < bh; y++) im.data.set(buf.subarray((bh - 1 - y) * bw * 4, (bh - y) * bw * 4), y * bw * 4);
      c.getContext('2d').putImageData(im, 0, 0); other.visible = true;
      return { c, ppu };
    };
    const lum = (c) => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, L = new Float32Array(d.length / 4); for (let i = 0; i < L.length; i++) L[i] = (0.2126 * d[i * 4] + 0.7152 * d[i * 4 + 1] + 0.0722 * d[i * 4 + 2]) / 255; return L; };
    const pairs = []; let sheet = null, ppu = 0;
    for (const [row, who] of [[0, 'red'], [1, 'blue']]) {
      const o = r3[who], other = r3[who === 'red' ? 'blue' : 'red'];
      const cs = FACES.map((f) => shot(o, other, f)); ppu = cs[0].ppu; const Ls = cs.map((s) => lum(s.c));
      const cw = cs[0].c.width, ch = cs[0].c.height, Z = Math.max(1, Math.round(140 / cw));
      if (!sheet) { sheet = document.createElement('canvas'); sheet.width = cw * Z * FACES.length; sheet.height = ch * Z * 2; }
      const sx = sheet.getContext('2d'); sx.imageSmoothingEnabled = false; cs.forEach((s, i) => sx.drawImage(s.c, i * cw * Z, row * ch * Z, cw * Z, ch * Z));
      for (let i = 0; i < FACES.length; i++) for (let j = i + 1; j < FACES.length; j++) {
        let n = 0; const A = Ls[i], B = Ls[j], m = Math.min(A.length, B.length); for (let k = 0; k < m; k++) if (Math.abs(A[k] - B[k]) >= 0.2) n++;
        pairs.push({ who: who === 'red' ? 'アカネ' : 'ソラ', a: FACES[i], b: FACES[j], changed: n });
      }
    }
    Object.assign(r3, save); r3.placeActor = keep;
    return { w, h, ppu: +ppu.toFixed(1), pairs, sheet: sheet.toDataURL('image/png') };
  }, { FACES, w, h }));
}
await browser.close();
writeFileSync(join(here, 'docs/face-audit-3d.png'), Buffer.from(sizes[1].sheet.split(',')[1], 'base64'));
writeFileSync(join(here, 'docs/face-audit-3d-pc.png'), Buffer.from(sizes[0].sheet.split(',')[1], 'base64'));
const issues = []; for (const s of sizes) for (const p of s.pairs) if (p.changed < LIMIT[s.w]) issues.push(`${s.w}×${s.h} ${p.who}: ${p.a} と ${p.b} が ${p.changed} 画素`);
const out = { at: new Date().toISOString(), limit: LIMIT, issues, errs, sizes: sizes.map((s) => ({ w: s.w, h: s.h, ppu: s.ppu, closest: [...s.pairs].sort((a, b) => a.changed - b.changed).slice(0, 8), pairs: s.pairs })) };
writeFileSync(join(here, 'docs/face-audit-3d.json'), JSON.stringify(out, null, 1) + '\n');
console.log(`問題 ${issues.length} 件・エラー ${errs.length}`);
for (const s of out.sizes) console.log(s.w, s.h, '1 単位', s.ppu, 'px', s.closest.slice(0, 5).map((p) => `${p.who}${p.a}/${p.b} ${p.changed}`).join(', '));
