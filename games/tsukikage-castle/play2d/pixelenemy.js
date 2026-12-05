// 月影の魔城 — 魔物のドット絵（騎士と同じ作り方: 1 単位 = 24 ドット、手で置いた部品＋関節に沿ったドット塗り＋1 ドットの輪郭）
// 関節の位置はベクター版（figures.js）と同じ式で求めるので、歩き・溜め・投げの動きはそのまま、にじまないドット絵で出る。
const PPU = 24;
const BW = 56, BH = 64, OX = 24, OY = 58; // 作業用の板（足元が OX, OY）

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
let cv = null, cx = null, img = null, buf = null;
function board() {
  if (!cv) { cv = document.createElement('canvas'); cv.width = BW; cv.height = BH; cx = cv.getContext('2d'); img = cx.createImageData(BW, BH); buf = new Uint8Array(BW * BH); }
  buf.fill(0);
}
const put = (x, y, c) => { x |= 0; y |= 0; if (x >= 0 && y >= 0 && x < BW && y < BH) buf[y * BW + x] = c; };
const P2B = ([x, y]) => [OX + x * PPU, OY - y * PPU];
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
    const qx = px - dx * t, qy = py - dy * t, d = Math.hypot(qx, qy), r = r0 + (r1 - r0) * t;
    if (d > r) continue;
    const lit = -(qx * 0.7 + qy * 0.7) / Math.max(0.8, r);
    let i = lit > 0.45 ? 3 : lit > -0.1 ? 2 : lit > -0.6 ? 1 : 0;
    if (back) i = Math.max(0, i - 1);
    put(x, y, IDX[ramp[i]]);
  }
}
// 多角形を 1 色で塗る（翼の膜など）
function poly(pts, col) {
  const P = pts.map(P2B); const xs = P.map((p) => p[0]), ys = P.map((p) => p[1]);
  for (let y = Math.floor(Math.min(...ys)); y <= Math.max(...ys); y++) for (let x = Math.floor(Math.min(...xs)); x <= Math.max(...xs); x++) {
    let inside = false; const px = x + 0.5, py = y + 0.5;
    for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [xi, yi] = P[i], [xj, yj] = P[j]; if ((yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside; }
    if (inside) put(x, y, IDX[col]);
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
function flush(ctx) {
  const d = img.data;
  for (let i = 0; i < buf.length; i++) { const c = RGB[buf[i]], o = i * 4; if (!c) { d[o + 3] = 0; continue; } d[o] = c[0]; d[o + 1] = c[1]; d[o + 2] = c[2]; d[o + 3] = 255; }
  cx.putImageData(img, 0, 0);
  ctx.save(); ctx.imageSmoothingEnabled = false; ctx.scale(1 / PPU, -1 / PPU); ctx.drawImage(cv, -OX, -OY); ctx.restore();
}

// ---- 種類ごと（ctx は足元が原点・上が +y・右が前。向き・のけぞり・溜めの伸縮は呼ぶ側で済んでいる）
const SKIN = ['a', 'b', 'c', 'd'];
export const PIXEL_ENEMY = {
  // 亡者: 前かがみ・両腕を前へ突き出す・ぼろ布・顎が動く
  ghoul(ctx, e, A, time) {
    board();
    const s = Math.sin(A.walk * 1.6), reach = 0.15 * Math.sin(time * 4 + e.phase), hip = [0, 0.74];
    const kneeB = [-0.16 + 0.18 * s, 0.38], footB = [-0.19 + 0.2 * s, 0.03], kneeF = [0.14 - 0.18 * s, 0.38], footF = [0.16 - 0.2 * s, 0.03]; // 両脚の間をあけて 2 本に見せる
    limb([-0.07, 0.74], kneeB, 2.3, 1.9, true, SKIN); limb(kneeB, footB, 1.9, 1.6, true, SKIN);
    { const [x, y] = P2B(footB); for (let i = -1; i <= 2; i++) put(x + i, y, IDX.a); }
    limb([0.02, 1.22], [0.35, 1.05], 1.8, 1.5, true, SKIN); limb([0.35, 1.05], [0.62 - reach, 0.98], 1.5, 1.2, true, SKIN); // 奥の腕
    limb(hip, [0.06, 1.0], 5.6, 6.2, false, SKIN); limb([0.06, 1.0], [0.2, 1.36], 6.2, 4.6, false, SKIN); // 前かがみの胴
    { const [x, y] = P2B([0.06, 1.12]); for (let i = 0; i < 3; i++) for (let j = -2; j <= 3; j++) if ((j + i) % 2 === 0) put(x + j, y + i * 2, IDX.a); } // 浮いたあばら
    drawStamp(GHOUL_RAG, ...P2B([0, 0.86]));
    limb([0.07, 0.74], kneeF, 2.4, 2.0, false, SKIN); limb(kneeF, footF, 2.0, 1.7, false, SKIN);
    { const [x, y] = P2B(footF); for (let i = -1; i <= 2; i++) put(x + i, y, IDX.b); }
    drawStamp(GHOUL_HEAD[Math.sin(time * 6 + e.phase) > 0.2 ? 1 : 0], ...P2B([0.28 + Math.sin(time * 2 + e.phase) * 0.02, 1.5]));
    limb([0.14, 1.3], [0.44, 1.16], 1.9, 1.6, false, SKIN); limb([0.44, 1.16], [0.74 - reach * 0.6, 1.12], 1.6, 1.3, false, SKIN); // 前の腕
    { const [x, y] = P2B([0.74 - reach * 0.6, 1.12]); put(x + 1, y - 1, IDX.d); put(x + 2, y, IDX.c); put(x + 1, y + 1, IDX.c); } // 鉤爪の指
    outline(); flush(ctx);
  },
  // 骸骨兵: 骨盤・背骨・あばら・頭蓋と顎。骨を掲げて投げる
  skeleton(ctx, e, A, time, ANTIC) {
    board();
    const s = e.st === 'walk' ? Math.sin(A.walk * 1.4) : 0;
    bone([-0.05, 0.8], [-0.14 + 0.2 * s, 0.42], 1.3, true); bone([-0.14 + 0.2 * s, 0.42], [-0.16 + 0.22 * s, 0.04], 1.2, true);
    { const [x, y] = P2B([-0.16 + 0.22 * s, 0.04]); for (let i = -1; i <= 2; i++) put(x + i, y, IDX['2']); }
    bone([-0.04, 1.33], [-0.18, 1.0], 1.1, true); bone([-0.18, 1.0], [-0.12, 0.72], 1.0, true); // 奥の腕
    for (let i = 0; i < 6; i++) { const [x, y] = P2B([i * 0.008, 0.88 + i * 0.085]); put(x, y, IDX[i % 2 ? '2' : '3']); put(x + 1, y, IDX['2']); put(x, y - 1, IDX['3']); } // 背骨
    drawStamp(RIBS, ...P2B([0.0, 1.0]));
    drawStamp(PELVIS, ...P2B([0.0, 0.86]));
    bone([0.08, 0.8], [0.16 - 0.2 * s, 0.42], 1.4, false); bone([0.16 - 0.2 * s, 0.42], [0.17 - 0.22 * s, 0.04], 1.3, false);
    { const [x, y] = P2B([0.17 - 0.22 * s, 0.04]); for (let i = -1; i <= 2; i++) put(x + i, y, IDX['3']); }
    const raise = e.st === 'windup' ? Math.min(ANTIC, ANTIC * e.t / 0.4) : e.st === 'recover' ? Math.max(0, 1 - e.t * 4) : 0;
    const ha = -0.4 + raise * 2.7, ex = 0.06 + Math.sin(ha) * 0.28, ey = 1.33 - Math.cos(ha) * 0.28, hx = ex + Math.sin(ha + 0.3) * 0.26, hy = ey - Math.cos(ha + 0.3) * 0.26;
    const jaw = Math.max(0, Math.sin(time * 9 + e.phase)) > 0.5 ? 2 : 1;
    const head = () => { const [x, y] = P2B([0.07, 1.58]); drawStamp(SKULL[0], x, y); drawStamp(JAW, x, y + jaw); };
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
    const wind = e.st === 'windup', ch = e.st === 'charge', run = ch ? 26 : 4, FUR = ['5', '6', '7', '8'];
    const legs = [[-0.55, 0, true], [0.45, Math.PI, true], [-0.4, Math.PI * 0.5, false], [0.6, Math.PI * 1.5, false]];
    const leg = ([x, ph, back]) => {
      const a = ch ? Math.sin(time * run + ph) * 0.8 : wind && x > 0 ? Math.sin(time * 18) * 0.35 : Math.sin(A.walk * 2 + ph) * 0.25;
      const knee = [x + Math.sin(a) * 0.18, 0.28 + crouch * 0.5], paw = [x + Math.sin(a) * 0.3, 0.03 + crouch];
      limb([x, 0.55], knee, 2.8, 1.8, back, FUR); limb(knee, paw, 1.8, 1.5, back, FUR);
      const [px, py] = P2B(paw); for (let i = -1; i <= 2; i++) put(px + i, py, IDX[back ? '5' : '6']);
    };
    legs.filter((l) => l[2]).forEach(leg);
    limb([-0.6, 0.66], [0.1, 0.72], 6.6, 7.6, false, FUR); limb([0.1, 0.72], [0.62, 0.74], 7.6, 6.4, false, FUR); // 胴（肩が盛り上がる）
    for (let i = 0; i < 9; i++) { const [x, y] = P2B([-0.6 + i * 0.15, 0.96 + (i > 3 && i < 7 ? 0.04 : 0)]); const h = 3 + (i % 3) + (Math.sin(time * 6 + i) > 0.6 ? 1 : 0); for (let j = 0; j < h; j++) { put(x + Math.floor(j / 2), y - j, IDX.M); put(x + 1 + Math.floor(j / 2), y - j, IDX.M); } } // たてがみ
    { const [x, y] = P2B([-0.5, 0.9]); for (let i = 0; i < 18; i++) put(x + i, y - (i > 6 ? 1 : 0), IDX['8']); } // 背の月光
    legs.filter((l) => !l[2]).forEach(leg);
    const c = [0.75, 0.74], a = wind ? 0.22 : ch ? -0.18 : Math.sin(time * 2) * 0.04, R = (p) => rot(c, [c[0] + p[0], c[1] + p[1]], a);
    limb(R([-0.1, 0.02]), R([0.24, 0.02]), 5.0, 4.2, false, FUR); limb(R([0.24, 0.0]), R([0.44, -0.02]), 4.0, 3.0, false, FUR); // 頭と鼻づら
    limb(R([-0.04, 0.14]), R([0.02, 0.34]), 1.6, 0.6, false, FUR); // 耳
    for (const [fx, l] of [[0.32, 0.2], [0.14, 0.16]]) limb(R([fx, -0.08]), R([fx + 0.04, -0.1 - l * 0.6]), 1.0, 0.4, false, ['t', 't', '4', '4']); // 牙
    { const [x, y] = P2B(R([0.17, 0.07])); const ec = wind || ch ? 'r' : 'Y'; put(x, y, IDX[ec]); put(x + 1, y, IDX[ec]); put(x, y - 1, IDX[ec]); }
    { const [x, y] = P2B(R([0.44, 0.0])); put(x, y, IDX.o); } // 鼻
    outline(); flush(ctx);
  },
};
export const PIXEL_ENEMY_INFO = { PPU, PAL, BW, BH, KEYS, STAMPS: { GHOUL_HEAD, GHOUL_RAG, SKULL, JAW, PELVIS, RIBS, BONE_ITEM } };
