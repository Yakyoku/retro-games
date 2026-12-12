// AEGIS RELAY 2D — 登場物の描画（地上の標的・空の敵・支援機・自機・弾）
// ・位置は前 tick との補間（alpha）。回転・傾き・炎・反動は描画側の実時間のばねで動かす（何 Hz でも同じ速さ）
// ・絵はすべて焼いたスプライトの drawImage。毎フレームのグラデーション生成はしない
// ・判定には一切さわらない（見た目だけ）。当たり半径の表示は sim の値そのまま
import { FIELD, TUNING, AIR, AREAS } from '../shared/rules.js';
import { buildArea, islandSpanAt } from '../shared/area-gen.js';
import { TAU, lerp, clamp, smooth, easeOut, easeBack } from './util.js';
import { BANKS } from './sprites/player.js';
import { PANEL_TRACE } from './sprites/ground.js';
import { eyeLayout } from './faces.js';

const W = FIELD.W, H = FIELD.H;
const angDiff = (a, b) => { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; else if (d < -Math.PI) d += TAU; return d; };
const CHAIN_COL = ['cyan', 'cyan', 'green', 'green', 'yellow', 'orange', 'pink', 'white', 'white'];
/* 格納庫の目じるし（下向きの金色の矢印。暗いふちどりつき） */
function dockMark(c, x, y, t) {
  c.save(); c.translate(x, y); c.scale(1.35, 1.35); c.globalAlpha = 0.75 + 0.25 * Math.sin(t * 8);
  c.beginPath(); c.moveTo(-5.5, -4); c.lineTo(0, 2.6); c.lineTo(5.5, -4); c.lineTo(3, -4); c.lineTo(0, -0.6); c.lineTo(-3, -4); c.closePath();
  c.lineJoin = 'round'; c.lineWidth = 1.6; c.strokeStyle = 'rgba(20,10,0,.85)'; c.stroke(); c.fillStyle = '#ffd860'; c.fill();
  c.restore();
}
/* 地上の砲台・トーチカを岩の上で見分けやすくする: 暗いふち（地面から浮かせる）＋ 細い橙の輪（弱ったら赤）がゆっくり脈打つ */
function groundRim(c, x, y, r, hurt, t) {
  const pulse = 0.55 + 0.25 * Math.sin(t * 5);
  c.save();
  c.globalAlpha = 0.55; c.fillStyle = '#05070c'; c.beginPath(); c.arc(x, y, r + 1.6, 0, Math.PI * 2); c.fill();
  c.globalAlpha = pulse; c.lineWidth = 1.1; c.strokeStyle = hurt ? '#ff4a3d' : '#ff9a2e'; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.stroke();
  c.restore();
}
/* 107 回目: 地上の砲台がどのエリアでも同じに見えた（辛口レビュー）→ 台座の四隅にエリアの飾り（石・氷の棘・溶岩の角・ボルト・葉・金の鋲・黒い破片・光の羽）。判定には関係しない */
const CREST = {
  ash: ['#b8bccb', [[-1.6, -1.2], [1.6, -1.2], [1.6, 1.2], [-1.6, 1.2]]], ice: ['#bff4ff', [[0, -3.4], [1.1, 0.6], [-1.1, 0.6]]], ember: ['#ff8a3a', [[0, -3], [1.4, 0.9], [0, 0.2], [-1.4, 0.9]]],
  mech: ['#9cffd0', [[-1.3, -1.3], [1.3, -1.3], [1.3, 1.3], [-1.3, 1.3]]], moss: ['#9ce870', [[0, -2.8], [1.4, -0.6], [0, 1.4], [-1.4, -0.6]]], gold: ['#ffd86a', [[0, -1.8], [1.8, 0], [0, 1.8], [-1.8, 0]]],
  obsid: ['#c99cff', [[0.4, -3.2], [1.2, 0.8], [-1, 0.4]]], zenith: ['#ffffff', [[0, -3.2], [0.9, -0.4], [0, 1], [-0.9, -0.4]]] };
function crest(c, x, y, area, r) {
  const [col, pts] = CREST[AREAS[area].theme] || CREST.ash;
  for (let k = 0; k < 4; k++) {
    const a = k * TAU / 4 + TAU / 8, cx = x + Math.cos(a) * r, cy = y + Math.sin(a) * r, cs = Math.cos(a + Math.PI / 2), sn = Math.sin(a + Math.PI / 2);
    c.beginPath(); pts.forEach(([px, py], i) => { const X = cx + px * cs - py * sn, Y = cy + px * sn + py * cs; i ? c.lineTo(X, Y) : c.moveTo(X, Y); }); c.closePath();
    c.fillStyle = col; c.strokeStyle = 'rgba(6,6,14,.85)'; c.lineWidth = 0.7; c.stroke(); c.fill();
  }
}
const KILL_COL = { scout: 'orange', weaver: 'purple', slicer: 'orange', gunner: 'orange', spinner: 'cyan', diver: 'red', lancer: 'gold', twinL: 'pink', twinR: 'pink', twinM: 'pink', turret: 'orange', bunker: 'orange', dock: 'gold', panel: 'cyan' };

// 残像つきの軌跡（実時間で 1/90 秒ごとに点を足す。点は後ろへ流れる）
function makeTrail(nMax) { return { x: new Float32Array(nMax), y: new Float32Array(nMax), n: 0, acc: 0, nMax }; }
function trailPush(t, x, y, dt, drift) {
  for (let i = 0; i < t.n; i++) t.y[i] += drift * dt;
  t.acc += dt; if (t.acc < 1 / 90 && t.n) { t.x[0] = x; t.y[0] = y; return; } t.acc = 0;
  const n = Math.min(t.nMax - 1, t.n); for (let i = n; i > 0; i--) { t.x[i] = t.x[i - 1]; t.y[i] = t.y[i - 1]; } t.x[0] = x; t.y[0] = y; t.n = n + 1;
}
function trailDraw(c, t, w, a, minW) {
  for (let i = 1; i < t.n; i++) { const k = 1 - i / t.nMax; c.globalAlpha = a * k * k; c.lineWidth = Math.max(minW, w * (0.35 + 0.65 * k)); c.beginPath(); c.moveTo(t.x[i - 1], t.y[i - 1]); c.lineTo(t.x[i], t.y[i]); c.stroke(); }
}

