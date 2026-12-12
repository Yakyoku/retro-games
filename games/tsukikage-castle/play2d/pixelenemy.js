// 月影の魔城 — 魔物のドット絵（騎士と同じ作り方: 1 単位 = 24 ドット、手で置いた部品＋関節に沿ったドット塗り＋1 ドットの輪郭）
// 関節の位置はベクター版（figures.js）と同じ式で求めるので、歩き・溜め・投げの動きはそのまま、にじまないドット絵で出る。
import { beastLegs, beastLegJoints, beastArch, bipedLegs, BIPED, footPts } from '../shared/anim.js';
const PPU = 24;
let BW = 56, BH = 64, OX = 24, OY = 58; // 作業用の板（足元が OX, OY）。種類ごとに board() で大きさを変える

// パレット: 0 番は透明。数字のキーは先に並ぶので '.' を明示して先頭に置く
const PAL = {
  '.': null, k: '#0b0a14',
  // 亡者の肌（暗→明）
  a: '#34482f', b: '#557049', c: '#7e9a72', d: '#a8c49a',
  // ぼろ布
  p: '#2a1f2c', q: '#4a3848', u: '#6e5670',
  // 骨（暗→明）
  1: '#6a6250', 2: '#ada487', 3: '#e6dec6', 4: '#fff8e4',
  // 目・口・歯・穴
  // 夜魔の体・翼・角
  E: '#5a1424', F: '#8e2638', G: '#d24458', H: '#f07888', w: '#2a0a22', x: '#4a1a40', W: '#6a2758', X: '#8e4a7a', n: '#f0dcb0',
  // 牙獣の毛（暗→明）とたてがみ・目
  5: '#1a1216', 6: '#33282f', 7: '#4e3e48', 8: '#6e5a66', M: '#140e12', Y: '#ffe14d',
  // 術者の長衣・仮面・金の縁
  i: '#24103a', j: '#43256a', I: '#6b3fa0', J: '#9468c8', K: '#efe4c8', O: '#a89a7c', z: '#d8b25a',
  // 跳ね鬼の肌・腹・目
  l: '#2c561a', L: '#4a8a2c', v: '#6fb646', V: '#9ad86e', B: '#ecd47c', Z: '#fffae0',
  // 鉄塊鬼の肌と鉄
  A: '#4a2e30', C: '#6e4a4c', D: '#8a6464', N: '#b48a88', P: '#343a44', Q: '#5a626e', R: '#8a949e', T: '#ccd4dc',
  // 石像の石
  e: '#3a3842', f: '#5c5868', g: '#8e8a98', h: '#bab6c6',
  y: '#d8ff6a', r: '#ff4a34', o: '#130c0c', m: '#3a1a1a', t: '#f0e8c8', s: '#5a4430', S: '#7a5c3c',
};
const KEYS = ['.', ...Object.keys(PAL).filter((k) => k !== '.')];
const IDX = Object.fromEntries(KEYS.map((k, i) => [k, i]));
const RGB = KEYS.map((k) => (PAL[k] ? [parseInt(PAL[k].slice(1, 3), 16), parseInt(PAL[k].slice(3, 5), 16), parseInt(PAL[k].slice(5, 7), 16)] : null));
const stamp = (rows, ax, ay) => ({ rows, ax, ay, w: Math.max(...rows.map((r) => r.length)), h: rows.length });

// ---- 手描きの部品（右向き。ax, ay がつなぎ目）
const GHOUL_HEAD = [stamp([ // 亡者の頭: 禿げた頭頂・落ちくぼんだ目・鉤鼻・歯の見える口（閉じ）
  '...kkkkk...',
  '..kbccddk..',
  '.kbccdddck.',
  '.kbccooccdk',
  'kbbcooyocck',
  'kbbccoocdck',
  'kabbccccddk',
  '.kabcmtmtmk',
  '.kaabmmmmk.',
  '..kkaabbk..',
  '....kkkk...',
], 4, 9), stamp([ // 口を開けた
  '...kkkkk...',
  '..kbccddk..',
  '.kbccdddck.',
  '.kbccooccdk',
  'kbbcooyocck',
  'kbbccoocdck',
  'kabbccccddk',
  '.kabcttttmk',
  '.kaabmmmmk.',
  '..kaabmmmk.',
  '...kkatttk.',
  '....kkkkk..',
], 4, 9)];
const GHOUL_RAG = stamp([ // 腰のぼろ布（裾は裂けている）
  'kkkkkkkkkkkk.',
  'kqquqquqqqupk',
  'kpqqqqqqqqqpk',
  'kpqpqqpqqpqk.',
  '.kpkqpkqpkpk.',
  '..k.kpk.kk.k.',
  '......k......',
], 6, 1);
const SKULL = [stamp([ // 骸骨兵の頭蓋: 大きな眼窩・赤い目の光・鼻の穴・歯（顎は別）
  '...kkkkkk...',
  '..k334444k..',
  '.k33344444k.',
  'k2333444444k',
  'k23oo34ooo4k',
  'k23oo34oro3k',
  'k223334oo33k',
  '.k22333o333k',
  '.k1223333kk.',
  '..k1t2t2tk..',
  '...kkkkkk...',
], 5, 10)];
const JAW = stamp([
  'k3t3t3tk',
  'k1222233k',
  '.kkkkkkk.',
], 3, 0);
const PELVIS = stamp([
  '.kkk..kkk.',
  'k334kk433k',
  'k23333332k',
  '.k12kk21k.',
  '..kk..kk..',
], 5, 1);
const RIBS = stamp([ // あばら 4 本（背骨から前へ回る）
  '...kkkkkk..',
  '..k2333344k',
  '.k21kkkkk3k',
  '.k2333344k.',
  'k21kkkkk3k.',
  'k2333344k..',
  'k21kkkk3k..',
  '.k23334k...',
  '..kkkkk....',
], 2, 8);
const BONE_ITEM = [stamp([ // 投げる骨（横・縦の 2 枚を時間で切り替えて回って見せる）
  'kk....kk',
  'k3kkkk3k',
  'k333333k',
  'k2kkkk2k',
  'kk....kk',
], 4, 2), stamp([
  'kkkkk',
  'k323k',
  '.k3k.',
  '.k3k.',
  '.k3k.',
  'k323k',
  'kkkkk',
], 2, 3)];

