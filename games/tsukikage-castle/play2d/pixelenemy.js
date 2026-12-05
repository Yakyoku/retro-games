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
};
export const PIXEL_ENEMY_INFO = { PPU, PAL, BW, BH, KEYS, STAMPS: { GHOUL_HEAD, GHOUL_RAG, SKULL, JAW, PELVIS, RIBS, BONE_ITEM } };