export function createActors(R, A, fx, terrain) {
  const est = new Map(), gst = new Map();      // 敵・地上物ごとの見た目の状態（ばね・反動など）
  let stamp = 0, lastTick = -1, prevBul = new Set(), curBul = new Set();
  const pl = { bank: 0, thrust: 1, muzzle: 0, tr: [makeTrail(16), makeTrail(16), makeTrail(12), makeTrail(12)], had: false, x: 120, y: 280 };
  const sigils = [];
  const fireMul = (g) => Math.max(TUNING.loop.fireCapMul, 1 - g.loop * TUNING.loop.fireStep);

  function reset() { est.clear(); gst.clear(); prevBul.clear(); sigils.length = 0; wrecks.length = 0; lastTick = -1; for (const t of pl.tr) t.n = 0; }
  const eState = (e) => { let s = est.get(e.id); if (!s) { s = { rot: 0, recoil: 0, fold: 0, smoke: 0, fresh: true, stamp: 0, x: e.x, y: e.y }; est.set(e.id, s); } s.stamp = stamp; return s; };
  const gState = (o) => { let s = gst.get(o.gid); if (!s) { s = { ang: 0, recoil: 0, open: 0, smoke: 0, stage: -1, stamp: 0 }; gst.set(o.gid, s); } s.stamp = stamp; return s; };

  // tick が進んだとき: 新しい弾（砲口炎・反動）と、消えた弾（ふっと消える輪）を調べる
  function onTick(g) {
    curBul.clear();
    for (const b of g.bullets) {
      curBul.add(b);
      if (!prevBul.has(b) && g.tick - b.born <= 1) {
        const ang = Math.atan2(b.vy, b.vx); fx.muzzle(b.px, b.py, ang, 'pink', 1);
        for (const e of g.enemies) if (Math.abs(e.x - b.px) < 3 && Math.abs(e.y - b.py) < 10) { const s = est.get(e.id); if (s) s.recoil = 1; }
        for (const o of g.ground.values()) if (Math.abs(o.x - b.px) < 2 && Math.abs(o.y - b.py) < 3) { const s = gst.get(o.gid); if (s) s.recoil = 1; }
      }
    }
    for (const b of prevBul) if (!curBul.has(b) && b.x > 2 && b.x < W - 2 && b.y > 2 && b.y < H - 2) fx.bulletPuff(b.x, b.y);
    const t = prevBul; prevBul = curBul; curBul = t;
    stamp++;
    if ((stamp & 63) === 0) { for (const [k, s] of est) if (s.stamp < stamp - 2) est.delete(k); for (const [k, s] of gst) if (s.stamp < stamp - 2) gst.delete(k); }
  }

  function flashOver(c, key, x, y, rot, sx, sy, fl) { if (fl > 0.02) { c.globalAlpha = Math.min(0.85, fl); A.draw(c, A.white(key), x, y, rot, sx, sy); c.globalAlpha = 1; } }
  // 損傷（耐久が半分以下）: 亀裂の光・煙・火花
  function damage(c, s, x, y, r, F, sk) {
    s.smoke -= F.dt;
    if (s.smoke <= 0) { s.smoke = 0.09 + Math.random() * 0.08; fx.smokePuff(x + (Math.random() - 0.5) * r, y + (Math.random() - 0.5) * r, r * 0.55, 0.7, (Math.random() - 0.5) * 10, sk ? -14 : -26, sk, 0.45); if (Math.random() < 0.3) fx.sparks(x + (Math.random() - 0.5) * r, y, 2, 'yellow', 70, 0.3, 4, sk); }
  }

  // 131 回目: まばたきの間隔をばらつかせる（2〜6 秒ごと、閉じるのは 0.12 秒）。seed ごとに別の並び
  const bh = (k) => { const v = Math.sin(k * 91.7 + 13.1) * 24634.6345; return v - Math.floor(v); };
  // 131 回目: ARC の口。ふきだしの文字を 1 文字 6 コマ（1 秒に 10 文字）で読み進め、かなは開く・小さい字や記号と空白は閉じる。開きの大きさは母音の段で変える
  const VOW = { a: 'あかさたなはまやらわがざだばぱアカサタナハマヤラワガザダバパ', i: 'いきしちにひみりぎじぢびぴイキシチニヒミリギジヂビピ', u: 'うくすつぬふむゆるぐずづぶぷウクスツヌフムユルグズヅブプ', e: 'えけせてねへめれげぜでべぺエケセテネヘメレゲゼデベペ', o: 'おこそとのほもよろをごぞどぼぽオコソトノホモヨロヲゴゾドボポ' };
  const OPEN = { a: 1, o: 0.8, e: 0.6, u: 0.4, i: 0.3 };
  function mouthOpen(sp) {
    if (!sp || !sp.text) return 0;
    const i = Math.floor(sp.t / 6), ch = sp.text[i]; if (ch === undefined) return 0;
    let v = 0; for (const k in VOW) if (VOW[k].includes(ch)) v = OPEN[k];
    if (!v && /[ーっゃゅょん]/.test(ch)) v = 0.2; else if (!v && /[\u4e00-\u9fffA-Za-z0-9]/.test(ch)) v = 0.6;
    const ph = (sp.t / 6) % 1; return v * Math.sin(ph * Math.PI); // 1 文字の中で開いて閉じる
  }
  // 154 回目: 口の形を母音ごとに変える（あ=縦にも横にも大きい・い=横長で細い・う=小さくすぼめる・え=横長で中くらい・お=まるい）。字と字のあいだは形をなめらかに移す
  const SHAPE = { a: [1.4, 0.95], i: [1.65, 0.22], u: [0.45, 0.45], e: [1.2, 0.62], o: [0.72, 1.3], n: [0.9, 0.15], x: [1.0, 0.6] };
  function vowelOf(ch) { if (ch === undefined) return null; for (const k in VOW) if (VOW[k].includes(ch)) return k; if (/[ーっゃゅょん]/.test(ch)) return 'n'; if (/[\u4e00-\u9fffA-Za-z0-9]/.test(ch)) return 'x'; return null; }
  function mouthShape(sp) {
    const mo = mouthOpen(sp); if (!sp || !sp.text || mo <= 0) return { mo: 0, w: 1, h: 1, v: null };
    const f = sp.t / 6, i = Math.floor(f), ph = f - i, a = vowelOf(sp.text[i]) || 'x', b = vowelOf(sp.text[i + 1]) || a;
    const k = ph < 0.7 ? 0 : (ph - 0.7) / 0.3, kk = k * k * (3 - 2 * k), A0 = SHAPE[a], B0 = SHAPE[b];
    return { mo, w: A0[0] + (B0[0] - A0[0]) * kk, h: A0[1] + (B0[1] - A0[1]) * kk, v: a };
  }
  const mouthLog = []; // 計測用: 母音ごとの口の幅と高さ
  function blinkAt(t, seed) {
    const P = 4.0, cyc = Math.floor(t / P + seed), within = (t / P + seed - cyc) * P; // 4 秒の枠の中で、まばたく時刻を枠ごとに 0〜3.3 秒にずらす（間隔は 0.7〜7.3 秒、平均 4 秒）
    const at = bh(cyc + seed * 7) * 3.3; return within >= at && within < at + 0.12;
  }
  // 171 回目: エリアコアのトゲの輪（ボスの威圧感）。暗い鉄の三角＋赤く焼けた先。stage ごとに 3 本ずつ欠ける
  function coreSpikes(c, x, y, rot, stage) {
    const n = 12, miss = stage * 3;
    for (let i = 0; i < n; i++) {
      if ((i * 5) % n < miss) continue; // 散らばって欠ける
      const a = rot + (i / n) * TAU, ca = Math.cos(a), sa = Math.sin(a), w = 0.15, r0 = 24, r1 = 37;
      const p = (rr, da) => [x + Math.cos(a + da) * rr, y + Math.sin(a + da) * rr];
      const [ax, ay] = p(r0, -w), [bx, by] = p(r0, w), tx = x + ca * r1, ty = y + sa * r1;
      c.fillStyle = '#2a2430'; c.beginPath(); c.moveTo(ax, ay); c.lineTo(tx, ty); c.lineTo(bx, by); c.closePath(); c.fill();
      c.lineWidth = 0.6; c.strokeStyle = '#0a0608'; c.stroke();
      const mx = x + ca * (r1 - 4.5), my = y + sa * (r1 - 4.5), k = 0.4;
      c.fillStyle = '#ff3355'; c.beginPath(); c.moveTo(tx, ty); c.lineTo(mx + (ax - bx) * k * 0.5 * 0.35, my + (ay - by) * k * 0.5 * 0.35); c.lineTo(mx - (ax - bx) * k * 0.5 * 0.35, my - (ay - by) * k * 0.5 * 0.35); c.closePath(); c.fill();
    }
  }
  // 168 回目: 地上の砲台の台座。右下へ落ちる影・暗い鉄の八角形・4 つのボルト（空の敵には影も台座もない）
  function plinth(c, x, y, r) {
    c.fillStyle = 'rgba(0,0,0,0.42)'; c.beginPath(); c.ellipse(x + 1.6, y + 2.4, r * 1.02, r * 0.86, 0, 0, TAU); c.fill();
    c.beginPath(); for (let i = 0; i < 8; i++) { const a = (i + 0.5) * TAU / 8; c[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * r, y + Math.sin(a) * r); } c.closePath();
    c.fillStyle = '#4a5262'; c.fill(); c.lineWidth = 0.8; c.strokeStyle = '#0c0e14'; c.stroke();
    c.lineWidth = 0.45; c.strokeStyle = 'rgba(220,228,245,0.55)'; c.beginPath(); for (let i = 4; i < 8; i++) { const a = (i + 0.5) * TAU / 8; c[i > 4 ? 'lineTo' : 'moveTo'](x + Math.cos(a) * (r - 0.5), y + Math.sin(a) * (r - 0.5)); } c.stroke();
    c.fillStyle = '#c0c8da'; for (let i = 0; i < 4; i++) { const a = i * TAU / 4 + TAU / 8; c.beginPath(); c.arc(x + Math.cos(a) * (r - 1.6), y + Math.sin(a) * (r - 1.5), 0.75, 0, TAU); c.fill(); }
  }
  // 地上の砲台の目: 砲塔といっしょに回り、黒目は自機を追う。ときどき まばたき、撃たれると ぎゅっと つぶる
  function gEyes(c, x, y, ang, sep, back, r, tx, ty, hurt, t) {
    const ca = Math.cos(ang), sa = Math.sin(ang), blink = hurt || blinkAt(t, 0.37);
    for (const d of [-1, 1]) {
      const lx = d * sep, ly = back, ex = x + lx * ca - ly * sa, ey = y + lx * sa + ly * ca;
      if (blink) { c.strokeStyle = '#10131c'; c.lineWidth = r * 0.5; c.lineCap = 'round'; c.beginPath(); c.moveTo(ex - r * ca, ey - r * sa); c.lineTo(ex + r * ca, ey + r * sa); c.stroke(); continue; }
      c.fillStyle = '#10131c'; c.beginPath(); c.arc(ex, ey, r * 1.22, 0, TAU); c.fill();
      c.fillStyle = '#f4f7ff'; c.beginPath(); c.arc(ex, ey, r, 0, TAU); c.fill();
      const dx = tx - ex, dy = ty - ey, dd = Math.hypot(dx, dy) || 1;
      c.fillStyle = '#10131c'; c.beginPath(); c.arc(ex + dx / dd * r * 0.38, ey + dy / dd * r * 0.38, r * 0.56, 0, TAU); c.fill();
    }
  }
  // ── 地上の標的 ──
  // 138 回目: 地上物が島に載っているか（5 点のうち島の外の割合）。エリアごとに島の形を 1 回だけ作って使い回す
  const islCache = new Map();
  function floatK(area, o) {
    let isl = islCache.get(area); if (!isl) { isl = buildArea(area).islands; islCache.set(area, isl); }
    const r = o.type === 'dock' ? 12 : 8, on = (wy, x) => isl.some((i) => { const sp = islandSpanAt(i, wy); return sp && x >= sp[0] - 2 && x <= sp[1] + 2; });
    return [[o.wy, o.x], [o.wy - r, o.x], [o.wy + r, o.x], [o.wy, o.x - r], [o.wy, o.x + r]].filter(([wy, x]) => !on(wy, x)).length / 5;
  }
  function hoverPad(c, x, y, r, k, t) {
    c.globalAlpha = 0.42 * k; c.fillStyle = '#02040a'; c.beginPath(); c.ellipse(x + r * 0.35, y + r * 0.9, r * 1.05, r * 0.5, 0, 0, TAU); c.fill(); // 下の奈落に落ちる影（高さがあるので ずれて ぼやける）
    c.globalAlpha = 1; c.globalCompositeOperation = 'lighter'; A.glow(c, 'cyan', x, y + r * 0.55, r * 1.1, (0.3 + 0.12 * Math.sin(t * 3.1)) * k); c.globalCompositeOperation = 'source-over';
  }
  // 140 回目: 撃墜された空の敵の残骸。火の玉の中から現れ、回りながら小さくなって（地面へ落ちて）いき、煙を引く。最後に地面で小さく煙が上がる
  const WRECK = { scout: 'scout', gunner: 'gunner', lancer: 'lancer', diver: 'diverBody', weaver: 'weaverHub', slicer: 'slicerHub', spinner: 'spinnerCore' };
  const wrecks = []; let flinchN = 0; const knockLog = [];
  function drawWrecks(c, F) {
    const dt = F.dt;
    for (let i = wrecks.length - 1; i >= 0; i--) {
      const w = wrecks[i]; w.t += dt; const k = w.t / w.T;
      if (k >= 1) { fx.smokePuff(w.x, w.y, 4, 0.7, 0, 30 * 0.6, 0, 0.5); wrecks.splice(i, 1); continue; }
      const dk = Math.exp(-3 * dt); w.vx *= dk; w.vy = w.vy * dk + 30 * (1 - dk); w.x += w.vx * dt; w.y += w.vy * dt; w.vr *= Math.exp(-0.6 * dt); w.rot += w.vr * dt; // 地面と同じ速さで流れていく
      w.sm -= dt; if (w.sm <= 0) { w.sm = 0.06; fx.smokePuff(w.x, w.y, 2.4 * (1 - k * 0.5), 0.5, 0, 12, 0, 0.35); }
      const sc = 1 - 0.6 * k * k; // 重力で落ちるほど速く小さくなる
      c.globalAlpha = clamp((1 - k) * 2.2) * clamp(w.t / 0.12) * 0.9; A.spr(c, w.key, w.x, w.y, w.rot, sc * 0.85, sc * 0.85);
    }
    c.globalAlpha = 1;
  }
  function drawGround(c, g, F) {
    const p = g.player, ppx = F.ppx, ppy = F.ppy, D = fireMul(g), kS = 1 - Math.exp(-7 * F.dt), time = F.time;
    c.imageSmoothingQuality = 'high';
    // 現れたシジル（地面の印）
    for (const s of sigils) { const y = F.sc - s.wy; if (y < -20 || y > H + 20) continue; s.t += F.dt; c.globalAlpha = Math.max(0.35, 1 - s.t / 5); A.spr(c, 'sigil', s.x, y, s.t * 0.5, Math.min(1, easeBack(Math.min(1, s.t / 0.35)))); }
    c.globalAlpha = 1;
    for (const o of g.ground.values()) {
      if (o.type === 'sigil') continue;
      const x = o.x, fl = (o.flash / 6) * 0.9, s = gState(o);
      if (s.jv || s.jq) { const h = Math.min(F.dt, 1 / 30); s.jv += (-(s.jq || 0) * 600 - s.jv * 16) * h; s.jq = clamp((s.jq || 0) + s.jv * h, -0.18, 0.18); if (Math.abs(s.jq) + Math.abs(s.jv) < 0.004) s.jq = s.jv = 0; } // 147 回目: 撃たれると ぷるんと つぶれて揺れ戻る
      const gx = 1 + (s.jq || 0), gy = 1 - (s.jq || 0);
      if (s.float === undefined) s.float = (o.type === 'panel' || o.type === 'dock') ? floatK(g.area, o) : 0;
      const y = F.sc - o.wy + (s.float ? Math.sin(time * 1.6 + o.gid * 1.3) * 0.7 * s.float : 0);
      if (s.float) hoverPad(c, x, y, o.type === 'dock' ? 13 : 8.5, s.float, time + o.gid); // 138 回目: 島の外にある物は浮遊台に見せる（影・下の光・ゆるい上下。判定の位置は変えない）
      s.recoil *= Math.exp(-9 * F.dt);
      const aim = Math.atan2(ppy - y, ppx - x) - Math.PI / 2;
      if (s.stage < 0) { s.ang = aim; s.stage = 0; }
      if (o.type === 'turret') plinth(c, x, y, 14); /* 168 回目: 島に据え付けた台座（角ばった八角形＋ボルト＋足元の影）。空の丸い敵と見分ける */
      if (o.type === 'turret' || o.type === 'bunker') groundRim(c, x, y, o.type === 'turret' ? 10.2 : 12.6, o.hp <= o.hp0 / 2, time + o.gid * 0.37);
      switch (o.type) {
        case 'turret': {
          s.ang += angDiff(s.ang, aim) * kS;
          A.spr(c, 'turretBase', x, y, 0, gx, gy); flashOver(c, 'turretBase', x, y, 0, gx, gy, fl); crest(c, x, y, g.area, 9.2);
          const rx = Math.sin(s.ang) * s.recoil * 1.8, ry = -Math.cos(s.ang) * s.recoil * 1.8;
          A.spr(c, 'turretHead', x + rx, y + ry, s.ang); flashOver(c, 'turretHead', x + rx, y + ry, s.ang, 1, 1, fl);
          gEyes(c, x + rx, y + ry, s.ang, 2.5, 2.1, 1.25, ppx, ppy, fl > 0.05, time + o.gid * 1.7);
          break;
        }
        case 'bunker': {
          s.ang += angDiff(s.ang, aim) * kS;
          const fa = 150 * D, pre = smooth(fa - 46, fa - 10, o.fireT), post = o.fireT < 26 ? 1 - o.fireT / 26 : 0, inPlay = y > 6 && y < H * 0.78 ? 1 : 0;
          s.open += (Math.max(pre, post) * inPlay - s.open) * (1 - Math.exp(-14 * F.dt));
          A.spr(c, 'bunkerBase', x, y, 0, gx, gy); flashOver(c, 'bunkerBase', x, y, 0, gx, gy, fl);
          const off = s.open * 2.7;
          for (let k = 0; k < 6; k++) { const a = k * TAU / 6; A.spr(c, 'bunkerPetal', x + Math.sin(a) * off, y - Math.cos(a) * off, a); }
          const rx = Math.sin(s.ang) * s.recoil * 1.6, ry = -Math.cos(s.ang) * s.recoil * 1.6, gs = 0.82 + 0.18 * s.open;
          A.spr(c, 'bunkerGun', x + rx, y + ry, s.ang, gs); flashOver(c, 'bunkerGun', x + rx, y + ry, s.ang, gs, gs, fl);
          if (s.open > 0.25) gEyes(c, x + rx, y + ry, s.ang, 3.1, 2.6, 1.35 * Math.min(1, s.open * 1.6), ppx, ppy, fl > 0.05, time + o.gid * 1.7); // 花びらが開いたときだけ、中の目がのぞく
          break;
        }
        case 'dock': {
          const want = 0.07 + 0.05 * Math.sin(time * 2.2 + o.gid) + (1 - o.hp / o.hp0) * 0.75; s.open += (want - s.open) * (1 - Math.exp(-10 * F.dt));
          A.spr(c, 'dockBase', x, y, 0, gx, gy); flashOver(c, 'dockBase', x, y, 0, gx, gy, fl);
          const sx = 1 - s.open * 0.9;
          A.spr(c, 'dockDoorL', x - 8.4 * (1 - sx), y, 0, sx, 1); A.spr(c, 'dockDoorR', x + 8.4 * (1 - sx), y, 0, sx, 1);
          break;
        }
        case 'panel': {
          A.spr(c, 'panel', x, y, 0, gx, gy); flashOver(c, 'panel', x, y, 0, gx, gy, fl);
          const ch = g.chains[o.chainId];
          if (ch && ch.state === 'run') { const t = A.text(String(o.chainIdx + 1), 5, '#bff8ff'); c.drawImage(t, x - t.wu / 2, y - 12.5 - t.hu / 2, t.wu, t.hu); }
          break;
        }
        case 'core': {
          const ratio = o.hp / o.hp0, stage = ratio > 0.75 ? 0 : ratio > 0.5 ? 1 : ratio > 0.25 ? 2 : 3;
          if (s.stage2 === undefined) s.stage2 = stage;
          if (stage > s.stage2) { s.stage2 = stage; fx.debris(x, y, 14, 130, 0, 0, 1); fx.sparks(x, y, 26, 'pink', 170, 0.6, 8, 1); fx.ring(x, y, 'pink', 14, 60, 0.4, 0.8, 1); fx.addShake(2.2); } // 装甲が剥がれる
          coreSpikes(c, x, y, -time * 0.25, stage); // 171 回目: 外側をゆっくり回るトゲの輪（装甲がはがれるたびに 3 本ずつ折れる）
          A.spr(c, 'coreBase', x, y); flashOver(c, 'coreBase', x, y, 0, 1, 1, fl * 0.6);
          A.spr(c, 'coreArmor' + stage, x, y, time * 0.12); flashOver(c, 'coreArmor' + stage, x, y, time * 0.12, 1, 1, fl);
          A.spr(c, 'coreRingA', x, y, time * (0.9 + stage * 0.35)); A.spr(c, 'coreRingB', x, y, -time * (1.5 + stage * 0.5));
          const fa = 96 * D, tele = smooth(fa - 30, fa, o.fireT), pu = 1 + 0.07 * Math.sin(time * (5 + stage * 2)) + tele * 0.16;
          A.spr(c, 'coreNucleus', x, y, 0, pu); flashOver(c, 'coreNucleus', x, y, 0, pu, pu, fl);
          c.strokeStyle = 'rgba(8,2,8,.85)'; c.lineWidth = 2.6; c.beginPath(); c.arc(x, y, 25.6, 0, TAU); c.stroke();
          c.strokeStyle = '#ff8a3a'; /* 193 回目: 耐久の輪を桃色→橙（桃色の敵弾の中でコアの輪郭が紛れた） */ c.lineWidth = 1.5; c.beginPath(); c.arc(x, y, 25.6, -Math.PI / 2, -Math.PI / 2 + TAU * ratio); c.stroke();
          break;
        }
      }
      if (o.type !== 'panel' && o.hp <= o.hp0 / 2 && y > 0 && y < H) damage(c, s, x, y, o.r * 0.6, F, 1);
    }
    // 光るもの（加算）: 警告灯・誘導灯・回路を流れる光・核・シジルのかすかな光
    c.globalCompositeOperation = 'lighter';
    for (const s of sigils) { const y = F.sc - s.wy; if (y > -20 && y < H + 20) A.glow(c, 'white', s.x, y, 16, 0.3 * Math.max(0.3, 1 - s.t / 5)); }
    for (const o of g.ground.values()) {
      const x = o.x, y = F.sc - o.wy;
      if (o.type === 'sigil') { if (o.hidden) { const ph = (g.tick + F.a + o.gid * 37) % TUNING.sigil.hintEvery; if (ph < 26) { const k = Math.sin((ph / 26) * Math.PI); A.glow(c, 'white', x, y, 6 * k + 2, 0.34 * k); } } continue; }
      const s = gst.get(o.gid); if (!s) continue;
      const hurt = o.hp <= o.hp0 / 2;
      switch (o.type) {
        case 'turret': { for (let k = 0; k < 4; k++) { const a = k * TAU / 4 + TAU / 8, on = ((Math.floor(time * 3 + o.gid) + k) & 1) ? 1 : 0.15; A.glow(c, hurt ? 'orange' : 'red', x + Math.cos(a) * 7.9, y + Math.sin(a) * 7.9, 2.6, on); } A.glow(c, 'red', x, y, 5, 0.3); break; } /* 180 回目: 地上の標的は赤（空の敵のマゼンタ・紫と層で分ける。172 回目のマゼンタから変更） */
        case 'bunker': { A.glow(c, 'orange', x, y, 8 + s.open * 6, 0.25 + s.open * 0.6); for (let k = 0; k < 6; k++) { const a = k * TAU / 6; A.glow(c, 'red', x + Math.cos(a) * 10.4, y + Math.sin(a) * 10.4, 2.2, s.open > 0.3 ? (Math.sin(time * 26) > 0 ? 1 : 0.2) : 0.25); } break; }
        case 'dock': {
          const run = Math.floor(time * 9) % 6;
          for (let k = 0; k < 6; k++) { const lx = x - 7.5 + k * 3, on = k === run || k === (run + 3) % 6 ? 1 : 0.16; A.glow(c, 'gold', lx, y - 8.3, 1.9, on); A.glow(c, 'gold', x + 7.5 - k * 3, y + 8.3, 1.9, on); }
          A.glow(c, 'gold', x, y, 15 + 3 * Math.sin(time * 4), 0.3 + s.open * 0.5);
          /* 目じるし: ARC がまだ中にいる間、格納庫の上で金色の矢印がはねて「ここを撃つ」と教える（はじめて見た子にも目標がわかるように） */
          if (!g.partner && !(g.player && g.player.docked) && y > 14 && y < H - 10) { c.globalCompositeOperation = 'source-over'; dockMark(c, x, y - 21 - Math.abs(Math.sin(time * 4.2)) * 4, time); c.globalCompositeOperation = 'lighter'; }
          break;
        }
        case 'panel': {
          const ch = g.chains[o.chainId], cnt = ch ? ch.count : 0, col = CHAIN_COL[Math.min(8, cnt)], run = ch && ch.state === 'run';
          const t = (time * (0.7 + cnt * 0.18) + o.chainIdx * 0.13) % 1, nseg = PANEL_TRACE.length / 2 - 1, f = t * nseg, i = Math.min(nseg - 1, Math.floor(f)) * 2, u = f - i / 2;
          A.glow(c, col, x + lerp(PANEL_TRACE[i], PANEL_TRACE[i + 2], u), y + lerp(PANEL_TRACE[i + 1], PANEL_TRACE[i + 3], u), 2.6, 0.95);
          A.glow(c, col, x, y, run ? 12 + 2 * Math.sin(time * 10) : 9, run ? 0.5 : 0.2); break;
        }
        case 'core': { const ratio = o.hp / o.hp0, fa = 96 * fireMul(g), tele = smooth(fa - 30, fa, o.fireT); A.glow(c, 'orange', x, y, 17 + 3 * Math.sin(time * 6) + tele * 9, 0.45 + tele * 0.4); if (tele > 0.1) A.glow(c, 'white', x, y, 9 * tele, tele * 0.8);
          // 顔は光の上に描く（光に埋もれて目が見えなくならないように）
          c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1; coreFace(c, x, y, g.area, ratio > 0.75 ? 0 : ratio > 0.5 ? 1 : ratio > 0.25 ? 2 : 3, tele, (o.flash / 6) * 0.9, F); c.globalCompositeOperation = 'lighter';
          for (let k = 0; k < 8; k++) { const a = k * TAU / 8 + time * 0.12 + TAU / 16; A.glow(c, ratio < 0.5 ? 'red' : 'orange', x + Math.cos(a) * 19.8, y + Math.sin(a) * 19.8, 2, 0.4 + 0.4 * Math.sin(time * 5 + k)); }
          /* 104 回目: コアの迫力（大きな鼓動の波・地面を走る 4 本の光の筋・撃つ前に外から縮む輪）。弱るほど鼓動が速く赤くなる */
          { const beat = 1.7 - (1 - ratio) * 0.8, ph = (time % beat) / beat, hot = ratio < 0.5, cs = hot ? '255,70,60' : '255,140,60';
            c.lineWidth = 2.6 * (1 - ph) + 0.6; c.strokeStyle = `rgba(${cs},${(0.6 * (1 - ph) ** 1.5).toFixed(3)})`; c.beginPath(); c.arc(x, y, 27 + ph * 38, 0, TAU); c.stroke();
            for (let k = 0; k < 4; k++) { const a = k * TAU / 4 - time * 0.35, r0 = 28, r1 = 46 + 4 * Math.sin(time * 3 + k), q = 0.35 + 0.25 * Math.sin(time * 6 + k * 1.7);
              c.lineWidth = 2.2; c.strokeStyle = `rgba(${cs},${q.toFixed(3)})`; c.beginPath(); c.moveTo(x + Math.cos(a) * r0, y + Math.sin(a) * r0); c.lineTo(x + Math.cos(a) * r1, y + Math.sin(a) * r1); c.stroke(); } // 筋の先に光の玉は置かない（敵弾と紛らわしい）
            if (tele > 0.05) { c.lineWidth = 1.2 + tele * 1.4; c.strokeStyle = `rgba(255,240,250,${(0.25 + tele * 0.6).toFixed(3)})`; c.beginPath(); c.arc(x, y, 26 + (1 - tele) * 40, 0, TAU); c.stroke(); } }
          break; }
      }
      if (hurt && o.type !== 'panel') { c.globalAlpha = 0.55 + 0.35 * Math.sin(time * 23 + o.gid); const r = o.r * 0.95; c.drawImage(A.crack, x - r, y - r, r * 2, r * 2); }
    }
    c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
  }

  // 影: 空の物体は「地面の上にいるときだけ」やわらかい影を落とす（高さの手がかり）
  function shadow(c, x, y, r, sc) { const sx = x + 6, sy = y + 11, la = terrain.landAlpha(sx, sc - sy); if (la > 0.02) { c.globalAlpha = la * 0.62; c.drawImage(A.softDisc, sx - r * 1.15, sy - r * 0.8, r * 2.3, r * 1.6); } }

  // ── 空の敵 ──
  function drawAir(c, g, F) {
    const a = F.a, time = F.time, dt = F.dt, p = g.player;
    for (const e of g.enemies) shadow(c, lerp(e.px, e.x, a), lerp(e.py, e.y, a), e.r, F.sc);
    if (g.partner) shadow(c, lerp(g.partner.px, g.partner.x, a), lerp(g.partner.py, g.partner.y, a), 9, F.sc);
    if (p.alive) shadow(c, F.ppx, F.ppy, 11, F.sc);
    c.globalAlpha = 1; c.imageSmoothingQuality = 'high';
    // ジェミニの半身を結ぶエネルギーの糸
    for (const e of g.enemies) if (e.type === 'twinL') { const o = g.enemies.find((q) => q.type === 'twinR' && q.key === e.key); if (o) thread(c, lerp(e.px, e.x, a), lerp(e.py, e.y, a), lerp(o.px, o.x, a), lerp(o.py, o.y, a), time, e.mergeK || 0); }
    // 135 回目: 群れの反応（見た目だけ）。近くの機とは少し離れ合い、すぐ横を自機の弾が抜けると身をよじる。判定は sim の位置のまま
    const EN = g.enemies, kA = 1 - Math.exp(-8 * dt);
    for (const e of EN) {
      if (/^twin/.test(e.type)) continue;
      const s = eState(e); let ox = 0, oy = 0;
      for (const o of EN) { if (o === e || /^twin/.test(o.type)) continue; const dx = e.x - o.x, dy = e.y - o.y, d = Math.hypot(dx, dy); if (d > 0.01 && d < 28) { const k = (28 - d) / 28; ox += (dx / d) * k * k * 6; oy += (dy / d) * k * k * 4; } }
      for (const b of g.shots || []) { /* 158 回目: 紹介の絵（portrait）には弾がない */ const dx = e.x - b.x, dy = e.y - b.y; if (dy < -4 && dy > -26 && Math.abs(dx) < 16 && Math.abs(dx) > 3) ox += Math.sign(dx) * (16 - Math.abs(dx)) / 16 * 2.2; }
      const m = Math.hypot(ox, oy); if (m > 3.5) { ox *= 3.5 / m; oy *= 3.5 / m; }
      s.sx = (s.sx || 0) + (ox - (s.sx || 0)) * kA; s.sy = (s.sy || 0) + (oy - (s.sy || 0)) * kA;
    }
    for (let pass = 0; pass < 2; pass++) {
      if (pass) c.globalCompositeOperation = 'lighter';
      for (const e of g.enemies) {
        const s = eState(e), vx = (e.x - e.px) * 60, vy = (e.y - e.py) * 60, sp = Math.hypot(vx, vy), age = e.t + a, ph = e.id * 2.399;
        let x = lerp(e.px, e.x, a), y = lerp(e.py, e.y, a) - (e.flash / 6) * 1.3;
        if (!pass && s.kx) { const dk = Math.exp(-11 * dt); s.kx *= dk; s.ky *= dk; if (Math.abs(s.kx) + Math.abs(s.ky) < 0.02) s.kx = s.ky = 0; } x += (s.kx || 0) + (s.sx || 0); y += (s.ky || 0) + (s.sy || 0); // のけぞりは 0.2 秒ほどで戻る
        if (!/^twin/.test(e.type)) { const w = e.type === 'scout' ? 1.0 : 0.6; x += Math.sin(time * (1.5 + (e.id % 5) * 0.13) + ph) * w; y += Math.sin(time * (1.1 + (e.id % 3) * 0.17) + ph * 1.7) * w * 0.7; } // 130 回目: 編隊の各機に見た目だけの小さな揺れ（位相と速さを機ごとにずらす。判定は sim の位置のまま）
        // 登場: 縦に引き伸ばされた光から収束する
        if (!pass && (s.jv || s.jq)) { const h = Math.min(dt, 1 / 30); s.jv += (-(s.jq || 0) * 520 - s.jv * 15) * h; s.jq = clamp((s.jq || 0) + s.jv * h, -0.22, 0.22); if (Math.abs(s.jq) + Math.abs(s.jv) < 0.004) s.jq = s.jv = 0; } // 142 回目: 撃たれるとぷるんと つぶれて伸び、ばねで揺れて戻る
        // 145 回目: 重さと揚力。下へ加速すると縦に伸び、ブレーキ（上向きの加速）でふんわり縮む。速く落ちるほど伸びる（体積はほぼ保つ）
        const jq = s.jq || 0, lift = /^twin/.test(e.type) ? 0 : clamp((s.ay || 0) * 0.00045, -0.09, 0.09) + clamp((Math.abs(vy) - 90) / 900, 0, 0.1), kin = clamp(age / 14), ein = easeOut(kin), sx = lerp(0.3, 1, ein) * (1 + jq) / Math.sqrt(1 + lift), sy = lerp(2.4, 1, ein) * (1 - jq) * (1 + lift), fl = (e.flash / 6) * 0.9; s.lift = lift;
        if (!pass) {
          if (s.fresh) { s.fresh = false; if (age < 6 && e.mv !== 'merged') fx.warpIn(clamp(x, 4, W - 4), clamp(y, 2, H)); }
          s.recoil *= Math.exp(-9 * dt);
          c.globalAlpha = 0.35 + 0.65 * kin;
          { // 136 回目: 加速・減速の見た目。速度の変化（加速度）から、体を加速の向きへ傾け（ばねで少し行きすぎて戻る）、部品は遅れてついてくる。噴射炎は加速中に伸びる
            if (s.vx0 === undefined) { s.vx0 = vx; s.vy0 = vy; s.ln = 0; s.lv = 0; s.ax = 0; s.ay = 0; s.boost = 0; }
            const kv = 1 - Math.exp(-14 * dt), nvx = s.vx0 + (vx - s.vx0) * kv, nvy = s.vy0 + (vy - s.vy0) * kv;
            if (dt > 0) { const ka = 1 - Math.exp(-10 * dt); s.ax += ((nvx - s.vx0) / dt - s.ax) * ka; s.ay += ((nvy - s.vy0) / dt - s.ay) * ka; }
            s.vx0 = nvx; s.vy0 = nvy;
            const lt = clamp(-s.ax * 0.0016, -0.16, 0.16); s.lv += ((lt - s.ln) * 130 - s.lv * 8) * Math.min(dt, 0.05); s.ln += s.lv * Math.min(dt, 0.05);
            s.boost = clamp(Math.hypot(s.ax, s.ay) / 260);
          }
          const ln = /^twin/.test(e.type) ? 0 : s.ln, lgx = clamp(-s.ax * 0.006, -1.4, 1.4), lgy = clamp(-s.ay * 0.006, -1.4, 1.4), lcs = Math.cos(ln), lsn = Math.sin(ln);
          const rp = (ox, oy) => [x + (ox * lcs - oy * lsn) * sx + lgx, y + (ox * lsn + oy * lcs) * sy + lgy]; // 傾いた体に付いた部品の位置（少し遅れる）
          switch (e.type) {
            case 'scout': {
              s.rot += angDiff(s.rot, clamp(Math.atan2(vy || 1, vx) - Math.PI / 2, -0.8, 0.8) + Math.sin(time * 1.5 + ph) * 0.07) * (1 - Math.exp(-10 * dt)); // 揺れに合わせて少し首を振る
              A.spr(c, 'scout', x, y, s.rot + ln, sx, sy); flashOver(c, 'scout', x, y, s.rot + ln, sx, sy, fl); break;
            }
            case 'weaver': {
              const r = time * 8 + ph; /* 227 回目: 回転 13→8（速すぎて羽が残像に溶け、3 枚羽の形が読めなかった） */ c.globalAlpha *= 0.22; A.spr(c, 'weaverRotor', x, y, r - 0.5, sx, sy); c.globalAlpha = (0.35 + 0.65 * kin) * 0.4; A.spr(c, 'weaverRotor', x, y, r - 0.25, sx, sy); // 羽の残像
              c.globalAlpha = 0.35 + 0.65 * kin; A.spr(c, 'weaverRotor', x, y, r, sx, sy); A.spr(c, 'weaverHub', x, y, Math.sin(time * 2 + ph) * 0.3, sx, sy);
              flashOver(c, 'weaverRotor', x, y, r, sx, sy, fl); break;
            }
            case 'slicer': {
              const dir = vx > 0 ? 1 : -1, r = time * 15 * dir + ph;
              c.globalAlpha = 0.16; A.spr(c, 'slicerDisc', x - vx * 0.05, y - vy * 0.05, r - 0.8 * dir); c.globalAlpha = 0.3; A.spr(c, 'slicerDisc', x - vx * 0.025, y - vy * 0.025, r - 0.4 * dir); // 刃の光跡
              c.globalAlpha = 0.35 + 0.65 * kin; A.spr(c, 'slicerDisc', x, y, r, sx, sy); A.spr(c, 'slicerHub', x, y, 0, sx, sy);
              flashOver(c, 'slicerDisc', x, y, r, sx, sy, fl); break;
            }
            case 'gunner': {
              if (sp > 20) s.mv = true; else if (sp < 6 && s.mv) { s.mv = false; s.jv = (s.jv || 0) + 4.2; s.brace = (s.brace || 0) + 1; } // 144 回目: 止まるたびに足を踏ん張るように ずしんと沈む（ジェミニの半身と見分ける構え）
              const by = 4.4 - s.recoil * 2.4 + (s.jq || 0) * 6;
              for (const d of [-1, 1]) { const [bx, by2] = rp(d * 6.3, by); A.spr(c, 'gunBarrel', bx, by2, ln, sx, sy); }
              A.spr(c, 'gunner', x, y, ln, sx, sy); flashOver(c, 'gunner', x, y, ln, sx, sy, fl); break;
            }
            case 'spinner': {
              const r = time * 5.5 + ph; c.globalAlpha *= 0.3; A.spr(c, 'spinnerBlades', x, y, r - 0.3, sx, sy); c.globalAlpha = 0.35 + 0.65 * kin;
              A.spr(c, 'spinnerBlades', x, y, r, sx, sy); A.spr(c, 'spinnerCore', x, y, 0, sx * (1 + 0.12 * Math.sin(time * 7 + ph)));
              flashOver(c, 'spinnerBlades', x, y, r, sx, sy, fl); break;
            }
            case 'diver': {
              const diving = !e.telegraph && e.t >= (e.tele || 0), want = e.telegraph ? smooth(4, (e.tele || 40) - 6, age) : diving ? 1 : 0;
              s.fold += (want - s.fold) * (1 - Math.exp(-12 * dt));
              const tr = diving && sp > 20 ? clamp(Math.atan2(vy, vx) - Math.PI / 2, -0.9, 0.9) : 0; s.rot += angDiff(s.rot, tr) * (1 - Math.exp(-9 * dt));
              const shk = e.telegraph ? Math.sin(time * 70) * 0.35 * s.fold : 0; x += shk;
              if (sp > 110) { c.globalAlpha = 0.14; A.spr(c, 'diverBody', x - vx * 0.06, y - vy * 0.06, s.rot); c.globalAlpha = 0.28; A.spr(c, 'diverBody', x - vx * 0.03, y - vy * 0.03, s.rot); c.globalAlpha = 1; } // 突進の残像
              const cs = Math.cos(s.rot), sn = Math.sin(s.rot), wa = s.fold * 0.95;
              for (const d of [-1, 1]) { const lx = d * 2.3, ly = -1.4; A.spr(c, d < 0 ? 'diverWingL' : 'diverWingR', x + (lx * cs - ly * sn) * sx, y + (lx * sn + ly * cs) * sy, s.rot + d * wa, sx, sy); }
              A.spr(c, 'diverBody', x, y, s.rot, sx, sy); flashOver(c, 'diverBody', x, y, s.rot, sx, sy, fl); break;
            }
            case 'lancer': {
              const dep = smooth(24, 70, age), py = -2.4 + dep * 3.2 - s.recoil * 1.6, px = 8.6 + dep * 2.6;
              { const [ax0, ay0] = rp(-px, py), [ax1, ay1] = rp(px, py); A.spr(c, 'lancerPodL', ax0, ay0, ln, sx, sy); A.spr(c, 'lancerPodR', ax1, ay1, ln, sx, sy); }
              A.spr(c, 'lancer', x, y, ln, sx, sy); flashOver(c, 'lancer', x, y, ln, sx, sy, fl); break;
            }
            case 'twinL': case 'twinR': {
              const wob = Math.sin(time * 3 + ph) * 0.06 * (1 - (e.mergeK || 0)); A.spr(c, e.type, x, y, wob, sx, sy); flashOver(c, e.type, x, y, wob, sx, sy, fl);
              c.strokeStyle = 'rgba(255,79,168,.85)'; c.lineWidth = 0.9; c.beginPath(); c.arc(x, y, 13.2, -Math.PI / 2, -Math.PI / 2 + TAU * (1 - (e.mergeK || 0))); c.stroke(); break; // 合体までの残り
            }
            case 'twinM': {
              const kk = clamp(age / 22), sc2 = lerp(1.5, 1, easeOut(kk)); c.globalAlpha = 1;
              A.spr(c, 'twinRingB', x, y, -time * 1.1, sc2 * (1 + 0.5 * (1 - kk))); A.spr(c, 'twinRingA', x, y, time * 1.9, sc2);
              A.spr(c, 'twinCore', x, y, Math.sin(time * 0.8) * 0.2); flashOver(c, 'twinCore', x, y, Math.sin(time * 0.8) * 0.2, 1, 1, fl); flashOver(c, 'twinRingA', x, y, time * 1.9, sc2, sc2, fl * 0.7); break;
            }
          }
          c.globalAlpha = 0.35 + 0.65 * kin; face(c, e, s, x, y, sx, fl, F);
          c.globalAlpha = 1;
          if (e.hp0 > 1 && e.hp <= e.hp0 / 2 && y > 0) damage(c, s, x, y, e.r * 0.6, F, 0);
          if (e.telegraph) { const k = 0.5 + 0.5 * Math.sin(time * 36); c.globalAlpha = 0.55 + 0.45 * k; const rr = 15 - 3 * s.fold; c.drawImage(fx.rings.red, x - rr, y - rr, rr * 2, rr * 2); c.globalAlpha = 1; } // 突進の予告
        } else {
          // 光（加算）: 噴射炎・目・核・灯
          const fk = (0.85 + 0.15 * Math.sin(time * 50 + ph)) * (1 + 0.7 * (s.boost || 0)), fv = 'flameW' + ((time * 24 + e.id) % 3 | 0);
          switch (e.type) {
            case 'scout': flame(c, fv, x, y, 0, -8.6, s.rot, 0.8, 0.6 + sp * 0.006 * fk, sx, sy); A.glow(c, 'red', x + Math.sin(-s.rot) * 3.6, y + Math.cos(s.rot) * 3.6, 3.4, 0.65); break;
            case 'weaver': A.glow(c, 'purple', x, y, 5.5 + Math.sin(time * 8 + ph), 0.3); break; /* 192 回目: 中心の光は暗い紫で弱く（桃色・シアンの光る点が敵弾・味方の色と紛れた。顔が見えるので光で目立たせなくてよい） */
            case 'slicer': A.glow(c, 'purple', x, y, 5, 0.3); break;
            case 'gunner': flame(c, fv, x, y, -6.3, -10.8, 0, 0.9, 0.7 * fk, sx, sy); flame(c, fv, x, y, 6.3, -10.8, 0, 0.9, 0.7 * fk, sx, sy); A.glow(c, 'orange', x, y + 0.4, 5 + s.recoil * 4, 0.7); A.glow(c, 'red', x - 8.3, y + 1.8, 2.2, 0.5 + 0.5 * Math.sin(time * 9 + ph)); A.glow(c, 'red', x + 8.3, y + 1.8, 2.2, 0.5 - 0.5 * Math.sin(time * 9 + ph)); break;
            case 'spinner': A.glow(c, 'purple', x, y, 6 + 2 * Math.sin(time * 7 + ph), 0.3); break;
            case 'diver': { const cs = Math.cos(s.rot), sn = Math.sin(s.rot), L = Math.min(1.6, 0.7 + s.fold * 0.5 + sp * 0.012); /* 229 回目: 噴射の長さに上限（突進中に炎が胴の 2〜3 倍に伸び、細い胴が光に埋もれて見分けテストで確信度が低かった） */ flame(c, fv, x, y, -1.1, -10, s.rot, 0.75, L * fk, sx, sy); flame(c, fv, x, y, 1.1, -10, s.rot, 0.75, L * fk, sx, sy); A.glow(c, 'red', x - sn * 3.4, y + cs * 3.4, 2.6 + s.fold * 1.2, 0.35 + s.fold * 0.25); /* 229 回目: 胴の上の赤い光を小さく弱く（十字の形を光で塗りつぶさない） */ break; }
            case 'lancer': flame(c, fv, x, y, -4.3, -16, 0, 1, 0.9 * fk, sx, sy); flame(c, fv, x, y, 4.3, -16, 0, 1, 0.9 * fk, sx, sy); A.glow(c, 'gold', x, y + 13, 5 + 1.5 * Math.sin(time * 6), 0.75); A.glow(c, 'yellow', x - 11.8, y - 8.6, 2.6, Math.sin(time * 5 + ph) > 0 ? 0.9 : 0.2); A.glow(c, 'yellow', x + 11.8, y - 8.6, 2.6, Math.sin(time * 5 + ph) > 0 ? 0.2 : 0.9); A.glow(c, 'yellow', x, y - 3.6, 3, 0.4 + 0.3 * Math.sin(time * 11)); break;
            case 'twinL': case 'twinR': { const d = e.type === 'twinL' ? 1 : -1, k = e.mergeK || 0; A.glow(c, 'purple', x + d * 1.5, y, 6 + k * 6 + Math.sin(time * 9) * 1, 0.3 + k * 0.4); A.glow(c, 'red', x - d * 4, y, 3.4, 0.8); break; }
            case 'twinM': A.glow(c, 'purple', x, y, 9 + 2 * Math.sin(time * 7), 0.35); break;
          }
          if (kin < 1) A.glow(c, 'white', x, y, e.r * (2.4 - kin), (1 - kin) * 0.8);
          if (e.hp0 > 1 && e.hp <= e.hp0 / 2) { c.globalAlpha = 0.5 + 0.4 * Math.sin(time * 27 + ph); const r = e.r * 1.05; c.drawImage(A.crack, x - r, y - r, r * 2, r * 2); }
        }
      }
    }
    c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
  }
  // 推進炎（本体の回転に合わせ、噴射口から後ろへ伸ばす）。len で伸び縮み
  function flame(c, key, x, y, lx, ly, rot, w, len, sx = 1, sy = 1) {
    const cs = Math.cos(rot), sn = Math.sin(rot), ox = lx, oy = ly - 5 * len;
    c.globalAlpha = 1; A.draw(c, A.get(key), x + (ox * cs - oy * sn) * sx, y + (ox * sn + oy * cs) * sy, rot + Math.PI, w * sx, len * sy);
  }
  // エネルギーの糸（ゆらぐ折れ線。太い桃色 → 細い白）
  function thread(c, x0, y0, x1, y1, time, k) {
    const n = 9, dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy) || 1, nx = -dy / len, ny = dx / len, amp = Math.min(7, len * 0.06) * (1 - k * 0.5);
    for (let pass = 0; pass < 2; pass++) {
      c.strokeStyle = pass ? 'rgba(255,240,250,.95)' : 'rgba(255,79,168,.5)'; c.lineWidth = pass ? Math.max(1 / R.K, 0.4) : 1.6 + k * 1.4; c.beginPath(); c.moveTo(x0, y0);
      for (let i = 1; i < n; i++) { const t = i / n, w = Math.sin(t * Math.PI) * amp * (Math.sin(time * 31 + i * 2.1) * 0.6 + Math.sin(time * 17 + i * 4.7) * 0.4); c.lineTo(x0 + dx * t + nx * w, y0 + dy * t + ny * w); }
      c.lineTo(x1, y1); c.stroke();
    }
  }

  const WHITE = [255, 255, 255], MADW = [255, 217, 208];
  const easeMood = (v, want, dt) => (dt > 0 && v !== undefined ? v + (want - v) * (1 - Math.exp(-dt / 0.11)) : want); // 時定数 0.11 秒: 0.25 秒で約 9 割
  const moodC = (k, a, b) => `rgb(${Math.round(a[0] + (b[0] - a[0]) * k)},${Math.round(a[1] + (b[1] - a[1]) * k)},${Math.round(a[2] + (b[2] - a[2]) * k)})`;
  const hexRgb = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  const coreMood = { game: {}, port: {} }, arcMood = { game: {}, port: {} };
  // ── 敵の顔つき: 種類ごとに目の数・位置・大きさが違う。自機を目で追い、撃たれると目をつぶる ──
  // ── 敵の顔つき: 種類ごとに目の数・位置・大きさが違う（並びは faces.js）。自機を目で追い、撃たれると目をつぶる ──
  /* 203 回目: 一つ目の顔プレート。スライサー=逆三角の盾、スピナー=六角、ウィーバー=楕円。縁は種類ごとの色（atlas の輪郭線の色に合わせる） */
  const VISOR_EDGE = { scout: '#5a447e', diver: '#8a2a1c', gunner: '#4c4822', lancer: '#2c3039' }; /* 220 回目: 二つ目の顔の縁＝機体の暗い面の色 */
  const PLATE_EDGE = { slicer: '#c0783a', spinner: '#a890b8', weaver: '#8a4ab0' };
  const facePlate = (c, type, cy, rx, ry) => { c.beginPath();
    if (type === 'slicer') { c.moveTo(-rx * 1.15, cy - ry * 0.75); c.lineTo(rx * 1.15, cy - ry * 0.75); c.lineTo(rx * 0.75, cy + ry * 0.45); c.lineTo(0, cy + ry * 1.05); c.lineTo(-rx * 0.75, cy + ry * 0.45); c.closePath(); }
    else if (type === 'spinner') { for (let k = 0; k < 6; k++) { const a = (k * TAU) / 6 + TAU / 12; c[k ? 'lineTo' : 'moveTo'](Math.cos(a) * rx * 1.12, cy + Math.sin(a) * ry * 0.95); } c.closePath(); }
    else c.ellipse(0, cy, rx, ry, 0, 0, TAU); };
  const PUPIL = { /* 207 回目: slicer の横の細い瞳も外す（プレイ中は白目だけが「白い塊」に見えた。丸い瞳で一つ目と読ませる） */ /* 196 回目: spinner の縦の細い瞳は「赤い印」に見えて目と読めなかったので丸に戻す */ twinL: 'o', twinR: 'o', twinM: 'o' };
  function face(c, e, s, x, y, sc, fl, F) {
    const eyes = eyeLayout(e.type, F.portrait); if (!eyes) return;
    const rot = (e.type === 'scout' || e.type === 'diver' ? s.rot || 0 : 0) + (e.type === 'diver' || /^twin/.test(e.type) ? 0 : s.ln || 0), cs = Math.cos(rot), sn = Math.sin(rot), two = eyes.length > 1;
    const m = s.mk = easeMood(s.mk, e.telegraph ? 1 : 0, F.dt), mad = m > 0.5; // 134 回目: 怒り顔へ 約 0.25 秒かけて移る（白目・瞳の色、まゆの角度を補間）
    if (!two && !/^twin/.test(e.type)) { const [, py0, pr0] = eyes[0]; /* 187 回目: 一つ目の敵は顔の後ろに暗い顔プレート（目と口をひとまとまりの「顔」として背景・体から抜く） */
      c.save(); c.translate(x, y); c.rotate(rot); c.scale(sc, sc); facePlate(c, e.type, py0 + pr0 * 0.55, pr0 * 1.6, pr0 * 2.15); /* 203 回目: 顔プレートの形と縁の色を種類ごとに（円盤型の雑魚がどれも同じ顔に見えた） */
      c.fillStyle = '#1a0a24'; c.fill(); c.lineWidth = pr0 * 0.34; c.strokeStyle = PLATE_EDGE[e.type] || '#6a3a88'; c.stroke(); c.lineWidth = pr0 * 0.1; c.strokeStyle = 'rgba(255,255,255,.35)'; c.stroke(); c.restore(); } /* 221 回目: 縁を太く＋内側に細い光の線（二つ目の風防と同じ作りに揃える） */
    else if (two) { const hx = Math.abs(eyes[1][0] - eyes[0][0]) / 2, ey0 = eyes[0][1], er = eyes[0][2]; /* 191 回目: 二つ目の敵にも暗い仮面（目と口をひとまとまりの顔に。一つ目の敵とそろえる） */
      c.save(); c.translate(x, y); c.rotate(rot); c.scale(sc, sc); { const w = hx + er * 1.45, t = ey0 - er * 1.35, b = ey0 + er * 2.4; c.beginPath(); c.moveTo(-w, t + er * 0.5); c.quadraticCurveTo(0, t - er * 0.5, w, t + er * 0.5); c.lineTo(w * 0.82, b - er * 0.7); c.quadraticCurveTo(0, b + er * 0.5, -w * 0.82, b - er * 0.7); c.closePath(); } /* 220 回目: 楕円のシール→機首に埋め込んだ風防の形（上は機体の線に沿う弧、下はすぼまる）。縁は機体の色で太く（貼り付け感を消す） */
      c.fillStyle = '#1a0a24'; c.fill(); c.lineWidth = er * 0.42; c.strokeStyle = VISOR_EDGE[e.type] || '#6a3a88'; c.stroke(); c.lineWidth = er * 0.12; c.strokeStyle = 'rgba(255,255,255,.35)'; c.stroke(); c.restore(); } /* 189 回目: 縁を桃色→暗い紫（桃色の縁＋白い目が桃色の敵弾に似て見えた） */
    for (const [ex0, ey0, r0] of eyes) {
      const ex = x + (ex0 * cs - ey0 * sn) * sc, ey = y + (ex0 * sn + ey0 * cs) * sc, r = r0 * sc, dx = F.ppx - ex, dy = F.ppy - ey, d = Math.hypot(dx, dy) || 1, sd = Math.sign(ex0);
      c.fillStyle = '#0a0612'; c.beginPath(); c.arc(ex, ey, r * 1.22, 0, TAU); c.fill();
      if (fl > 0.25) { c.strokeStyle = '#fff'; c.lineWidth = r * 0.4; c.lineCap = 'round'; c.beginPath(); c.moveTo(ex - r * 0.7, ey - r * 0.5); c.lineTo(ex + r * 0.5, ey); c.lineTo(ex - r * 0.7, ey + r * 0.5); c.stroke(); continue; } // 撃たれた: ぎゅっと目をつぶる
      c.fillStyle = moodC(m, WHITE, MADW); c.beginPath(); c.arc(ex, ey, r * (1 + 0.08 * m), 0, TAU); c.fill();
      c.fillStyle = F.portrait ? moodC(m, [120, 14, 30], [208, 24, 24]) : moodC(m, [64, 4, 16], [196, 18, 20]); /* 188 回目: プレイ中は瞳を暗く大きく（小さくても「にらむ目」に読める）。158 回目: ふだんの瞳も暗い赤（味方の ARC の丸い青い目と分ける） */ c.beginPath();
      { const pxp = ex + (dx / d) * r * 0.42, pyp = ey + (dy / d) * r * 0.42, ps = PUPIL[e.type]; /* 186 回目: 種類ごとに瞳の形を変える（spinner は縦の細い瞳、slicer は横、twin は輪）。小さくても種類の個性が出る */
        if (ps === 'v') c.ellipse(pxp, pyp, r * 0.2, r * 0.62, -rot, 0, TAU); else if (ps === 'h') c.ellipse(pxp, pyp, r * 0.62, r * 0.2, -rot, 0, TAU); else c.arc(pxp, pyp, r * (F.portrait ? 0.5 : 0.6), 0, TAU);
        c.fill(); if (ps === 'o') { c.fillStyle = moodC(m, WHITE, MADW); c.beginPath(); c.arc(pxp, pyp, r * 0.22, 0, TAU); c.fill(); } }
      c.fillStyle = '#fff'; c.beginPath(); c.arc(ex + (dx / d) * r * 0.42 - r * 0.18, ey + (dy / d) * r * 0.42 - r * 0.2, r * 0.16, 0, TAU); c.fill();
      if (!two) { c.save(); c.beginPath(); c.arc(ex, ey, r * 1.22, 0, TAU); c.clip(); const lt = ey - r * lerp(0.42, 0.12, m); c.fillStyle = '#0a0612'; c.beginPath(); c.moveTo(ex - r * 1.3, lt - r * 0.18); c.lineTo(ex + r * 1.3, lt + r * 0.18 * (m * 2 - 1)); c.lineTo(ex + r * 1.3, ey - r * 1.4); c.lineTo(ex - r * 1.3, ey - r * 1.4); c.closePath(); c.fill(); c.restore(); } // 169 回目: 一つ目の敵にも上まぶた（半分閉じた鋭い目。突進・射撃の前はさらに下がる）。二つ目の敵のまゆと目の描き方をそろえる
      if (!two && !/^twin/.test(e.type)) { const by = ey - r * lerp(1.42, 1.22, m), bd = r * lerp(0.32, 0.55, m); c.strokeStyle = '#e8c4f6'; c.lineCap = 'round'; c.lineWidth = r * 0.3; c.beginPath(); c.moveTo(ex - r * 1.05, by - bd); c.lineTo(ex, by + bd * 0.35); c.lineTo(ex + r * 1.05, by - bd); c.stroke(); } /* 205 回目: 一つ目の雑魚にも明るい V 字の怒り眉（機体型の二つ目と顔の作りを揃える。撃つ前はもっと怒る） */
      if (e.type === 'gunner') { c.save(); c.beginPath(); c.arc(ex, ey, r * 1.05, 0, TAU); c.clip(); c.fillStyle = '#0a0612'; c.fillRect(ex - r * 1.2, ey - r * 1.3, r * 2.4, r * lerp(1.05, 1.2, m)); c.strokeStyle = '#e8c4f6'; c.lineWidth = r * 0.22; c.beginPath(); c.moveTo(ex - r * 1.1, ey - r * 1.3 + r * lerp(1.05, 1.2, m)); c.lineTo(ex + r * 1.1, ey - r * 1.3 + r * lerp(1.05, 1.2, m)); c.stroke(); c.restore(); } /* 209 回目: ガンナーはまぶたを半分下ろしたにらむ半目（表情を種類ごとに。縁は明るい線で小さくても読める） */
      if (two) { const sb = e.type === 'scout' && m < 0.5 ? -sd : sd; /* 208 回目: スカウトはふだん外側が下がるおびえ眉（全員同じ怒り顔だった。撃つ前は怒る） */ c.fillStyle = '#0a0612'; c.beginPath(); c.moveTo(ex - sb * r * 1.3, ey - r * lerp(0.3, -0.05, m)); c.lineTo(ex + sb * r * 1.3, ey - r * 1.5); c.lineTo(ex - sb * r * 1.3, ey - r * 1.5); c.closePath(); c.fill(); } // まゆ（内側が下がる: 158 回目 ふだんからつり目ぎみの敵の顔に。突進の前はもっと怒る）
    }
    /* 183 回目: 口（目だけでは感情が読めなかった）。ふだんは牙 2 本の への字、撃つ前は開いて中が光る、撃たれたらぎざぎざ */
    { const r = Math.min(...eyes.map((e) => e[2])), ey = Math.max(...eyes.map((e) => e[1])), w = two ? Math.abs(eyes[1][0] - eyes[0][0]) * 0.95 : r * 1.5, my = ey + r * (two ? 1.75 : 1.5), h = r * 0.55 * (1 + 1.5 * m);
      c.save(); c.translate(x, y); c.rotate(rot); c.scale(sc, sc); c.lineJoin = 'round';
      if (fl > 0.25) { c.strokeStyle = F.portrait ? '#2a0718' : '#f6d8ec'; c.lineWidth = r * 0.3; c.beginPath(); for (let k = 0; k <= 4; k++) { const px = -w / 2 + (w * k) / 4, py = my + (k & 1 ? -1 : 1) * r * 0.18; k ? c.lineTo(px, py) : c.moveTo(px, py); } c.stroke(); }
      else if (!F.portrait && m < 0.25 && e.type === 'weaver') { c.strokeStyle = '#e8c4f6'; c.lineCap = 'round'; c.lineWidth = r * 0.36; c.beginPath(); c.moveTo(-w * 0.5, my - r * 0.25); c.quadraticCurveTo(0, my + r * 0.55, w * 0.5, my - r * 0.25); c.stroke(); c.fillStyle = '#fff'; c.beginPath(); c.moveTo(w * 0.22, my + r * 0.12); c.lineTo(w * 0.34, my + r * 0.05); c.lineTo(w * 0.27, my + r * 0.42); c.closePath(); c.fill(); } /* 221 回目: ウィーバーはにやり顔（上向きの口＋片方の牙。表情を種類ごとに） */
      else if (!F.portrait && m < 0.25 && e.type === 'diver') { c.fillStyle = '#e8c4f6'; c.beginPath(); c.ellipse(0, my, r * 0.62, r * 0.55, 0, 0, TAU); c.fill(); c.fillStyle = '#3a0a1c'; c.beginPath(); c.ellipse(0, my + r * 0.06, r * 0.38, r * 0.33, 0, 0, TAU); c.fill(); } /* 208 回目: ダイバーはふだんから叫ぶ「お」の口（突撃機らしさ。表情を種類ごとに） */
      else if (!F.portrait && m < 0.25) { c.strokeStyle = '#e8c4f6'; /* 204 回目: 暗い顔プレートの上で暗い口が見えなかった → 明るい藤色の太線に */ c.lineCap = 'round'; c.lineWidth = r * 0.38; c.beginPath(); c.moveTo(-w * 0.45, my + r * 0.22); c.quadraticCurveTo(0, my - r * 0.4, w * 0.45, my + r * 0.22); c.stroke(); } /* 189 回目: プレイ中のふだんの口は太いへの字 1 本（細かい牙は数 px でつぶれて読めなかった）。予告で開く口・紹介の絵は従来どおり */
      else {
        c.beginPath(); c.moveTo(-w / 2, my + r * 0.18); c.quadraticCurveTo(0, my - r * 0.42, w / 2, my + r * 0.18); c.quadraticCurveTo(0, my - r * 0.42 + h * 1.6, -w / 2, my + r * 0.18); c.closePath();
        c.fillStyle = '#2a0718'; c.fill(); c.strokeStyle = '#ff9ad0'; c.lineWidth = r * 0.14; c.stroke();
        if (m > 0.25) { const ga = c.globalAlpha; c.globalAlpha = ga * Math.min(1, (m - 0.25) * 2); c.fillStyle = '#ff7a30'; c.beginPath(); c.arc(0, my - r * 0.1 + h * 0.45, h * 0.32, 0, TAU); c.fill(); c.globalAlpha = ga; }
        c.fillStyle = '#fff8fc'; for (const sx2 of [-1, 1]) { const fx = sx2 * w * 0.24, fy = my - r * 0.42 * (1 - (2 * fx / w) ** 2) * 0.5 + r * 0.05; c.beginPath(); c.moveTo(fx - r * 0.2, fy); c.lineTo(fx + r * 0.2, fy); c.lineTo(fx, fy + r * 0.38); c.closePath(); c.fill(); }
      }
      c.restore(); }
  }

  // ── エリアコアの顔: エリアごとに目の数が違う「そのエリアの主」。はじめは眠そうで、装甲がはがれるほど目をむいて怒る ──
  const CORE_EYES = [[[-4.3, -0.4, 3.3], [4.3, -0.4, 3.3]], [[0, 0, 5.6]], [[-4.6, 0.6, 3], [4.6, 0.6, 3]], [[-5, 1.4, 2.6], [5, 1.4, 2.6], [0, -4.2, 3]],
    [[-4.3, -0.4, 3.3], [4.3, -0.4, 3.3]], [[0, 0, 5.6]], [[-4.6, 0.6, 3], [4.6, 0.6, 3]], [[-5, 1.4, 2.6], [5, 1.4, 2.6], [0, -4.2, 3]]];
  const CORE_IRIS = ['#8a8f9c', '#2aa6e0', '#e0531c', '#2fae4a', '#3f9a3a', '#d09a10', '#7a3fd0', '#e03a8c'];
  function coreFace(c, x, y, area, stage, tele, fl, F) {
    const st = coreMood[F.portrait ? 'port' : 'game'], m = st.mk = easeMood(st.mk, tele > 0.3 ? 1 : 0, F.dt), a = (st.a = easeMood(st.a, stage / 3, F.dt)); // 怒り・まぶたの段階も なめらかに移る
    for (const [ex0, ey0, r] of CORE_EYES[area % 8]) {
      const ex = x + ex0, ey = y + ey0, dx = F.ppx - ex, dy = F.ppy - ey, d = Math.hypot(dx, dy) || 1, sd = Math.sign(ex0);
      c.strokeStyle = 'rgba(255,214,236,.8)'; c.lineWidth = r * 0.14; c.beginPath(); c.arc(ex, ey, r * 1.27, 0, TAU); c.stroke(); /* 190 回目: 目の外に淡い縁（紫の顔の上で暗い目の輪郭が沈んでいた） */
      c.fillStyle = '#12040e'; c.beginPath(); c.arc(ex, ey, r * 1.2, 0, TAU); c.fill();
      if (fl > 0.25) { c.strokeStyle = '#fff'; c.lineWidth = r * 0.36; c.lineCap = 'round'; c.beginPath(); c.moveTo(ex - r * 0.7, ey - r * 0.5); c.lineTo(ex + r * 0.5, ey); c.lineTo(ex - r * 0.7, ey + r * 0.5); c.stroke(); continue; } // 撃たれた: ぎゅっと目をつぶる
      c.fillStyle = moodC(m, WHITE, MADW); c.beginPath(); c.arc(ex, ey, r, 0, TAU); c.fill();
      const px = ex + (dx / d) * r * 0.4, py = ey + (dy / d) * r * 0.4;
      c.fillStyle = moodC(m, hexRgb(CORE_IRIS[area % 8]), [208, 24, 24]); c.beginPath(); c.arc(px, py, r * 0.58, 0, TAU); c.fill();
      c.fillStyle = '#12040e'; c.beginPath(); c.arc(px, py, r * (0.3 - 0.1 * a), 0, TAU); c.fill();
      c.fillStyle = '#fff'; c.beginPath(); c.arc(px - r * 0.2, py - r * 0.22, r * 0.15, 0, TAU); c.fill();
      // まぶた: 眠そう（平ら）→ 怒り（内側が下がる）。ひとつ目は開いていく
      const yo = ey - r * (sd ? lerp(0.3, 1.25, a) : lerp(0.3, 0.95, a)), yi = ey - r * (sd ? lerp(0.3, -0.05, a) : lerp(0.3, 0.95, a));
      c.fillStyle = '#12040e'; c.beginPath(); c.moveTo(ex - r * 1.3, ey - r * 1.5); c.lineTo(ex + r * 1.3, ey - r * 1.5); c.lineTo(ex + r * 1.3, sd > 0 ? yo : yi); c.lineTo(ex - r * 1.3, sd < 0 ? yo : yi); c.closePath(); c.fill();
    }
    /* 184 回目: コアの口（敵の口の 2.5 倍ほど）。眠そうな間はへの字、装甲が半分はがれたら上下の歯を食いしばる、撃つ前は開いて中が光る、撃たれたらぎざぎざ */
    { const eyes = CORE_EYES[area % 8], r = 3, my = Math.max(...eyes.map((e) => e[1] + e[2])) + 3.6, w = 10, h = 2.2 + 3.2 * m, mx = x, myy = y + my;
      c.save(); c.lineJoin = 'round';
      if (fl > 0.25) { c.strokeStyle = '#12040e'; c.lineWidth = 1.1; c.beginPath(); for (let k = 0; k <= 6; k++) { const px = mx - w / 2 + (w * k) / 6, py = myy + (k & 1 ? -0.7 : 0.7); k ? c.lineTo(px, py) : c.moveTo(px, py); } c.stroke(); }
      else {
        const top = myy - 1.2 * (1 - m), bot = myy + h - 1.2;
        c.beginPath(); c.moveTo(mx - w / 2, myy + 0.6); c.quadraticCurveTo(mx, top - 1.4, mx + w / 2, myy + 0.6); c.quadraticCurveTo(mx, bot + 1.4, mx - w / 2, myy + 0.6); c.closePath();
        c.fillStyle = '#2a0718'; c.fill(); c.strokeStyle = '#ff9ad0'; c.lineWidth = 0.45; c.stroke();
        if (m > 0.25) { const ga = c.globalAlpha; c.globalAlpha = ga * Math.min(1, (m - 0.25) * 2); c.fillStyle = '#ff3d8a'; c.beginPath(); c.arc(mx, (top + bot) / 2 + 0.4, h * 0.3, 0, TAU); c.fill(); c.globalAlpha = ga; }
        c.save(); c.clip(); c.fillStyle = '#fff8fc';
        if (a > 0.5 && m < 0.5) { for (let k = 0; k < 5; k++) { const tx = mx - w * 0.36 + (w * 0.72 * k) / 4; c.fillRect(tx - 0.7, top - 2, 1.25, (myy - top) + 2.4); c.fillRect(tx - 0.7, myy + 0.6, 1.25, 3); } } // 食いしばった歯
        else for (const sx2 of [-1, 1]) { const fx = mx + sx2 * w * 0.22; c.beginPath(); c.moveTo(fx - 0.8, top - 2); c.lineTo(fx + 0.8, top - 2); c.lineTo(fx, top + 1.3); c.closePath(); c.fill(); } // 牙 2 本
        c.restore();
      }
      c.restore(); }
  }

  // ── 支援機 ARC ──
  // 129 回目: 待機の動き。呼吸（3.4 秒ごとに少しふくらむ）に加えて、ばらついた間隔（約 2〜6 秒）で「見回す」「くるっと回る」「ぴょこっと跳ねる」
  const hsh = (k) => { const v = Math.sin(k * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };
  function arcIdle(t) {
    const out = { rot: 0, dy: 0, sq: 1, look: null, br: 1 + 0.035 * Math.sin(t * Math.PI * 2 / 3.4) };
    let at = 1.4, k = 0;
    while (k < 400) { const kind = ['look', 'hop', 'spin'][(k + (hsh(k + 7) < 0.3 ? 1 : 0)) % 3], len = kind === 'look' ? 1.3 : kind === 'spin' ? 0.75 : 0.5;
      if (t < at) break;
      if (t < at + len) { const u = (t - at) / len;
        if (kind === 'look') out.look = Math.sin(u * Math.PI * 2) * Math.sin(u * Math.PI); // 左 → 右へ目を動かす
        else if (kind === 'spin') { const e = u < 0.5 ? 2 * u * u : 1 - 2 * (1 - u) * (1 - u); out.rot = e * Math.PI * 2 * (hsh(k) < 0.5 ? 1 : -1); out.sq = 1 - 0.12 * Math.sin(u * Math.PI); }
        else { out.dy = -Math.sin(u * Math.PI) * 3.2; out.sq = u < 0.15 ? 1 - u * 0.8 : u > 0.85 ? 1 - (1 - u) * 0.8 : 1.04; } // ため → 跳ぶ → 着地で少しつぶれる
        break; }
      at += len + 1.8 + hsh(k) * 3.7; k++; }
    return out;
  }
  // 141 回目: ARC の頭のやわらかいアンテナ。4 つの点をつないだ鎖（ベルレ積分）で、動くと遅れてしなり、止まると揺れ戻して まっすぐ上へ戻る
  const ants = { game: { p: null }, port: { p: null } };
  function arcAntenna(c, ax, ay, dt, k, time, port) {
    const ant = ants[port ? 'port' : 'game'];
    const N = 4, L = 2.1 * k;
    if (!ant.p || dt <= 0 || dt > 0.25 || Math.hypot(ant.p[0][0] - ax, ant.p[0][1] - ay) > 40) ant.p = Array.from({ length: N }, (_, i) => [ax, ay - i * L, ax, ay - i * L]);
    const P = ant.p, h = Math.min(dt, 1 / 30);
    P[0][0] = ax; P[0][1] = ay;
    for (let i = 1; i < N; i++) { const q = P[i], dm = Math.exp(-6.5 * h), vx = (q[0] - q[2]) * dm, vy = (q[1] - q[3]) * dm; q[2] = q[0]; q[3] = q[1]; const K = 420 / i; q[0] += vx + (ax - q[0]) * K * h * h; q[1] += vy + ((ay - i * L) - q[1]) * K * h * h; } // まっすぐ上へ戻ろうとする弾性
    for (let it = 0; it < 2; it++) for (let i = 1; i < N; i++) { const a = P[i - 1], b = P[i], dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 1, f = (d - L) / d; if (i === 1) { b[0] -= dx * f; b[1] -= dy * f; } else { a[0] += dx * f * 0.5; a[1] += dy * f * 0.5; b[0] -= dx * f * 0.5; b[1] -= dy * f * 0.5; } }
    c.strokeStyle = '#c99a2e'; c.lineWidth = 0.55; c.lineCap = 'round'; c.beginPath(); c.moveTo(P[0][0], P[0][1]); for (let i = 1; i < N; i++) c.lineTo(P[i][0], P[i][1]); c.stroke();
    const t = P[N - 1]; c.fillStyle = '#ffe9a8'; c.beginPath(); c.arc(t[0], t[1], 0.75 * k, 0, TAU); c.fill();
    c.globalCompositeOperation = 'lighter'; A.glow(c, 'gold', t[0], t[1], 2.4 * k, 0.45 + 0.2 * Math.sin(time * 6)); c.globalCompositeOperation = 'source-over';
  }
  function drawPartner(c, g, F) {
    const q = g.partner; if (!q) return;
    const x = lerp(q.px, q.x, F.a), y = lerp(q.py, q.y, F.a), time = F.time, kin = Math.min(1, easeBack(clamp((q.t + F.a) / 16))), leaving = q.t >= TUNING.partner.life;
    c.imageSmoothingQuality = 'high';
    // 誘導の光の筋（自機へ向かう点線が流れる）
    if (g.player.alive && !leaving) {
      const dx = F.ppx - x, dy = F.ppy - y, d = Math.hypot(dx, dy), nn = Math.floor(d / 6);
      c.globalCompositeOperation = 'lighter';
      for (let i = 1; i < nn; i++) { const t = (i + (time * 3) % 1) / nn; A.glow(c, 'gold', x + dx * t, y + dy * t, 1.5, 0.5 * Math.sin(t * Math.PI)); }
      c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
    }
    const idl = leaving ? { rot: 0, dy: 0, sq: 1, look: null, br: 1 } : arcIdle((q.t + F.a) / 60), ay = y + idl.dy, arot = Math.sin(time * 2.2) * 0.12 + idl.rot, ak = kin * idl.br;
    arcAntenna(c, x, ay - 6 * idl.sq * ak, F.dt, ak, time, F.portrait); // 141 回目: 頭のアンテナ（揺れ物）
    A.spr(c, 'arcRing', x, ay, time * 2.4, ak); A.spr(c, 'arc', x, ay, arot, ak / idl.sq ** 0.5, ak * idl.sq); // 141 回目の修正: A.spr は setTransform で置くので、canvas の translate の中では盤面の左上に描かれていた（129 回目から胴体が消えていた）
    { // ARC の顔: 自機を目で追う・まばたき・近づくと笑う・去るときはしょんぼり
      const dx = F.ppx - x, dy = F.ppy - y, d = Math.hypot(dx, dy) || 1, look = Math.min(1, d / 40); let lx = (dx / d) * 0.9 * look, ly = (dy / d) * 0.55 * look;
      const near = g.player.alive && !leaving && d < TUNING.partner.dockR * 2.2, bl = blinkAt(time, 0.11) ? 0.15 : 1;
      if (idl.look !== null && !near) { lx = idl.look * 1.0; ly = -0.15; } // 見回すあいだは自機から目をそらす
      const am = arcMood[F.portrait ? 'port' : 'game'], hk = (am.h = easeMood(am.h, near ? 1 : 0, F.dt)), sk = (am.s = easeMood(am.s, leaving || !g.player.alive ? 1 : 0, F.dt)), ek = Math.max(hk, sk), su = (am.u = easeMood(am.u, !F.portrait && q.t < 50 && !near ? 1 : 0, F.dt)); // 146 回目: 助け出された直後は びっくり（目を見開いて口が「お」）、自機がやられると しょんぼり // 134 回目: にっこり・しょんぼりへ 約 0.25 秒かけて移る
      c.save(); c.translate(x, ay); c.scale(1 / idl.sq ** 0.5, idl.sq); c.rotate(arot); c.scale(ak, ak); c.lineCap = 'round';
      for (const sd of [-1, 1]) {
        const ex = sd * 1.9 + lx, ey = -0.3 + ly;
        const op = (1 - ek) * bl, es = 1 + 0.5 * su; // びっくりの間は目が大きく、ひとみ（光）は小さく // 丸い目は細くなりながら消え、そのあとに にっこり・しょんぼりの線が濃くなる
        if (op > 0.04) { c.fillStyle = '#7fe9ff'; c.beginPath(); c.ellipse(ex, ey - 0.2 * su, 0.95 * es, 1.25 * op * es, 0, 0, TAU); c.fill(); c.fillStyle = '#ffffff'; c.beginPath(); c.arc(ex - 0.28, ey - 0.4 * op - 0.2 * su, (1 - 0.35 * su) * 0.32 * op, 0, TAU); c.fill(); }
        const ha = clamp((hk - 0.3) / 0.6), sa = clamp((sk - 0.3) / 0.6);
        if (ha > 0) { c.globalAlpha = ha; c.strokeStyle = '#bff6ff'; c.lineWidth = 0.75; c.beginPath(); c.arc(ex, ey + 0.5, 1.05, Math.PI * 1.12, Math.PI * 1.88); c.stroke(); c.globalAlpha = 1; } // にっこり
        if (sa > 0) { c.globalAlpha = sa; c.strokeStyle = '#8fc4e0'; c.lineWidth = 0.7; c.beginPath(); c.moveTo(ex - 0.9, ey - sd * 0.35); c.lineTo(ex + 0.9, ey + sd * 0.35); c.stroke(); c.globalAlpha = 1; } // しょんぼり
      }
      const ms = mouthShape(F.talk), tk = ms.mo > su * 0.75, mo = tk ? ms.mo : su * 0.75, mw = tk ? ms.w : SHAPE.o[0], mh = tk ? ms.h : SHAPE.o[1]; // びっくりの「お」の口
      if (mo > 0.05) { const rw = (0.7 + mo * 0.25) * mw * 1.2, rh = ((0.2 + mo * 0.7) * mh + 0.08) * 1.2; c.fillStyle = '#7fe9ff'; c.beginPath(); c.ellipse(lx, 1.5 + ly, rw, rh, 0, 0, TAU); c.fill(); c.fillStyle = '#0a2a3a'; c.beginPath(); c.ellipse(lx, 1.5 + ly + 0.1, rw * 0.6, rh * 0.55, 0, 0, TAU); c.fill(); if (!F.portrait && tk && ms.v) { mouthLog.push([ms.v, +rw.toFixed(2), +rh.toFixed(2)]); if (mouthLog.length > 600) mouthLog.shift(); } } // 話しているあいだは口が動く（母音で形が変わる）
      else if (hk > 0.05) { c.globalAlpha = hk; c.strokeStyle = '#bff6ff'; c.lineWidth = 0.45; c.beginPath(); c.arc(lx, 1.2 + ly, 0.8 * (0.5 + 0.5 * hk), Math.PI * 0.15, Math.PI * 0.85); c.stroke(); c.globalAlpha = 1; } // 口（笑うほど広がる）
      c.restore();
    }
    c.globalCompositeOperation = 'lighter';
    A.glow(c, 'gold', x, y + 6, 9 + 2.5 * Math.sin(time * 9), 0.3); // 顔が白く飛ばないよう、光は弱く・下寄りに
    for (const d of [-1, 1]) { c.globalAlpha = 1; A.draw(c, A.get('flameW' + ((time * 24 + d + 1) % 3 | 0)), x + d * 6.6, y + 7 + 5 * 0.6, 0, 0.7, 0.6); }
    c.globalAlpha = 0.3 + 0.25 * Math.sin(time * 6); const rr = TUNING.partner.dockR; c.drawImage(fx.rings.gold, x - rr * 1.12, y - rr * 1.12, rr * 2.24, rr * 2.24); // 合体できる範囲
    // 道しるべ: 自機から ARC へ流れる金色の「く」の字（はなれているときだけ）。「あそこへ行けば合体できる」を標準でも伝える
    const pl = g.player;
    if (pl.alive && !leaving && q.t > 24) {
      const ax = lerp(pl.px, pl.x, F.a), ay = lerp(pl.py, pl.y, F.a), gx = x - ax, gy = y - ay, gd = Math.hypot(gx, gy);
      if (gd > rr * 2) {
        const ux = gx / gd, uy = gy / gd, flow = (time * 1.8) % 1, n = Math.min(6, Math.floor((gd - rr - 12) / 9));
        c.strokeStyle = '#ffd166'; c.lineWidth = 1.5; c.lineCap = 'round'; c.lineJoin = 'round';
        for (let i = 0; i < n; i++) {
          const sd = 13 + (i + flow) * 9, cx = ax + ux * sd, cy = ay + uy * sd, w = 3.2;
          c.globalAlpha = 0.85 * Math.min(1, (i + flow) / 1.2, (n - i - flow) / 1.2);
          c.beginPath(); c.moveTo(cx - ux * w - uy * w, cy - uy * w + ux * w); c.lineTo(cx, cy); c.lineTo(cx - ux * w + uy * w, cy - uy * w - ux * w); c.stroke();
        }
      }
    }
    c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
  }

  // ── 自機と自機の弾 ──
  function drawShots(c, g, F) {
    c.imageSmoothingQuality = 'high';
    const docked = g.player.docked, key = A.get(docked ? 'shotD' : 'shot');
    for (const s of g.shots) A.draw(c, key, lerp(s.px, s.x, F.a), lerp(s.py, s.y, F.a), s.vx ? Math.atan2(s.vx, -s.vy) : 0);
    c.globalCompositeOperation = 'lighter';
    for (const s of g.shots) A.glow(c, docked ? 'gold' : 'cyan', lerp(s.px, s.x, F.a), lerp(s.py, s.y, F.a) - 5, 4.2, 0.55);
    c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
  }
  function drawPlayer(c, g, F, hitbox) {
    const p = g.player, dt = F.dt, time = F.time, x = F.ppx, y = F.ppy;
    if (pl.wasDocked && !p.docked && !R.low) wrecks.push({ key: 'gear4', x: F.ppx, y: F.ppy, vx: (p.x - p.px) * 20, vy: 60, rot: 0, vr: (Math.random() < 0.5 ? -1 : 1) * 2.4, t: 0, T: 1.2, sm: 0 }); // 151 回目: 合体が解けた（やられた・身代わり）ときは、増設の翼が回りながら落ちていく（1 コマで消さない）
    pl.wasDocked = p.docked;
    if (!p.alive) { pl.had = false; for (const t of pl.tr) t.n = 0; return; }
    const vx = (p.x - p.px) * 60, vy = (p.y - p.py) * 60;
    // 傾きと推力は実時間のばね（60Hz の段つきを出さない）
    { // 152 回目: 傾きを ばねに（動き出しは少し遅れて深く傾き、止まると反対へ少し行きすぎてから水平に戻る。以前は指数で行きすぎがなかった）
      const h = Math.min(dt, 1 / 30); pl.bv = (pl.bv || 0) + ((clamp(vx / TUNING.player.speed, -1, 1) - pl.bank) * 150 - (pl.bv || 0) * 11) * h; pl.bank = clamp(pl.bank + pl.bv * h, -1.15, 1.15);
    }
    const wantT = p.entering > 0 ? 2.1 : clamp(1 - vy / TUNING.player.speed * 0.55, 0.45, 1.6);
    pl.thrust += (wantT - pl.thrust) * (1 - Math.exp(-9 * dt)); pl.muzzle = Math.max(0, pl.muzzle - dt);
    { // 132 回目: 前後の沈み込み。縦の速さが変わると機首が下がる（加速）・上がる（減速）。ばねで少し行き過ぎてから戻る（位置のルールは変えない）
      const want = clamp(-vy / TUNING.player.speed, -1, 1), h = Math.min(dt, 1 / 30); pl.pv = (pl.pv || 0) + ((want - (pl.pt || 0)) * 160 - (pl.pv || 0) * 13) * h; pl.pt = (pl.pt || 0) + pl.pv * h;
    }
    { // 139 回目: 切り返しのため。横の向きが逆になった瞬間に、機体が新しい向きへ ひねりを入れ（約 6°）、ばねで行きすぎてから戻る。8 方向の踏み替えでも同じ
      const sv = Math.abs(vx) > TUNING.player.speed * 0.4 ? Math.sign(vx) : 0, h = Math.min(dt, 1 / 30);
      if (sv && pl.lsv && sv !== pl.lsv) { pl.yv = (pl.yv || 0) + sv * 5; pl.rev = (pl.rev || 0) + 1; } // 右へ切り返すと時計回りへ ひねる
      if (sv) pl.lsv = sv;
      pl.yv = (pl.yv || 0) + (-(pl.yr || 0) * 260 - (pl.yv || 0) * 15) * h; pl.yr = clamp((pl.yr || 0) + pl.yv * h, -0.14, 0.14);
    }
    const pitchS = 1 - clamp(pl.pv * 0.012, -0.07, 0.07); // 速さが増えている間は縮み（機首が下がって見える）、減っている間は伸びる
    const bi = clamp(Math.round((pl.bank + 1) * (BANKS - 1) / 2), 0, BANKS - 1), b = (bi - 4) / 4;
    const kx = (v) => v * (v >= 0 ? (b > 0 ? 1 - 0.4 * b : 1 + 0.12 * b) : (b < 0 ? 1 + 0.4 * b : 1 - 0.12 * b));
    const blink = p.invuln > 0 ? 0.62 + 0.38 * Math.sin(time * 47) : 1;
    // 軌跡（推進の光と、傾けたときの翼端の細い筋）
    const drift = 60 + pl.thrust * 50, minW = 1 / R.K;
    if (!pl.had) { pl.had = true; for (const t of pl.tr) t.n = 0; }
    trailPush(pl.tr[0], x + kx(-1.65), y + 13, dt, drift); trailPush(pl.tr[1], x + kx(1.65), y + 13, dt, drift);
    trailPush(pl.tr[2], x + kx(-14.2), y + 9, dt, drift * 1.4); trailPush(pl.tr[3], x + kx(14.2), y + 9, dt, drift * 1.4);
    c.globalCompositeOperation = 'lighter'; c.lineCap = 'round';
    c.strokeStyle = p.docked ? '#ffd890' : '#5ac8ff'; trailDraw(c, pl.tr[0], 1.5, 0.5 * blink, minW); trailDraw(c, pl.tr[1], 1.5, 0.5 * blink, minW);
    const wt = clamp(Math.abs(pl.bank) * 1.6 - 0.25) + (p.entering > 0 ? 0.5 : 0);
    if (wt > 0.02) { c.strokeStyle = '#dff4ff'; trailDraw(c, pl.tr[2], 0.35, 0.6 * wt * blink, minW); trailDraw(c, pl.tr[3], 0.35, 0.6 * wt * blink, minW); }
    // 推進炎（白い芯・青い外炎。前進で伸び、後退で縮む）
    const fk = pl.thrust * (0.86 + 0.14 * Math.sin(time * 61) + 0.06 * Math.sin(time * 143)), fv = (time * 30) % 3 | 0;
    c.globalAlpha = blink;
    A.glow(c, 'cyan', x, y + 13, 7 + 3 * pl.thrust, 0.45 * blink);
    for (const d of [-1, 1]) { const fx0 = x + kx(d * 1.65); c.globalAlpha = blink; A.draw(c, A.get('flame' + fv), fx0, y + 12.2 + 5 * fk, 0, 0.82, fk); }
    const dk = p.dockAnim > 0 ? 1 - p.dockAnim / TUNING.partner.dockTicks : 1, din = easeOut(clamp(dk / 0.42));
    if (p.docked) for (const d of [-1, 1]) { c.globalAlpha = blink * din; A.draw(c, A.get('flameW' + ((fv + 1) % 3)), x + kx(d * 17.4) * (1 + (1 - din) * 1.3), y + 12.6 + 4 * fk, 0, 0.75, fk * 0.8); }
    c.globalCompositeOperation = 'source-over';
    // 本体（傾きの段階ごとの絵）と合体の装備（左右から引き寄せられて噛み合う）
    c.imageSmoothingQuality = 'high'; c.globalAlpha = blink;
    A.spr(c, 'ship' + bi, x, y, pl.yr || 0, 1, pitchS);
    if (p.docked) { c.globalAlpha = blink * clamp(dk * 5); A.spr(c, 'gear' + bi, x, y, pl.yr || 0, 1 + (1 - din) * 1.3, pitchS); }
    if (p.docked && dk > 0.42) { // 合体中は自機の後ろに ARC の顔がのぞく（まばたき・撃つと目を細める）
      const fy = y + 8.6, bl2 = blinkAt(time, 0.11) || pl.muzzle > 0.03 ? 0.35 : 1; c.globalAlpha = blink;
      c.fillStyle = '#1a1208'; c.beginPath(); c.ellipse(x, fy, 3.5, 2.5, 0, 0, TAU); c.fill(); c.fillStyle = '#e2a93a'; c.beginPath(); c.ellipse(x, fy, 3.1, 2.1, 0, 0, TAU); c.fill();
      c.fillStyle = '#081426'; c.beginPath(); c.ellipse(x, fy, 2.5, 1.5, 0, 0, TAU); c.fill();
      c.fillStyle = '#7fe9ff'; for (const sd of [-1, 1]) { c.beginPath(); c.ellipse(x + sd * 1.05 - b * 0.15, fy, 0.5, 0.7 * bl2, 0, 0, TAU); c.fill(); }
      { const ms = mouthShape(F.talk), mo = ms.mo; if (mo > 0.05) { c.fillStyle = '#7fe9ff'; c.beginPath(); c.ellipse(x - b * 0.15, fy + 1.0, 0.45 * ms.w, (0.1 + mo * 0.35) * ms.h + 0.04, 0, 0, TAU); c.fill(); } } // 合体中に話すときも口が動く
    }
    c.globalCompositeOperation = 'lighter';
    A.glow(c, 'cyan', x - b * 0.3, y + 0.4, 3.4 + 0.5 * Math.sin(time * 6), 0.6 * blink);
    if (p.docked && dk < 1) { const k = Math.sin(clamp((dk - 0.3) / 0.7) * Math.PI); for (const d of [-1, 1]) A.glow(c, 'gold', x + kx(d * 13.1), y + 7, 6 * k, k); } // 接合部が光る
    if (p.docked) for (const d of [-1, 1]) A.glow(c, 'gold', x + kx(d * 13.1), y + 7.3, 2.6, 0.4 + 0.25 * Math.sin(time * 8));
    if (pl.muzzle > 0) { const k = pl.muzzle / 0.07; if (p.docked) { for (const d of [-1, 0, 1]) A.glow(c, 'gold', x + kx(d * 7), y - (d ? 12 : 16), 5.5 * k, 0.9 * k); } else A.glow(c, 'cyan', x, y - 16, 5.5 * k, 0.95 * k); } // 砲口炎
    if (p.invuln > 0) { c.globalAlpha = 0.3 + 0.2 * Math.sin(time * 12); c.drawImage(fx.rings.cyan, x - 17, y - 17, 34, 34); }
    c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
    if (hitbox) { c.strokeStyle = '#00ff88'; c.lineWidth = 0.5; c.beginPath(); c.arc(x, y, TUNING.player.hitR, 0, TAU); c.stroke(); }
  }
  // タイトル画面の自機（ゆっくり左右に振れる）
  function drawAttractShip(c, F) {
    const time = F.time, x = W / 2 + Math.sin(time * 0.6) * 46, y = H * 0.935 + Math.sin(time * 0.9) * 2.5, vx = Math.cos(time * 0.6) * 46 * 0.6;
    pl.bank += (clamp(vx / 30, -1, 1) - pl.bank) * (1 - Math.exp(-6 * F.dt));
    const bi = clamp(Math.round((pl.bank + 1) * 4), 0, 8), fk = 1.1 * (0.86 + 0.14 * Math.sin(time * 61)), fv = (time * 30) % 3 | 0, S = 1.1; // タイトルの項目や操作の説明に重ならないよう、盤面のいちばん下を小さめに飛ぶ
    trailPush(pl.tr[0], x - 1.65 * S, y + 13 * S, F.dt, 110); trailPush(pl.tr[1], x + 1.65 * S, y + 13 * S, F.dt, 110);
    c.globalCompositeOperation = 'lighter'; c.strokeStyle = '#5ac8ff'; trailDraw(c, pl.tr[0], 2, 0.5, 1 / R.K); trailDraw(c, pl.tr[1], 2, 0.5, 1 / R.K);
    A.glow(c, 'cyan', x, y + 13 * S, 16, 0.5);
    for (const d of [-1, 1]) { c.globalAlpha = 1; A.draw(c, A.get('flame' + fv), x + d * 1.65 * S, y + (12.2 + 5 * fk) * S, 0, 0.82 * S, fk * S); }
    c.globalCompositeOperation = 'source-over'; c.imageSmoothingQuality = 'high'; A.spr(c, 'ship' + bi, x, y, 0, S);
    c.globalCompositeOperation = 'lighter'; A.glow(c, 'cyan', x, y + 0.6, 5.5, 0.6); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
  }

  // ── 敵弾（いちばん上に描く。暗い縁 → 桃色 → 白い芯。出現でふくらみ、脈動する）──
  /* 102 回目: 敵弾のまわりの暗い影（桃色のにじみが紫・赤の空に溶けて、色の差が 66〜67 に落ちていた。弾のすぐ外を暗くして背景から切り離す） */
  let shade = null;
  function shadeSpr() { if (shade) return shade; const n = 64; shade = document.createElement('canvas'); shade.width = shade.height = n; const x = shade.getContext('2d'), gr = x.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2); gr.addColorStop(0, 'rgba(6,4,14,0.9)'); gr.addColorStop(0.5, 'rgba(6,4,14,0.6)'); gr.addColorStop(1, 'rgba(6,4,14,0)'); x.fillStyle = gr; x.fillRect(0, 0, n, n); return shade; }
  function drawBullets(c, g, F, hitbox) {
    const K = R.K, time = F.time, bs = A.get('bullet');
    { const sp = shadeSpr(); c.globalAlpha = 0.9; for (const b of g.bullets) { const x = lerp(b.px, b.x, F.a), y = lerp(b.py, b.y, F.a), r = b.r * 4.4; c.drawImage(sp, x - r, y - r, r * 2, r * 2); } c.globalAlpha = 1; }
    c.imageSmoothingQuality = 'high'; c.globalCompositeOperation = 'lighter';
    for (const b of g.bullets) { // 尾と光のにじみ（弾そのものより下）
      const x = lerp(b.px, b.x, F.a), y = lerp(b.py, b.y, F.a), v = Math.hypot(b.vx, b.vy), len = v * 0.075, ang = Math.atan2(b.vy, b.vx), cs = Math.cos(ang) * K, sn = Math.sin(ang) * K;
      c.globalAlpha = 0.55; c.setTransform(cs, sn, -sn, cs, R.bx + x * K, R.by + y * K); c.drawImage(fx.streaks.pink, -len, -2.1, len, 4.2);
    }
    c.setTransform(K, 0, 0, K, R.bx, R.by);
    for (const b of g.bullets) A.glow(c, 'pink', lerp(b.px, b.x, F.a), lerp(b.py, b.y, F.a), 7, 0.4);
    c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
    let i = 0;
    for (const b of g.bullets) {
      const x = lerp(b.px, b.x, F.a), y = lerp(b.py, b.y, F.a), age = g.tick - (b.born || 0) + F.a, grow = age < 9 ? easeBack(clamp(age / 9)) * (1 + 0.35 * Math.sin(clamp(age / 9) * Math.PI)) : 1;
      const s = (b.r / 2.4) * Math.max(0.2, grow) * (1 + 0.08 * Math.sin(time * 15 + i++ * 1.7));
      A.draw(c, bs, x, y, 0, s);
      if (age < 16) { const k = age / 16; c.globalAlpha = 0.9 * (1 - k); c.strokeStyle = '#fff4b8'; c.lineWidth = 1.1 * (1 - k) + 0.3; c.beginPath(); c.arc(x, y, b.r * (1.6 + 2.6 * k), 0, TAU); c.stroke(); c.globalAlpha = 1; } /* 222 回目: 撃った瞬間に黄白の光の輪（弾が敵の目と重なって「目か弾か」分からないと外部レビュー。輪で「いま撃った弾」と読ませる） */
    }
    if (hitbox) { c.strokeStyle = '#00ff88'; c.lineWidth = 0.3; for (const b of g.bullets) { c.beginPath(); c.arc(b.x, b.y, b.r, 0, TAU); c.stroke(); } }
  }
  function drawHitboxes(c, g) {
    c.strokeStyle = 'rgba(255,255,0,.85)'; c.lineWidth = 0.4;
    for (const e of g.enemies) { c.beginPath(); c.arc(e.x, e.y, e.r, 0, TAU); c.stroke(); }
    for (const o of g.ground.values()) { c.beginPath(); c.arc(o.x, o.y, o.r, 0, TAU); c.stroke(); }
  }

  // ── できごと → 演出 ──
  function onEvents(evs, g) {
    for (const e of evs) {
      switch (e.t) {
        case 'shot': pl.muzzle = 0.07; break;
        case 'hit': { fx.hitSpark(e.x, e.y + (e.air ? 3 : 2), e.air);
          if (e.gid !== undefined) { const gs0 = gst.get(e.gid); if (gs0) gs0.jv = (gs0.jv || 0) + 4; }
          const st = e.id !== undefined && est.get(e.id); // 133 回目: 撃たれた向き（自機 → 敵）に少しのけぞる。連続で当たるほど強く、最大 3u
          if (st) { const dx = e.x - g.player.x, dy = e.y - g.player.y, d = Math.hypot(dx, dy) || 1, pw = g.player.docked ? 1.5 : 1, k = Math.min(3 * pw, Math.hypot(st.kx || 0, st.ky || 0) + 1.4 * pw); st.kx = (dx / d) * k; st.ky = (dy / d) * k; st.rot += Math.sign(dx || 1) * 0.16 * pw; st.jv = (st.jv || 0) + 5.5 * pw; knockLog.push(+k.toFixed(2)); if (knockLog.length > 400) knockLog.shift(); } // 153 回目: 合体中の太い弾は 1.5 倍のけぞらせる（攻撃の強さで のけぞりが変わる）
          break; }
        case 'kill': {
          if (e.type === 'core') { fx.coreBlast(e.x, e.y); terrain.scorch(e.x, e.wy, 46); break; }
          fx.explode(e.x, e.y, e.r, { ground: e.ground, big: e.big, vx: e.vx, vy: e.vy, col: KILL_COL[e.type], gold: e.type === 'dock' });
          if (!e.ground) for (const o of g.enemies) { if (o.id === e.id || /^twin/.test(o.type)) continue; const dx = o.x - e.x, dy = o.y - e.y, d = Math.hypot(dx, dy); if (d < 1 || d > 42) continue; const st = est.get(o.id); if (!st) continue; const k = (1 - d / 42) * (e.big ? 4.5 : 3); st.kx = (st.kx || 0) + (dx / d) * k; st.ky = (st.ky || 0) + (dy / d) * k; st.jv = (st.jv || 0) + 2.5 * (1 - d / 42); st.scare = (st.scare || 0) + 1; flinchN++; } // 148 回目: 仲間がやられると、近くの機は爆風から のけぞって身をすくめる（群れの反応。見た目だけ）
          if (!e.ground && WRECK[e.type] && !R.low) wrecks.push({ key: WRECK[e.type], x: e.x, y: e.y, vx: (e.vx || 0) * 0.35, vy: (e.vy || 0) * 0.35, rot: 0, vr: (Math.random() < 0.5 ? -1 : 1) * (3 + Math.random() * 3), t: 0, T: e.big ? 1.1 : 0.8, sm: 0 }); // 140 回目: 残骸が回りながら地面へ落ちる
          if (e.ground) { terrain.scorch(e.x, e.wy ?? g.scroll - e.y, e.r * (e.big ? 2.3 : 1.8)); if (e.type === 'dock') fx.goldBurst(e.x, e.y, 20, 1); }
          break;
        }
        case 'die': fx.playerDeath(e.x, e.y); break;
        case 'respawn': fx.ring(TUNING.player.startX, TUNING.player.startY, 'cyan', 40, 8, 0.4, 0.7); break;
        case 'dock': fx.dockBurst(e.x, e.y); break;
        case 'guard': fx.goldBurst(e.x, e.y, 26, 0); fx.ring(e.x, e.y, 'gold', 6, 44, 0.5, 1); break;
        case 'partnerFree': fx.goldBurst(e.x, e.y, 22, 0); fx.ring(e.x, e.y, 'gold', 4, 30, 0.45, 0.9); break;
        case 'twinAppear': fx.glowPuff(4, 70, 'pink', 6, 30, 0.5, 0.8); fx.glowPuff(W - 4, 70, 'pink', 6, 30, 0.5, 0.8); break;
        case 'twinBreak': fx.ring(e.x, e.y, 'pink', 6, 70, 0.6, 1); fx.ring(120, 70, 'white', 6, 100, 0.8, 0.8); fx.sparks(e.x, e.y, 44, 'pink', 220, 0.9, 10); fx.addFlash(0.26, '255,220,240'); fx.addShake(3); break;
        case 'twinLocked': fx.ring(e.x, e.y, 'pink', 46, 8, 0.25, 0.9); fx.later(0.2, () => { fx.ring(e.x, e.y, 'pink', 8, 60, 0.5, 1); fx.glowPuff(e.x, e.y, 'white', 10, 44, 0.2, 1); }); fx.sparks(e.x, e.y, 26, 'pink', 150, 0.6, 8); fx.addShake(2.4); fx.addFlash(0.12, '255,200,235'); break;
        case 'chainStep': { const col = CHAIN_COL[Math.min(8, e.n)]; fx.sparks(e.x, e.y, 8 + e.n * 2, col, 90 + e.n * 12, 0.45, 6, 1); fx.ring(e.x, e.y, col, 4, 16 + e.n * 2.5, 0.32, 0.9, 1); break; }
        case 'chainBonus': fx.sparks(e.x, e.y, 54, 'cyan', 220, 0.9, 10, 1); fx.sparks(e.x, e.y, 30, 'white', 150, 0.8, 8, 1); for (let i = 0; i < 3; i++) fx.later(i * 0.12, () => fx.ring(e.x, e.y, i ? 'cyan' : 'white', 6, 70 + i * 26, 0.6, 0.9, 1)); fx.addFlash(0.2, '200,250,255'); break;
        case 'chainFail': fx.pop(e.x, e.y, 'CHAIN BREAK', '#ff8fa3', false); break;
        case 'sigilPing': fx.ring(e.x, e.y, 'white', 2, 12, 0.3, 0.8, 1); fx.sparks(e.x, e.y, 5, 'white', 60, 0.3, 4, 1); break;
        case 'sigil': fx.sparks(e.x, e.y, 60, 'white', 190, 1, 9, 1); fx.ring(e.x, e.y, 'white', 4, 80, 0.8, 1, 1); fx.ring(e.x, e.y, 'cyan', 4, 50, 0.5, 0.8, 1); fx.addFlash(0.2); sigils.push({ x: e.x, wy: e.wy, t: 0 }); break;
        case 'dive': fx.glowPuff(e.x, e.y, 'red', 8, 22, 0.25, 0.8); break;
        case 'extend': fx.pop(g.player.x, g.player.y - 24, 'EXTEND +1', '#8affc1', true); fx.ring(g.player.x, g.player.y, 'green', 6, 50, 0.6, 0.9); break;
        case 'score': fx.pop(e.x, e.y, (e.label ? e.label + ' ' : '') + e.pts, e.pts >= 1000 ? '#ffd166' : '#eef4ff', e.pts >= 1000); break;
      }
    }
  }
  // ── キャラクター紹介の絵: ゲーム中と同じ描き方で 1 体だけを px 四方の canvas に描く ──
  const PORT = { ship: 21, arc: 15, scout: 13, weaver: 13, slicer: 13, gunner: 16, spinner: 13, diver: 15, lancer: 23, twinM: 21, core: 38, dock: 17, relay: 25 }; // 半分の高さに収める大きさ（論理 px）
  function portrait(c, kind, px, time) {
    const k = px / 2 / (PORT[kind] || 16), bob = Math.sin(time * 1.6 + kind.length) * 0.8;
    const F = { a: 0, time, dt: 1 / 60, portrait: true, sc: 1e6, ppx: Math.sin(time * 0.7) * 30, ppy: 40 }; // 目は、ゆっくり左右に動く点を追う
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, px, px); c.setTransform(k, 0, 0, k, px / 2, px / 2);
    const K0 = R.K, bx0 = R.bx, by0 = R.by; R.K = k; R.bx = R.by = px / 2; // 回転つきの描画は R の座標系を使うので、描くあいだだけ差し替える
    if (kind === 'ship') {
      const fk = 0.9 * (0.86 + 0.14 * Math.sin(time * 61)), fv = (time * 30) % 3 | 0;
      c.globalCompositeOperation = 'lighter'; for (const d of [-1, 1]) A.draw(c, A.get('flame' + fv), d * 1.65, bob + 12.2 + 5 * fk, 0, 0.82, fk);
      c.globalCompositeOperation = 'source-over'; c.imageSmoothingQuality = 'high'; A.spr(c, 'ship4', 0, bob, 0, 1);
      c.globalCompositeOperation = 'lighter'; A.glow(c, 'cyan', 0, bob + 0.6, 5.5, 0.6); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
    } else if (kind === 'relay') { // 合体した姿: 自機の左右に ARC の装備、後ろに ARC の顔
      const fk = 0.9 * (0.86 + 0.14 * Math.sin(time * 61)), fv = (time * 30) % 3 | 0, y = bob, fy = y + 8.6, bl = (time * 0.37 + 0.2) % 1 < 0.035 ? 0.35 : 1;
      c.globalCompositeOperation = 'lighter'; for (const d of [-1, 1]) { A.draw(c, A.get('flame' + fv), d * 1.65, y + 12.2 + 5 * fk, 0, 0.82, fk); A.draw(c, A.get('flameW' + ((fv + 1) % 3)), d * 17.4, y + 12.6 + 4 * fk, 0, 0.75, fk * 0.8); }
      c.globalCompositeOperation = 'source-over'; c.imageSmoothingQuality = 'high'; A.spr(c, 'ship4', 0, y, 0, 1); A.spr(c, 'gear4', 0, y, 0, 1, 1);
      c.fillStyle = '#1a1208'; c.beginPath(); c.ellipse(0, fy, 3.5, 2.5, 0, 0, TAU); c.fill(); c.fillStyle = '#e2a93a'; c.beginPath(); c.ellipse(0, fy, 3.1, 2.1, 0, 0, TAU); c.fill();
      c.fillStyle = '#081426'; c.beginPath(); c.ellipse(0, fy, 2.5, 1.5, 0, 0, TAU); c.fill(); c.fillStyle = '#7fe9ff'; for (const sd of [-1, 1]) { c.beginPath(); c.ellipse(sd * 1.05, fy, 0.5, 0.7 * bl, 0, 0, TAU); c.fill(); }
      c.globalCompositeOperation = 'lighter'; A.glow(c, 'cyan', 0, y + 0.6, 5.5, 0.6); for (const d of [-1, 1]) A.glow(c, 'gold', d * 13.1, y + 7.3, 3.2, 0.5 + 0.25 * Math.sin(time * 8)); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
    } else if (kind === 'core') { // エリアコア（エリア 1 の顔）。ときどき怒って光る
      const tele = time % 6 > 4.6 ? 1 : 0, y = bob * 0.6;
      c.imageSmoothingQuality = 'high'; coreSpikes(c, 0, y, -time * 0.25, 0); A.spr(c, 'coreBase', 0, y); A.spr(c, 'coreArmor0', 0, y, time * 0.12);
      A.spr(c, 'coreRingA', 0, y, time * 0.9); A.spr(c, 'coreRingB', 0, y, -time * 1.5); A.spr(c, 'coreNucleus', 0, y, 0, 1 + 0.07 * Math.sin(time * 5) + tele * 0.16);
      c.globalCompositeOperation = 'lighter'; A.glow(c, 'orange', 0, y, 17 + 3 * Math.sin(time * 6) + tele * 9, 0.4 + tele * 0.4);
      c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1; coreFace(c, 0, y, 0, 0, tele, 0, F);
    } else if (kind === 'dock') { // 金色の格納庫。とびらが ゆっくり開いたり閉じたりする
      const open = 0.12 + 0.3 * (0.5 + 0.5 * Math.sin(time * 1.3)), sx = 1 - open * 0.9;
      c.imageSmoothingQuality = 'high'; A.spr(c, 'dockBase', 0, 0); A.spr(c, 'dockDoorL', -8.4 * (1 - sx), 0, 0, sx, 1); A.spr(c, 'dockDoorR', 8.4 * (1 - sx), 0, 0, sx, 1);
      c.globalCompositeOperation = 'lighter'; A.glow(c, 'gold', 0, 0, 15 + 3 * Math.sin(time * 4), 0.3 + open * 0.5); c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
    } else if (kind === 'arc') {
      drawPartner(c, { partner: { x: 0, y: bob, px: 0, py: bob, t: 100 }, player: { alive: true } }, { ...F, ppx: Math.sin(time * 0.7) * 6, ppy: 9 }); // 近くにいるので、にっこり
    } else {
      const tele = kind === 'diver' && time % 5 > 3.6 ? 1 : 0; // ダイバーはときどき赤く怒る
      const e = { id: -1 - Object.keys(PORT).indexOf(kind), type: kind, x: 0, y: bob, px: 0, py: bob, r: 0, t: 100, flash: 0, hp: 9, hp0: 9, telegraph: tele, tele: 40, mv: 'merged' };
      drawAir(c, { enemies: [e], partner: null, player: { alive: false } }, F);
    }
    R.K = K0; R.bx = bx0; R.by = by0;
    c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
  }

  return { reset, onTick, onEvents, drawGround, drawAir, drawPartner, drawShots, drawPlayer, drawAttractShip, drawBullets, drawHitboxes, drawWrecks, portrait, _mood: () => ({ core: coreMood, arc: arcMood, est, gst, pl, wrecks, ant: ants.game, flinchN, knockLog, mouthLog }) };
}
