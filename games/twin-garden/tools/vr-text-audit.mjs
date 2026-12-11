// VR の文字の見かけの大きさの点検（自動）。ヘッドセットの中では文字の大きさは画素ではなく「目から見た角度」で決まるので、
// 3D のページで VR の板（メニュー・HUD・お知らせ）に描かれる文字を fillText ごとに記録し、板の位置と向き（vrui.place）から
// 文字の上下の端を世界の座標に直して、目 (0, 目の高さ, 0) から見た角度を出す。
// 卓上（座る 1.15m・立つ 1.6m）と没入（同じ 2 つ）×庭の大きさ 0.6・1・1.6 の 12 通り × メニュー 7 種・HUD・お知らせ 3 種・庭の上に浮かぶ文字 3 種・練習 1 の盤上の案内 2 種。
// 基準（Claude の判断。Quest 3 は視野の中心で約 25 画素/度）: 本文 1.0 度（約 25 画素）以上、読みがな 0.6 度（約 15 画素）以上、
// 文字が板の外にはみ出さない、板の縦の広がり 70 度以下、レーザーで選ぶ行と送りの帯の縦 2.0 度以上（手のふるえは 1 度ほど）、目から 0.5m より近い板は無い。デバッグ用の表示（?debug=1 の等幅の字）は数えない。
// 使い方: 作品フォルダで node tools/vr-text-audit.mjs（ビルド済みの dist）。結果は docs/vr-text-audit.json
import { readFileSync, existsSync, statSync, writeFileSync } from 'node:fs';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = join(dirname(fileURLToPath(import.meta.url)), '..');
const { chromium } = await import(process.env.PLAYWRIGHT || '/opt/node-tools/node_modules/playwright/index.mjs');
const dist = join(here, 'dist');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json' };
export const LIMITS = { body: 1.0, ruby: 0.6, near: 0.5, tall: 70, target: 2.0 };
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 800, height: 500 } });
await ctx.route('https://tg.test/**', (r) => {
  let f = join(dist, decodeURIComponent(new URL(r.request().url()).pathname));
  if (existsSync(f) && statSync(f).isDirectory()) f = join(f, 'index.html');
  if (!existsSync(f)) return r.fulfill({ status: 404, body: '' });
  r.fulfill({ status: 200, body: readFileSync(f), headers: { 'content-type': MIME[extname(f)] || 'application/octet-stream' } });
});
const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
await page.goto('https://tg.test/experiments/02-vr/'); await page.waitForTimeout(4000);
await page.evaluate(() => {
  // 板の canvas への fillText を記録する（どの板か・字の大きさ・位置・幅）
  window.__rec = [];
  const P = CanvasRenderingContext2D.prototype, orig = P.fillText;
  P.fillText = function (t, x, y, mw) {
    const v = window.__vrui; const panel = v && (this === v.menu.g ? 'menu' : this === v.hudP.g ? 'hud' : this === v.ban.g ? 'ban' : window.__popC && this.canvas === window.__popC ? 'pop' : window.__guideC && this.canvas === window.__guideC ? 'guide' : null);
    if (panel && window.__rec) {
      const px = +(/([\d.]+)px/.exec(this.font) || [0, 0])[1], w = this.measureText(String(t)).width;
      const x0 = this.textAlign === 'center' ? x - w / 2 : this.textAlign === 'right' ? x - w : x;
      window.__rec.push({ panel, t: String(t), px, x0, x1: x0 + w, y, mono: /monospace/.test(this.font) });
    }
    return orig.call(this, t, x, y, mw);
  };
});
const res = await page.evaluate(async ({ LIMITS }) => {
  const app = window.__app, v = window.__vrui, r3 = window.__r3;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const grab = () => { const L = window.__rec; window.__rec = []; return L; };
  // 板ごとの文字（読みがなは rubyText が本文の直後に、本文の基線から字の大きさ×0.92 上へ小さい字で描くもの）
  const texts = {};
  const keep = (name, L) => { texts[name] = L.map((q, i) => ({ ...q, ruby: i > 0 && q.px < L[i - 1].px && Math.abs(q.y - (L[i - 1].y - L[i - 1].px * 0.92)) < 1 })); };
  // VR の板は VR の中でしか見えないので、メニューは VR の中の中身（inXR）で測る（VR の外だけの行〔3D の画面の操作の案内など〕を数えない）
  app.inXR = true;
  for (const id of ['title', 'difficulty', 'practice', 'settings', 'howto', 'pause', 'records']) { grab(); app.openMenu(id); await wait(50); keep('menu:' + id, grab().filter((q) => q.panel === 'menu')); }
  app.openMenu('title');
  app.inXR = false;
  app.startGame('normal', 'arcade', 0);
  for (let i = 0; i < 600 && app.game.phase !== 'intro' && app.game.phase !== 'play'; i++) await wait(50);
  const g = app.game;
  const fake = (o) => Object.assign(Object.create(g), o);
  grab(); v.hudP.key = ''; v.ban.key = ''; v.hud(fake({ phase: 'intro' }));
  const L1 = grab(); keep('hud', L1.filter((q) => q.panel === 'hud')); keep('ban:intro', L1.filter((q) => q.panel === 'ban'));
  v.ban.key = ''; v.hud(fake({ phase: 'miss', lastMiss: { cause: 'enemy' }, lives: 2 })); keep('ban:miss', grab().filter((q) => q.panel === 'ban'));
  v.ban.key = ''; v.hud(fake({ phase: 'clear', stars: 3, stageTicks: 3000, stageMisses: 0, pendingBonus: true })); keep('ban:clear', grab().filter((q) => q.panel === 'ban'));
  // 本文 3 行の帯（練習の説明・星 2 つのクリア＋ボーナスへ）とボーナスの始まり
  const { LESSONS } = await import('/shared/core/stages.js');
  for (const [i, d] of LESSONS.entries()) { v.ban.key = ''; v.hud(fake({ phase: 'intro', def: d })); keep('ban:lesson' + (i + 1), grab().filter((q) => q.panel === 'ban')); }
  v.ban.key = ''; v.hud(fake({ phase: 'clear', stars: 2, stageTicks: 12000, stageMisses: 1, pendingBonus: true })); keep('ban:clear4', grab().filter((q) => q.panel === 'ban'));
  v.ban.key = ''; v.hud(fake({ phase: 'bonusIntro', bonus: { def: { name: '記憶の宝', ruby: 'きおくのたから', tip: '[光|ひか]った[場所|ばしょ]を[覚|おぼ]えて[囲|かこ]もう' } } })); keep('ban:bonus', grab().filter((q) => q.panel === 'ban'));
  const menuH = {};
  // 板の大きさは描いたときの canvas の高さで決まるので、メニューは種類ごとに描き直してから測る
  const cases = [];
  const eyeOf = { seated: 1.15, standing: 1.6 };
  for (const scale of ['table', 'immersive']) for (const posture of ['seated', 'standing']) for (const size of [0.6, 1, 1.6]) {
    const eye = eyeOf[posture], imm = scale === 'immersive';
    r3.setMode({ scale, posture, h: 0, d: 0, size, inXR: true, eye });
    v.place(r3.garden, r3.s, imm, eye);
    const E = new THREE_V(0, eye, 0);
    for (const [name, L] of Object.entries(texts)) {
      const pn = name.split(':')[0], panel = pn === 'menu' ? v.menu : pn === 'hud' ? v.hudP : v.ban;
      if (pn === 'menu') { app.inXR = true; app.openMenu(name.split(':')[1]); app.inXR = false; }
      const m = panel.mesh; m.updateMatrixWorld(true);
      const W = panel.c.width, H = panel.c.height; menuH[name] = H;
      const toW = (px, py) => { const p = { x: px / W - 0.5, y: (0.5 - py / H) * (H / W), z: 0 }; const e = m.matrixWorld.elements; return new THREE_V(e[0] * p.x + e[4] * p.y + e[12], e[1] * p.x + e[5] * p.y + e[13], e[2] * p.x + e[6] * p.y + e[14]); };
      const center = toW(W / 2, H / 2), dist = center.dist(E);
      // レーザーで選ぶ行・送りの帯の縦の角度（手のふるえで隣の行に移らない大きさか）
      const angY = (y0, y1) => { const a = toW(W / 2, y0 * H).sub(E), b = toW(W / 2, y1 * H).sub(E); return Math.acos(Math.min(1, a.dot(b) / (a.len() * b.len()))) * 180 / Math.PI; };
      const targets = pn === 'menu' ? [...v.rows, ...(v.strips || [])].map((q) => angY(q.y0, q.y1)) : [];
      const minTarget = targets.length ? Math.min(...targets) : null;
      const pt = toW(W / 2, 0).sub(E), pb = toW(W / 2, H).sub(E), hDeg = Math.acos(Math.min(1, pt.dot(pb) / (pt.len() * pb.len()))) * 180 / Math.PI;
      let minBody = 99, minRuby = 99, worst = null, over = [];
      for (const q of L) {
        if (q.mono || !q.t.trim()) continue;
        const cx = (q.x0 + q.x1) / 2, top = toW(cx, q.y - q.px * 0.88), bot = toW(cx, q.y + q.px * 0.12);
        const a = top.sub(E), b = bot.sub(E);
        const deg = Math.acos(Math.min(1, a.dot(b) / (a.len() * b.len()))) * 180 / Math.PI;
        if (q.ruby) { if (deg < minRuby) minRuby = deg; } else if (deg < minBody) { minBody = deg; worst = q.t; }
        if (q.x0 < 0 || q.x1 > W) over.push(q.t);
      }
      cases.push({ scale, posture, size, panel: name, distM: +dist.toFixed(2), panelM: +m.scale.x.toFixed(2), panelHDeg: +hDeg.toFixed(1), minTargetDeg: minTarget == null ? null : +minTarget.toFixed(2), minBodyDeg: +minBody.toFixed(2), minRubyDeg: minRuby === 99 ? null : +minRuby.toFixed(2), smallest: worst, overflow: over });
    }
  }
  // 庭の上に浮かぶ文字（ポップ。Sprite でいつも目のほうを向くので、角度は 2·atan(字の高さ/2/距離)）。長い補足の 2 種と短い 1 種を、出た直後の高さ（scene の popY0）で
  const POPS = [['ほどけた', 'くい1ぽんでは かこめない'], ['からまった？', 'あかとあおを くっつけると ほどける'], ['あつまれ〜', 'のこり 3']];
  for (const scale of ['table', 'immersive']) for (const posture of ['seated', 'standing']) for (const size of [0.6, 1, 1.6]) {
    const eye = eyeOf[posture], imm = scale === 'immersive';
    r3.setMode({ scale, posture, h: 0, d: 0, size, inXR: true, eye });
    v.place(r3.garden, r3.s, imm, eye);
    for (const [text, sub] of POPS) {
      for (const p of r3.popPool) p.visible = false; // pop は見えていない最初の Sprite を使うので、全部隠せば popPool[0] に描く
      const sp2 = r3.popPool[0]; window.__popC = sp2.userData.c; grab();
      r3.pop(12, 9, text, sub);
      const L = grab().filter((q) => q.panel === 'pop'); window.__popC = null;
      sp2.position.set(0, r3.popY0 || 1.2, 0); r3.garden.updateMatrixWorld(true);
      const e = sp2.matrixWorld.elements, C = new THREE_V(e[12], e[13], e[14]), hM = Math.hypot(e[4], e[5], e[6]), d = C.dist(new THREE_V(0, eye, 0));
      let minBody = 99, worst = null;
      for (const q of L) { const deg = 2 * Math.atan(q.px / 256 * hM / 2 / d) * 180 / Math.PI; if (deg < minBody) { minBody = deg; worst = q.t; } }
      cases.push({ scale, posture, size, panel: 'pop:' + text, distM: +d.toFixed(2), panelM: +(Math.hypot(e[0], e[1], e[2])).toFixed(3), panelHDeg: 0, minBodyDeg: +minBody.toFixed(2), minRubyDeg: null, smallest: worst, overflow: [] });
      for (const p of r3.popPool) p.visible = false;
    }
  }
  // 練習 1 の盤上の案内（Sprite、canvas 1024×160）。2 つの文を描き直させて字の大きさを記録し、毎フレームの updateLessonGuide が決める大きさ・位置で測る
  app.startGame('practice', 'lesson', 0);
  for (let i = 0; i < 600 && app.game.phase !== 'play'; i++) await wait(50);
  await wait(300);
  const G = r3.guide, gl = app.game;
  const guideTexts = [];
  for (const anchored of [false, true]) {
    window.__guideC = G.c; grab(); G.text = '';
    if (anchored) Object.defineProperty(gl.rope, 'anchors', { value: [0], configurable: true, writable: true });
    r3.updateLessonGuide(gl, 0);
    guideTexts.push([anchored, grab().filter((q) => q.panel === 'guide')]);
  }
  window.__guideC = null;
  for (const scale of ['table', 'immersive']) for (const posture of ['seated', 'standing']) for (const size of [0.6, 1, 1.6]) {
    const eye = eyeOf[posture], imm = scale === 'immersive';
    r3.setMode({ scale, posture, h: 0, d: 0, size, inXR: true, eye });
    v.place(r3.garden, r3.s, imm, eye);
    for (const [anchored, L] of guideTexts) {
      gl.rope.anchors = anchored ? [0] : []; G.text = ''; r3.updateLessonGuide(gl, 0); r3.garden.updateMatrixWorld(true);
      const e = G.label.matrixWorld.elements, C = new THREE_V(e[12], e[13], e[14]), hM = Math.hypot(e[4], e[5], e[6]), d = C.dist(new THREE_V(0, eye, 0));
      let minBody = 99, worst = null;
      for (const q of L) { const deg = 2 * Math.atan(q.px / 160 * hM / 2 / d) * 180 / Math.PI; if (deg < minBody) { minBody = deg; worst = q.t; } }
      cases.push({ scale, posture, size, panel: 'guide:' + (anchored ? 'よこぎる' : 'かける'), distM: +d.toFixed(2), panelM: +(Math.hypot(e[0], e[1], e[2])).toFixed(3), panelHDeg: 0, minBodyDeg: +minBody.toFixed(2), minRubyDeg: null, smallest: worst, overflow: [] });
    }
  }
  return { cases, menuH };
  function THREE_V(x, y, z) { return { x, y, z, sub(o) { return THREE_V(this.x - o.x, this.y - o.y, this.z - o.z); }, dot(o) { return this.x * o.x + this.y * o.y + this.z * o.z; }, len() { return Math.hypot(this.x, this.y, this.z); }, dist(o) { return this.sub(o).len(); } }; }
}, { LIMITS });
await browser.close();
const issues = [];
for (const c of res.cases) {
  const tag = `${c.scale}/${c.posture}/${c.size}/${c.panel}`;
  if (c.minBodyDeg < LIMITS.body) issues.push(`${tag}: 本文 ${c.minBodyDeg}度（「${c.smallest}」）`);
  if (c.minRubyDeg != null && c.minRubyDeg < LIMITS.ruby) issues.push(`${tag}: 読みがな ${c.minRubyDeg}度`);
  if (c.panelHDeg > LIMITS.tall) issues.push(`${tag}: 板の縦が ${c.panelHDeg}度（首を大きく動かさないと全部見えない）`);
  if (c.minTargetDeg != null && c.minTargetDeg < LIMITS.target) issues.push(`${tag}: レーザーで選ぶ行が ${c.minTargetDeg}度`);
  if (c.distM < LIMITS.near) issues.push(`${tag}: 板が近すぎる ${c.distM}m`);
  if (c.overflow.length) issues.push(`${tag}: はみ出し ${c.overflow.join('・')}`);
}
const out = { at: new Date().toISOString(), limits: LIMITS, cases: res.cases.length, issues, errs, table: res.cases };
writeFileSync(join(here, 'docs/vr-text-audit.json'), JSON.stringify(out, null, 1) + '\n');
console.log(`${res.cases.length} 通り・問題 ${issues.length} 件・エラー ${errs.length}`);
for (const s of issues.slice(0, 60)) console.log(' ', s);
const sum = {}; for (const c of res.cases) { const k = `${c.scale}/${c.posture}/${c.size}`; sum[k] = sum[k] || []; sum[k].push(`${c.panel.replace('menu:', 'm:')} ${c.distM}m ${c.minBodyDeg}/${c.minRubyDeg}`); }
for (const [k, v] of Object.entries(sum)) console.log(k, '|', v.join(' ; '));