// ---- 作業用の板
const boards = new Map(); let cv = null, cx = null, img = null, buf = null;
function board(w = 56, h = 64, ox = 24, oy = 58) {
  const key = w + 'x' + h;
  if (!boards.has(key)) { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); boards.set(key, { c, x, img: x.createImageData(w, h), buf: new Uint8Array(w * h) }); }
  const b = boards.get(key); cv = b.c; cx = b.x; img = b.img; buf = b.buf; BW = w; BH = h; OX = ox; OY = oy;
  buf.fill(0);
}
const put = (x, y, c) => { x |= 0; y |= 0; if (x >= 0 && y >= 0 && x < BW && y < BH) buf[y * BW + x] = c; };
const P2B = ([x, y]) => [OX + x * PPU, OY - y * PPU];
// 足の裏の 1 列を足の転がり（roll、+ でつま先が下）に合わせて傾けて置く。軸は床に残る側（つま先が下ならつま先、上ならかかと）
function footRow(x, y, i0, i1, roll, idx) { const t = Math.tan(roll); for (let i = i0; i <= i1; i++) put(x + i, y + Math.round((roll > 0 ? i - i1 : i - i0) * t), idx); }
function drawStamp(s, x, y) {
  const x0 = Math.round(x) - s.ax, y0 = Math.round(y) - s.ay;
  for (let j = 0; j < s.h; j++) { const row = s.rows[j]; for (let i = 0; i < row.length; i++) { const ch = row[i]; if (ch !== '.') put(x0 + i, y0 + j, IDX[ch]); } }
}
// 手足: 線分 a→b を太さ r0→r1（ドット）で塗る。光は左上から。奥の手足は 1 段暗く
function limb(a, b, r0, r1, back, ramp) {
  const [ax, ay] = P2B(a), [bx, by] = P2B(b);
  const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy || 1e-6;
  const lx = Math.min(ax, bx) - 4, hx = Math.max(ax, bx) + 4, ly = Math.min(ay, by) - 4, hy = Math.max(ay, by) + 4;
  for (let y = Math.floor(ly); y <= hy; y++) for (let x = Math.floor(lx); x <= hx; x++) {
    const px = x + 0.5 - ax, py = y + 0.5 - ay, t = Math.max(0, Math.min(1, (px * dx + py * dy) / L2));
    const qx = px - dx * t, qy = py - dy * t, d = Math.sqrt(qx * qx + qy * qy), r = r0 + (r1 - r0) * t;
    if (d > r) continue;
    const lit = -(qx * 0.7 + qy * 0.7) / Math.max(0.8, r);
    let i = lit > 0.45 ? 3 : lit > -0.1 ? 2 : lit > -0.6 ? 1 : 0;
    if (back) i = Math.max(0, i - 1);
    put(x, y, IDX[ramp[i]]);
  }
}
// 多角形を 1 色で塗る（翼の膜など）。行ごとに辺との交点を 1 回だけ求め、左から数えて偶奇で塗る
// （画素ごとに全部の辺を調べていた頃と同じ式・同じ判定なので、塗られる画素は 1 つも変わらない）
const xsBuf = [];
function poly(pts, col) {
  const n = pts.length, PX = new Float64Array(n), PY = new Float64Array(n);
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let i = 0; i < n; i++) { const x = OX + pts[i][0] * PPU, y = OY - pts[i][1] * PPU; PX[i] = x; PY[i] = y; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  const c = IDX[col], xs = xsBuf;
  for (let y = Math.floor(y0); y <= y1; y++) {
    const py = y + 0.5; xs.length = 0;
    for (let i = 0, j = n - 1; i < n; j = i++) { const yi = PY[i], yj = PY[j]; if ((yi > py) !== (yj > py)) { const xi = PX[i]; xs.push(((PX[j] - xi) * (py - yi)) / (yj - yi) + xi); } }
    if (!xs.length) continue;
    xs.sort((p, q) => p - q);
    let k = 0; const m = xs.length;
    for (let x = Math.floor(x0); x <= x1; x++) { const px = x + 0.5; while (k < m && xs[k] <= px) k++; if ((m - k) & 1) put(x, y, c); }
  }
}
const rot = (c, p, a) => { const dx = p[0] - c[0], dy = p[1] - c[1], co = Math.cos(a), si = Math.sin(a); return [c[0] + dx * co - dy * si, c[1] + dx * si + dy * co]; };
// 骨: 細い棒の両端に関節のこぶ
function bone(a, b, r, back) {
  limb(a, b, r, r * 0.85, back, ['1', '2', '3', '4']);
  const [x, y] = P2B(b); const c = IDX[back ? '2' : '3']; put(x, y, c); put(x + 1, y, c); put(x, y - 1, IDX[back ? '3' : '4']);
}
function outline() {
  const k = IDX.k, out = [];
  for (let y = 0; y < BH; y++) for (let x = 0; x < BW; x++) {
    if (buf[y * BW + x]) continue;
    const n = (i) => buf[i] && buf[i] !== k;
    if ((x > 0 && n(y * BW + x - 1)) || (x < BW - 1 && n(y * BW + x + 1)) || (y > 0 && n((y - 1) * BW + x)) || (y < BH - 1 && n((y + 1) * BW + x))) out.push(y * BW + x);
  }
  for (const i of out) buf[i] = k;
}
// 個体差の色（[赤, 緑, 青] の倍率）。figures.js の drawEnemy が描く前に置く。輪郭（k）には掛けない
let TINT = null;
export function setEnemyTint(t) { TINT = t && (t[0] !== 1 || t[1] !== 1 || t[2] !== 1) ? t : null; }
function flush(ctx) {
  const d = img.data, T = TINT, kk = IDX.k;
  for (let i = 0; i < buf.length; i++) { const c = RGB[buf[i]], o = i * 4; if (!c) { d[o + 3] = 0; continue; }
    if (T && buf[i] !== kk) { d[o] = Math.min(255, c[0] * T[0]); d[o + 1] = Math.min(255, c[1] * T[1]); d[o + 2] = Math.min(255, c[2] * T[2]); } else { d[o] = c[0]; d[o + 1] = c[1]; d[o + 2] = c[2]; } d[o + 3] = 255; }
  cx.putImageData(img, 0, 0);
  ctx.save(); ctx.imageSmoothingEnabled = false; ctx.scale(1 / PPU, -1 / PPU); ctx.drawImage(cv, -OX, -OY); ctx.restore();
}

// ---- 種類ごと（ctx は足元が原点・上が +y・右が前。向き・のけぞり・溜めの伸縮は呼ぶ側で済んでいる）
const SKIN = ['a', 'b', 'c', 'd'];
export const PIXEL_ENEMY = {
  // 亡者: 前かがみ・両腕を前へ突き出す・ぼろ布・顎が動く
  ghoul(ctx, e, A, time) {
    board();
    const [LB, LF] = bipedLegs(e, A, BIPED.ghoul.amp, BIPED.ghoul.lift), reach = 0.15 * Math.sin(time * 4 + e.phase), hip = [0, 0.74];
    const kneeB = [-0.16 + BIPED.ghoul.knee * LB.u + LB.h * 0.6, 0.38 + LB.h * 0.5], footB = [-0.19 + BIPED.ghoul.amp * LB.u, 0.03 + LB.h + 0.12 * LB.heel], kneeF = [0.14 + BIPED.ghoul.knee * LF.u + LF.h * 0.6, 0.38 + LF.h * 0.5], footF = [0.16 + BIPED.ghoul.amp * LF.u, 0.03 + LF.h + 0.12 * LF.heel]; // 両脚の間をあけて 2 本に見せる
    limb([-0.07, 0.74], kneeB, 2.3, 1.9, true, SKIN); limb(kneeB, footB, 1.9, 1.6, true, SKIN);
    { const [x, y] = P2B([footB[0], 0.03 + LB.h]); footRow(x, y, -1, 2, LB.roll, IDX.a); } // 足の裏（かかと→つま先の転がり）
    limb([0.02, 1.22], [0.35, 1.05], 1.8, 1.5, true, SKIN); limb([0.35, 1.05], [0.62 - reach, 0.98], 1.5, 1.2, true, SKIN); // 奥の腕
    limb(hip, [0.06, 1.0], 5.6, 6.2, false, SKIN); limb([0.06, 1.0], [0.2, 1.36], 6.2, 4.6, false, SKIN); // 前かがみの胴
    { const [x, y] = P2B([0.06, 1.12]); for (let i = 0; i < 3; i++) for (let j = -2; j <= 3; j++) if ((j + i) % 2 === 0) put(x + j, y + i * 2, IDX.a); } // 浮いたあばら
    drawStamp(GHOUL_RAG, ...P2B([0, 0.86]));
    limb([0.07, 0.74], kneeF, 2.4, 2.0, false, SKIN); limb(kneeF, footF, 2.0, 1.7, false, SKIN);
    { const [x, y] = P2B([footF[0], 0.03 + LF.h]); footRow(x, y, -1, 2, LF.roll, IDX.b); }
    drawStamp(GHOUL_HEAD[Math.sin(time * 6 + e.phase) > 0.2 ? 1 : 0], ...P2B([0.28 + Math.sin(time * 2 + e.phase) * 0.02 - Math.max(0, A.gaze || 0) * 0.04, 1.5 + (A.gaze || 0) * 0.12])); // 騎士を目で追う（見上げると頭が上がって少し引く）
    limb([0.14, 1.3], [0.44, 1.16], 1.9, 1.6, false, SKIN); limb([0.44, 1.16], [0.74 - reach * 0.6, 1.12], 1.6, 1.3, false, SKIN); // 前の腕
    { const [x, y] = P2B([0.74 - reach * 0.6, 1.12]); put(x + 1, y - 1, IDX.d); put(x + 2, y, IDX.c); put(x + 1, y + 1, IDX.c); } // 鉤爪の指
    outline(); flush(ctx);
  },
  // 骸骨兵: 骨盤・背骨・あばら・頭蓋と顎。骨を掲げて投げる
  skeleton(ctx, e, A, time, ANTIC) {
    board();
    const [LB, LF] = bipedLegs(e, A, BIPED.skeleton.amp, BIPED.skeleton.lift, e.st === 'walk');
    bone([-0.05, 0.8], [-0.14 + BIPED.skeleton.knee * LB.u + LB.h * 0.6, 0.42 + LB.h * 0.5], 1.3, true); bone([-0.14 + BIPED.skeleton.knee * LB.u + LB.h * 0.6, 0.42 + LB.h * 0.5], [-0.16 + BIPED.skeleton.amp * LB.u, 0.04 + LB.h + 0.11 * LB.heel], 1.2, true);
    { const [x, y] = P2B([-0.16 + BIPED.skeleton.amp * LB.u, 0.04 + LB.h]); footRow(x, y, -1, 2, LB.roll, IDX['2']); }
    bone([-0.04, 1.33], [-0.18, 1.0], 1.1, true); bone([-0.18, 1.0], [-0.12, 0.72], 1.0, true); // 奥の腕
    for (let i = 0; i < 6; i++) { const [x, y] = P2B([i * 0.008, 0.88 + i * 0.085]); put(x, y, IDX[i % 2 ? '2' : '3']); put(x + 1, y, IDX['2']); put(x, y - 1, IDX['3']); } // 背骨
    drawStamp(RIBS, ...P2B([0.0, 1.0]));
    drawStamp(PELVIS, ...P2B([0.0, 0.86]));
    bone([0.08, 0.8], [0.16 + BIPED.skeleton.knee * LF.u + LF.h * 0.6, 0.42 + LF.h * 0.5], 1.4, false); bone([0.16 + BIPED.skeleton.knee * LF.u + LF.h * 0.6, 0.42 + LF.h * 0.5], [0.17 + BIPED.skeleton.amp * LF.u, 0.04 + LF.h + 0.11 * LF.heel], 1.3, false);
    { const [x, y] = P2B([0.17 + BIPED.skeleton.amp * LF.u, 0.04 + LF.h]); footRow(x, y, -1, 2, LF.roll, IDX['3']); }
    const raise = e.st === 'windup' ? Math.min(ANTIC, ANTIC * e.t / 0.4) : e.st === 'recover' ? Math.max(0, 1 - e.t * 4) : 0;
    const ha = -0.4 + raise * 2.7, ex = 0.06 + Math.sin(ha) * 0.28, ey = 1.33 - Math.cos(ha) * 0.28, hx = ex + Math.sin(ha + 0.3) * 0.26, hy = ey - Math.cos(ha + 0.3) * 0.26;
    const jaw = Math.max(0, Math.sin(time * 9 + e.phase)) > 0.5 ? 2 : 1;
    const head = () => { const [x, y] = P2B([0.07 - Math.max(0, A.gaze || 0) * 0.04, 1.58 + (A.gaze || 0) * 0.12]); drawStamp(SKULL[0], x, y); drawStamp(JAW, x, y + jaw); };
    // 掲げた腕は頭の後ろ、下ろした腕は頭の前（顔をつぶさない）
    // 溜めでは骨を頭の真上へ掲げる（肘は頭の後ろ、手と骨は頭の上に出る）
    const kq = Math.min(1, raise), L = (a, b) => a + (b - a) * kq;
    const EX = L(ex, -0.22), EY = L(ey, 1.66), HX = L(hx, -0.08), HY = L(hy, 2.2);
    if (raise > 0.3) { bone([0.0, 1.33], [EX, EY], 1.2, false); head(); bone([EX, EY], [HX, HY], 1.1, false); }
    else { head(); bone([0.06, 1.33], [ex, ey], 1.2, false); bone([ex, ey], [hx, hy], 1.1, false); }
    if (raise > 0.2) drawStamp(BONE_ITEM[Math.floor(time * 8) % 2], ...P2B(raise > 0.3 ? [HX, HY + 0.1] : [hx, hy + 0.06]));
    outline(); flush(ctx);
  },
  // 夜魔: 骨の通った膜の翼・角・牙の笑い・ばねの尾
  imp(ctx, e, A, time) {
    board();
    const warn = e.st === 'warn', dive = e.st === 'dive';
    const flap = Math.sin(time * (warn ? 30 : 14) + e.phase) * (dive ? 0.2 : 1);
    const wing = (side, back) => {
      const span = dive ? 0.6 : 1.0, up = 0.32 + flap * 0.42;
      const root = [0, 0.48], tip = [side * span, 0.32 + up * 0.7], elbow = [side * span * 0.45, 0.5 + up];
      const f = [[0.8, 0.12], [0.6, 0.06], [0.4, 0.12]].map(([k]) => [side * span * k * 0.85, 0.24 + up * 0.25]);
      poly([root, elbow, tip, f[0], f[1], f[2], [side * 0.12, 0.3]], back ? 'x' : 'W');
      limb(root, elbow, 1.1, 0.9, back, ['w', 'x', 'W', 'X']); limb(elbow, tip, 0.9, 0.6, back, ['w', 'x', 'W', 'X']);
      for (const q of f) limb(elbow, q, 0.55, 0.45, true, ['w', 'w', 'x', 'x']);
    };
    wing(-1, true); wing(1, false); // 体を翼の前に出して読みやすく
    const tw = Math.sin(time * 5 + e.phase) * 0.15, T1 = [-0.3, 0.05 + tw], T2 = [-0.42, -0.1 - tw];
    limb([-0.08, 0.22], T1, 1.0, 0.8, false, ['E', 'F', 'F', 'G']); limb(T1, T2, 0.8, 0.6, false, ['E', 'F', 'F', 'G']);
    poly([T2, [T2[0] - 0.12, T2[1] + 0.05], [T2[0] - 0.05, T2[1] - 0.12]], 'F');
    limb([0, 0.3], [0, 0.5], 5.2, 5.6, false, ['E', 'F', 'G', 'H']); // 丸い体と頭
    for (const [hx, hh] of [[0.09, 0.3], [-0.1, 0.26]]) { limb([hx - 0.02, 0.6], [hx + 0.08, 0.6 + hh], 1.2, 0.4, hx < 0, ['G', 'n', 'n', '4']); } // 角
    { const [x, y] = P2B([0.11, 0.47]); put(x, y, IDX.y); put(x + 1, y, IDX.y); put(x, y + 1, IDX.Y); put(x + 1, y + 1, IDX.o); } // 目
    { const [x, y] = P2B([0.06, 0.34]); for (let i = -2; i <= 3; i++) put(x + i, y + (Math.abs(i - 0.5) > 2 ? -1 : 0), IDX.o); put(x - 1, y + 1, IDX.t); put(x + 2, y + 1, IDX.t); } // 牙の笑い
    outline(); flush(ctx);
  },
  // 牙獣: 筋肉の盛り上がった黒い獣・たてがみ・牙・光る目。溜めで身を沈め、突進で前のめり（沈みは呼ぶ側で済み）
  beast(ctx, e, A, time, crouch) {
    board();
    const wind = e.st === 'windup', ch = e.st === 'charge', FUR = ['5', '6', '7', '8'];
    const legs = [[-0.55, 1, true], [0.45, 3, true], [-0.4, 0, false], [0.6, 2, false]], G = beastLegs(e, A); // [x, 脚の順の番号, 奥]
    const BB = (p) => [p[0] - (p[1] - 0.6) * G.pitch, p[1] + G.bob + G.pitch * p[0] + beastArch(G.flex, p[0])]; // 駆け足の胴の上下と背のしなり（ベクター版と同じ回転を小さい角度で）
    const leg = ([x, ph, back]) => {
      const L = G[ph], paw0 = wind && x > 0, dx = paw0 ? Math.sin(time * 18) * 0.1 : L.dx, h = paw0 ? 0 : L.h;
      const sw = paw0 ? Math.max(0, Math.cos(time * 18)) * 0.6 : L.sw;
      const [hip, j1, j2, paw] = beastLegJoints(BB([x, 0.55]), [x + dx, 0.03 + crouch + h], x > 0, sw); // 肘／膝・手首／飛節で折れる 3 節
      limb(hip, j1, 3.0, 2.0, back, FUR); limb(j1, j2, 2.0, 1.4, back, FUR); limb(j2, paw, 1.4, 1.3, back, FUR);
      const [px, py] = P2B(paw); for (let i = -1; i <= 2; i++) put(px + i, py, IDX[back ? '5' : '6']);
    };
    legs.filter((l) => l[2]).forEach(leg);
    limb(BB([-0.6, 0.66]), BB([0.1, 0.72]), 6.6, 7.6, false, FUR); limb(BB([0.1, 0.72]), BB([0.62, 0.74]), 7.6, 6.4, false, FUR); // 胴（肩が盛り上がる）
    for (let i = 0; i < 9; i++) { const [x, y] = P2B(BB([-0.6 + i * 0.15, 0.96 + (i > 3 && i < 7 ? 0.04 : 0)])); const h = 3 + (i % 3) + (Math.sin(time * 6 + i) > 0.6 ? 1 : 0); for (let j = 0; j < h; j++) { put(x + Math.floor(j / 2), y - j, IDX.M); put(x + 1 + Math.floor(j / 2), y - j, IDX.M); } } // たてがみ
    { const [x, y] = P2B(BB([-0.5, 0.9])); for (let i = 0; i < 18; i++) put(x + i, y - (i > 6 ? 1 : 0), IDX['8']); } // 背の月光
    legs.filter((l) => !l[2]).forEach(leg);
    const c = BB([0.75, 0.74]), a = (wind ? 0.22 : ch ? -0.18 : Math.sin(time * 2) * 0.04) + G.pitch, R = (p) => rot(c, [c[0] + p[0], c[1] + p[1]], a);
    limb(R([-0.1, 0.02]), R([0.24, 0.02]), 5.0, 4.2, false, FUR); limb(R([0.24, 0.0]), R([0.44, -0.02]), 4.0, 3.0, false, FUR); // 頭と鼻づら
    limb(R([-0.04, 0.14]), R([0.02, 0.34]), 1.6, 0.6, false, FUR); // 耳
    for (const [fx, l] of [[0.32, 0.2], [0.14, 0.16]]) limb(R([fx, -0.08]), R([fx + 0.04, -0.1 - l * 0.6]), 1.0, 0.4, false, ['t', 't', '4', '4']); // 牙
    { const [x, y] = P2B(R([0.17, 0.07])); const ec = wind || ch ? 'r' : 'Y'; put(x, y, IDX[ec]); put(x + 1, y, IDX[ec]); put(x, y - 1, IDX[ec]); }
    { const [x, y] = P2B(R([0.44, 0.0])); put(x, y, IDX.o); } // 鼻
    outline(); flush(ctx);
  },
  // 術者: 頭巾と裾の割れた長衣・白い仮面・袖から伸びる手（光の玉と輪は呼ぶ側がベクターで重ねる）
  caster(ctx, e, A, time) {
    board();
    const RB = ['i', 'j', 'I', 'J'];
    const hem = []; for (let i = 0; i <= 6; i++) hem.push([0.44 - i * 0.137, 0.02 + (i % 2) * 0.1 + Math.sin(time * 4 + i) * 0.02]);
    poly([[-0.38, 0.02], [-0.33, 0.6], [-0.24, 1.15], [-0.14, 1.45], [0.06, 1.66], [0.24, 1.52], [0.3, 1.2], [0.36, 0.7], [0.44, 0.02], ...hem], 'I');
    poly([[-0.38, 0.02], [-0.33, 0.6], [-0.24, 1.15], [-0.14, 1.45], [-0.02, 1.2], [-0.1, 0.6], [-0.14, 0.02]], 'j'); // 影の側
    poly([[0.3, 1.2], [0.36, 0.7], [0.44, 0.06], [0.36, 0.06], [0.28, 0.7], [0.24, 1.2]], 'J'); // 月光の側
    for (const fx of [-0.12, 0.08]) limb([fx, 1.15], [fx - 0.04, 0.12], 0.5, 0.5, true, ['i', 'i', 'i', 'i']); // 衣のひだ
    { const [x0, y] = P2B([-0.36, 0.12]); const [x1] = P2B([0.42, 0.12]); for (let x = Math.round(x0); x <= x1; x++) put(x, y, IDX.z); } // 金の縁
    poly([[-0.04, 1.42], [0.0, 1.62], [0.14, 1.66], [0.26, 1.56], [0.26, 1.22], [0.1, 1.14], [-0.02, 1.22]], 'i'); // 頭巾の中の暗がり
    limb([0.12, 1.28], [0.13, 1.38], 2.8, 3.0, false, ['O', 'O', 'K', 'K']); // 仮面
    { const [x, y] = P2B([0.17, 1.35]); put(x, y, IDX.o); put(x + 1, y, IDX.o); const [x2, y2] = P2B([0.06, 1.35]); put(x2, y2, IDX.o); const [x3, y3] = P2B([0.1, 1.25]); put(x3, y3, IDX.o); put(x3 + 1, y3 + 1, IDX.o); put(x3 + 2, y3, IDX.o); }
    const cast = e.st === 'cast' ? Math.min(1, e.t / 0.85) : 0, hx = 0.47 + cast * 0.1, hy = 1.02 + cast * 0.15;
    limb([0.14, 1.08], [hx, hy], 1.7, 2.2, false, RB);
    { const [x, y] = P2B([hx + 0.05, hy]); put(x, y, IDX.K); put(x + 1, y, IDX.K); put(x, y - 1, IDX.K); }
    outline(); flush(ctx);
  },
  // 跳ね鬼: ずんぐりした角の蛙の鬼（縮み・伸びは呼ぶ側で済み）
  hopper(ctx, e, A, time) {
    board();
    const air = e.st === 'hop' || e.st === 'leap', GR = ['l', 'L', 'v', 'V'];
    const legs = (s) => { const k = [s * 0.28, air ? 0.18 : 0.12], f = [s * (air ? 0.36 : 0.5), air ? -0.08 : 0.03]; limb([s * 0.18, 0.3], k, 2.4, 1.7, s < 0, GR); limb(k, f, 1.7, 1.2, s < 0, GR); const [x, y] = P2B(f); for (let i = -2; i <= 2; i++) put(x + i, y, IDX[s < 0 ? 'l' : 'L']); };
    legs(-1);
    limb([-0.06, 0.4], [0.06, 0.44], 9.4, 8.8, false, GR); // 丸い体
    for (let i = 0; i < 6; i++) { const [x, y] = P2B([-0.25 + (i % 3) * 0.18, 0.55 + Math.floor(i / 3) * 0.12]); put(x, y, IDX.l); put(x + 1, y, IDX.l); } // いぼ
    limb([0.0, 0.3], [0.16, 0.3], 4.4, 4.0, false, ['B', 'B', 'B', 'Z']); // 黄色い腹
    for (const [hx, sd] of [[0.18, 1], [-0.16, -1]]) limb([hx, 0.72], [hx + 0.14 * sd, 1.05], 1.6, 0.5, sd < 0, ['2', '3', '3', '4']); // 角
    limb([0.24, 0.67], [0.25, 0.67], 2.8, 2.8, false, ['Z', 'Z', 'Z', 'Z']); // 目玉
    { const [x, y] = P2B([0.29, 0.67]); put(x, y, IDX.o); put(x, y + 1, IDX.o); put(x - 1, y, IDX.o); put(x + 1, y - 1, IDX.Z); }
    { for (let i = 0; i <= 10; i++) { const t = i / 10; const [x, y] = P2B([-0.02 + t * 0.48, 0.43 - Math.sin(t * Math.PI) * 0.1 + t * 0.03]); put(x, y, IDX.o); } } // 大きな口
    legs(1);
    outline(); flush(ctx);
  },
  // 鉄塊鬼: 角の兜・牙・胸の鉄板・棘の金棒（金棒は大きく振るので板を広く取る）
  brute(ctx, e, A, time, ANTIC) {
    board(104, 100, 44, 92);
    const wind = e.st === 'windup' ? Math.min(1, e.t / 0.6) : 0, smash = e.st === 'smash', rec = e.st === 'recover';
    const [LB, LF] = bipedLegs(e, A, BIPED.brute.amp, BIPED.brute.lift, e.st === 'walk'), SK = ['A', 'C', 'D', 'N'], IR = ['P', 'Q', 'R', 'T'];
    limb([-0.22, 0.88], [-0.26 + LB.u * BIPED.brute.knee + LB.h * 0.6, 0.44 + LB.h * 0.5], 4.0, 3.4, true, SK); limb([-0.26 + LB.u * BIPED.brute.knee + LB.h * 0.6, 0.44 + LB.h * 0.5], [-0.28 + LB.u * BIPED.brute.amp, 0.06 + LB.h + 0.2 * LB.heel], 3.4, 2.9, true, IR);
    { const [x, y] = P2B([-0.25 + LB.u * BIPED.brute.amp, 0.04 + LB.h]); footRow(x, y, -4, 4, LB.roll, IDX.P); }
    const c0 = [0, 0.85], br = smash ? -0.25 : wind ? 0.12 * wind : 0, B = (p) => rot(c0, [p[0], p[1] + 0.85], br);
    limb(B([-0.05, 0.3]), B([0.0, 0.72]), 13.5, 12.5, false, SK); // 胴
    // 胸と腹の筋肉の陰（肌を見せる。胸の割れ目・胸の下の線・腹の 2 段）
    for (let i = -6; i <= 6; i++) { const [x, y] = P2B(B([0.05 + i * 0.03, 0.66 - Math.abs(i) * 0.008])); if (Math.abs(i) > 1) put(x, y, IDX.A); }
    for (let j = 0; j < 5; j++) { const [x, y] = P2B(B([0.05, 0.8 - j * 0.03])); put(x, y, IDX.A); }
    for (const yy of [0.5, 0.4]) for (let i = -3; i <= 3; i++) { const [x, y] = P2B(B([0.05 + i * 0.05, yy])); if (i !== 0) { put(x, y, IDX.A); put(x, y - 1, IDX.N); } }
    { const [x, y] = P2B(B([-0.18, 0.78])); put(x, y, IDX.N); put(x + 1, y, IDX.N); put(x + 1, y + 1, IDX.N); } // 胸の上の光
    // 斜めの革帯と、胸の真ん中の小さな丸い鉄板（鋲 4 つ）
    limb(B([-0.4, 0.84]), B([0.46, 0.34]), 1.8, 1.8, false, ['s', 's', 'S', 'S']);
    limb(B([0.02, 0.6]), B([0.03, 0.6]), 4.2, 4.2, false, IR);
    for (const q of [[-0.06, 0.6], [0.11, 0.6], [0.03, 0.68], [0.03, 0.52]]) { const [x, y] = P2B(B(q)); put(x, y, IDX.T); }
    // 腰の帯（鉄の留め金）
    poly([B([-0.47, 0.28]), B([0.52, 0.28]), B([0.52, 0.36]), B([-0.47, 0.36])], 's');
    { const [x, y] = P2B(B([0.05, 0.32])); for (let i = -2; i <= 2; i++) for (let j = -1; j <= 1; j++) put(x + i, y + j, IDX[Math.abs(i) === 2 || Math.abs(j) === 1 ? 'Q' : 'T']); }
    const gz = (A.gaze || 0) * 0.6, H = (p) => B(rot([0.18, 1.0], [0.18 + p[0], 1.15 + p[1]], gz)); // 兜は首を支点に騎士の方へ上下
    for (const [sd, hx] of [[-1, -0.2], [1, 0.18]]) limb(H([hx, 0.12]), H([hx + sd * 0.25, 0.55]), 2.2, 0.6, sd < 0, ['2', '3', '3', '4']); // 兜の角
    limb(H([-0.02, 0.02]), H([0.04, 0.08]), 7.2, 6.8, false, IR); // 兜
    { for (let i = 0; i < 7; i++) { const [x, y] = P2B(H([0.04 + i * 0.04, -0.02])); put(x, y, IDX.o); put(x, y + 1, IDX.o); } const [ex, ey] = P2B(H([0.2, -0.02])); put(ex, ey, IDX[rec ? '2' : 'r']); put(ex + 1, ey, IDX[rec ? '2' : 'r']); }
    for (const fx of [0.1, 0.22]) limb(H([fx + 0.03, -0.08]), H([fx + 0.03, -0.2]), 1.1, 0.4, false, ['t', 't', '4', '4']); // 牙
    limb([0.22, 0.88], [0.24 + LF.u * BIPED.brute.knee + LF.h * 0.6, 0.44 + LF.h * 0.5], 4.3, 3.6, false, SK); limb([0.24 + LF.u * BIPED.brute.knee + LF.h * 0.6, 0.44 + LF.h * 0.5], [0.26 + LF.u * BIPED.brute.amp, 0.06 + LF.h + 0.2 * LF.heel], 3.6, 3.1, false, IR);
    { const [x, y] = P2B([0.3 + LF.u * BIPED.brute.amp, 0.04 + LF.h]); footRow(x, y, -4, 5, LF.roll, IDX.Q); }
    const ang = smash ? 1.9 : wind ? -1.2 - wind * 1.0 * ANTIC + Math.sin(time * 40) * 0.05 * wind : rec ? 1.9 - Math.min(1, e.t) * 1.4 : 0.4;
    const pv = [0.48, 1.58], CL = (L, off = 0) => [pv[0] + L * Math.sin(ang) + off * Math.cos(ang), pv[1] + L * Math.cos(ang) - off * Math.sin(ang)];
    limb(B([0.32, 0.62]), pv, 3.6, 3.0, false, SK); // 金棒を握る腕
    limb(CL(0), CL(0.45), 2.4, 2.0, false, SK); limb(CL(0.45), CL(1.28), 4.0, 5.3, false, IR);
    for (let i = 0; i < 3; i++) for (const sd of [-1, 1]) limb(CL(0.65 + i * 0.25, sd * 0.18), CL(0.65 + i * 0.25, sd * 0.34), 1.2, 0.4, false, ['R', 'T', 'T', 'T']); // 棘
    outline(); flush(ctx);
  },
  // 呪い石像: 台座の上の角の生えた石の顔。目と口が赤く光ってから火を吐く（逆さ吊りは呼ぶ側で反転済み）
  turret(ctx, e, A, time) {
    board();
    const warn = e.st === 'warn' ? Math.min(1, e.t / 0.6) : 0, ST = ['e', 'f', 'g', 'h'];
    poly([[-0.52, 0], [0.52, 0], [0.46, 0.12], [0.4, 0.3], [-0.4, 0.3], [-0.46, 0.12]], 'f'); // 台座
    { const [x0, y] = P2B([-0.44, 0.13]); for (let i = 0; i < 21; i++) put(x0 + i, y, IDX.g); }
    for (const [hx, sd] of [[-0.22, -1], [0.1, 1]]) limb([hx, 1.12], [hx - 0.15, 1.6], 2.6, 0.8, sd < 0, ST); // 角
    limb([-0.02, 0.6], [0.06, 0.98], 11.0, 9.6, false, ST); // 顔
    for (const [a, b] of [[[-0.3, 0.5], [-0.1, 0.9]], [[0.1, 1.15], [0.25, 0.95]]]) limb(a, b, 0.5, 0.5, true, ['e', 'e', 'e', 'e']); // ひび
    { const [x0, y0] = P2B([0.2, 1.05]); for (let i = 0; i < 6; i++) put(x0 + i, y0 + (i >> 1), IDX.e); } // 眉
    limb([0.3, 0.92], [0.33, 0.92], 1.9, 1.9, false, ['o', 'o', 'o', 'o']); // 眼窩
    { const [x, y] = P2B([0.32, 0.92]); const c = warn ? 'r' : 'Y'; put(x, y, IDX[c]); if (warn > 0.5) { put(x + 1, y, IDX[c]); put(x, y - 1, IDX[c]); } }
    { const h = 1 + Math.round(warn * 2); const [x0, y0] = P2B([0.34, 0.62]); for (let j = -h; j <= h; j++) for (let i = 0; i < 6; i++) put(x0 + i, y0 + j, IDX[warn > 0.4 && Math.abs(j) < h ? 'r' : 'o']); for (let i = 0; i < 3; i++) put(x0 + 1 + i * 2, y0 - h, IDX.t); } // 口と歯
    outline(); flush(ctx);
  },
};
export const PIXEL_ENEMY_INFO = { PPU, PAL, BW, BH, KEYS, STAMPS: { GHOUL_HEAD, GHOUL_RAG, SKULL, JAW, PELVIS, RIBS, BONE_ITEM } };
