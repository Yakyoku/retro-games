// 月影の魔城 — 鎧の騎士のドット絵（1 単位 = 24 ドット、19 色）
// 頭・胴・肩当て・籠手・靴は 1 ドットずつ手で置いた部品。手足は骨格ポーズ（shared/anim.js）の関節に沿って
// ドット単位で塗り、最後に全体へ 1 ドットの輪郭を付ける。どの動きもポーズの補間のまま、にじまないドット絵で出る。
const PPU = 24;                 // 1 単位あたりのドット
const BW = 64, BH = 72;         // 作業用の板（足元が OX, OY）
const OX = 30, OY = 64;
// パレット（0 は透明）
const PAL = {
  '.': null, k: '#0b0a14',
  1: '#353d55', 2: '#56637e', 3: '#8592ab', 4: '#bcc7d9', 5: '#f2f6ff',
  g: '#e0bb62', G: '#8a6a2a', r: '#ec4a30', R: '#9a2418', v: '#05070d', e: '#8cd8ff',
  l: '#5a3e28', L: '#2e2016', w: '#fff4c0',
  c: '#14205a', C: '#22389a', b: '#3456c8', B: '#5a7ae6',
  // 鎧なし: 肌（暗→明）・赤い胴着・濃い脚衣・髪・靴・白目・口
  S: '#8a5a3c', T: '#c08a64', U: '#f0c8a0', V: '#ffe4c4',
  x: '#5a1418', y: '#8a2a2a', z: '#c63b3b', Z: '#e86a5a',
  p: '#1e1824', q: '#2a2432', Q: '#3e3448', P: '#5a4c66',
  h: '#3a2210', H: '#6a4426', n: '#4a2e1a', W: '#ffffff', M: '#6a1e1e',
};
const KEYS = ['.', ...Object.keys(PAL).filter((k) => k !== '.')]; // 0 番を透明に固定（数字のキーは先に並ぶため明示する）
const IDX = Object.fromEntries(KEYS.map((k, i) => [k, i]));
const RGB = KEYS.map((k) => (PAL[k] ? [parseInt(PAL[k].slice(1, 3), 16), parseInt(PAL[k].slice(3, 5), 16), parseInt(PAL[k].slice(5, 7), 16)] : null));
const stamp = (rows, ax, ay) => ({ rows, ax, ay, w: Math.max(...rows.map((r) => r.length)), h: rows.length });

// ---- 手描きの部品（右向き。ax, ay がつなぎ目）
const HEAD = [stamp([ // 兜: 羽根・鶏冠・面頬・のぞき穴（羽根はまっすぐ）
  '....RRr.......',
  '...Rrrrr......',
  '..Rrrrrrk.....',
  '..RRrkkkkkk...',
  '...Rk2344445k.',
  '....k234444555k',
  '...k2334444455k',
  '...k23334kkkkkkk',
  '...k2333kvvvvevk',
  '...k2233k3343345k',
  '...k2223kvvvvvvk',
  '...k12233333kkk.',
  '....k122222kk...',
  '.....kGggGk.....',
], 8, 13), stamp([ // 羽根が後ろへなびく
  '..............',
  '.RRRrr........',
  'RRrrrrrrk.....',
  '.RRRrkkkkkk...',
  '...Rk2344445k.',
  '....k234444555k',
  '...k2334444455k',
  '...k23334kkkkkkk',
  '...k2333kvvvvevk',
  '...k2233k3343345k',
  '...k2223kvvvvvvk',
  '...k12233333kkk.',
  '....k122222kk...',
  '.....kGggGk.....',
], 8, 13)];
const TORSO = stamp([ // 胸当て（金の紋章）・腰帯・草摺
  '...kkkkkkkk...',
  '..k22334444k..',
  '.k1223344455k.',
  '.k12233444g54k',
  '.k1223344ggg4k',
  '.k12233444g44k',
  '.k122233344k..',
  '..k1222333k...',
  '..kGgggggggk..',
  '..k1l23332lk..',
  '..k12k2332k1k.',
  '..k1k.k22k.k1k',
  '...k...kk...k.',
], 6, 8);
const PAULDRON = stamp([ // 肩当て（3 枚重ね）
  '..kkkk..',
  '.k4555k.',
  'k344455k',
  'k2334g4k',
  'k12233k.',
  '.kkkkk..',
], 4, 1);
const PAULDRON_B = stamp([
  '..kkkk..',
  '.k3444k.',
  'k233344k',
  'k12233k.',
  '.kkkkk..',
], 4, 1);
const HAND = stamp(['.kk.', 'k34k', 'k23k', '.kk.'], 1, 1);
const HAND_B = stamp(['.kk.', 'k23k', 'k12k', '.kk.'], 1, 1);
const BOOT = stamp(['.kkkk..', 'k23445k', 'k122334k', '.kkkkkk.'], 2, 1);
const BOOT_B = stamp(['.kkkk..', 'k12334k', 'k112223k', '.kkkkkk.'], 2, 1);
// 決めコマの靴: 蹴り出し（かかとが上がり、つま先で地面を押す）と接地（かかとから着いて、つま先が上がる）
const BOOT_TOE = stamp(['kk.....', 'k3kk...', 'k234kk.', '.k1234k', '..kkkkk'], 1, 1);
const BOOT_TOE_B = stamp(['kk.....', 'k2kk...', 'k123kk.', '.k1123k', '..kkkkk'], 1, 1);
const BOOT_HEEL = stamp(['.....kk', '.kkkk5k', 'k23445k', 'k1223k.', '.kkkk..'], 2, 2);
const BOOT_HEEL_B = stamp(['.....kk', '.kkkk4k', 'k12334k', 'k1112k.', '.kkkk..'], 2, 2);
// 蹴り出しの土ぼこり（輪郭なしで後から置く）
const DUST = ['..4.', '.4.3', '3.4.', '.3..'];

// ---- 作業板
let cv = null, cx = null, img = null, buf = null;
function board() {
  if (!cv) { cv = document.createElement('canvas'); cv.width = BW; cv.height = BH; cx = cv.getContext('2d'); img = cx.createImageData(BW, BH); buf = new Uint8Array(BW * BH); }
  buf.fill(0);
}
const put = (x, y, c) => { x |= 0; y |= 0; if (x >= 0 && y >= 0 && x < BW && y < BH) buf[y * BW + x] = c; };
const P2B = ([x, y]) => [OX + x * PPU, OY - y * PPU];
function drawStamp(s, x, y, flipX = false) {
  const x0 = Math.round(x) - (flipX ? s.w - 1 - s.ax : s.ax), y0 = Math.round(y) - s.ay;
  for (let j = 0; j < s.h; j++) { const row = s.rows[j]; for (let i = 0; i < row.length; i++) { const ch = row[i]; if (ch === '.') continue; put(x0 + (flipX ? s.w - 1 - i : i), y0 + j, IDX[ch]); } }
}
// 手足: 線分 a→b を太さ r0→r1 で塗る。光は左上から（前の手足は明るく、奥は 1 段暗く）
function limb(a, b, r0, r1, back, ramp) {
  const [ax, ay] = P2B(a), [bx, by] = P2B(b);
  const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy || 1e-6;
  const lx = Math.min(ax, bx) - 4, hx = Math.max(ax, bx) + 4, ly = Math.min(ay, by) - 4, hy = Math.max(ay, by) + 4;
  for (let y = Math.floor(ly); y <= hy; y++) for (let x = Math.floor(lx); x <= hx; x++) {
    const px = x + 0.5 - ax, py = y + 0.5 - ay, t = Math.max(0, Math.min(1, (px * dx + py * dy) / L2));
    const qx = px - dx * t, qy = py - dy * t, d = Math.sqrt(qx * qx + qy * qy), r = r0 + (r1 - r0) * t; // hypot より軽い（1 フレームに数千回呼ぶ）
    if (d > r) continue;
    const lit = -(qx * 0.7 + qy * 0.7) / r; // 左上ほど大きい
    let i = lit > 0.45 ? 3 : lit > -0.1 ? 2 : lit > -0.6 ? 1 : 0;
    if (back) i = Math.max(0, ramp.indexOf(ramp[i]) - 1); // 同じ色が並ぶ段は最初の位置から 1 段下げる（以前の式と同じ結果）
    const c = ramp[i];
    put(x, y, IDX[c]);
  }
}
function outline() {
  const k = IDX.k, out = [];
  for (let y = 0; y < BH; y++) for (let x = 0; x < BW; x++) {
    if (buf[y * BW + x]) continue;
    if ((x > 0 && buf[y * BW + x - 1] && buf[y * BW + x - 1] !== k) || (x < BW - 1 && buf[y * BW + x + 1] && buf[y * BW + x + 1] !== k) ||
        (y > 0 && buf[(y - 1) * BW + x] && buf[(y - 1) * BW + x] !== k) || (y < BH - 1 && buf[(y + 1) * BW + x] && buf[(y + 1) * BW + x] !== k)) out.push(y * BW + x);
  }
  for (const i of out) buf[i] = k;
}
function flush(flash) {
  const d = img.data;
  for (let i = 0; i < buf.length; i++) {
    const c = RGB[buf[i]], o = i * 4;
    if (!c) { d[o + 3] = 0; continue; }
    if (flash > 0) { d[o] = c[0] + (255 - c[0]) * flash; d[o + 1] = c[1] + (255 - c[1]) * flash; d[o + 2] = c[2] + (255 - c[2]) * flash; }
    else { d[o] = c[0]; d[o + 1] = c[1]; d[o + 2] = c[2]; }
    d[o + 3] = 255;
  }
  cx.putImageData(img, 0, 0);
}

// 走りの決めコマ: 蹴り出し（半周期の 0.6〜0.92、脚が後ろ）はつま先、接地（0.92〜0.1、脚が前）はかかとの靴
export function bootKind(P, leg) {
  // 足首の角度があればそれで決める（anim.js の ankF/ankB: + でつま先が下がる）
  if ((P.rev || 0) > 0.3 && leg === P.legB) return 'toe'; // 切り返しの踏ん張り: 後ろの足はつま先を床に立てて蹴り返す
  const ank = leg === P.legF ? P.ankF : leg === P.legB ? P.ankB : null;
  const flex = leg === P.legF ? P.flexF : leg === P.legB ? P.flexB : 0;
  if (ank > 0.3 && flex > 0.5) return 'toe'; // 立っている間にかかとを上げた足（投げ・構え・しゃがみ）は母指球で立つ靴
  if (ank != null && P.runK != null) return ank > 0.3 ? 'toe' : ank < -0.15 ? 'heel' : 'flat';
  if (P.runK == null) return 'flat';
  const k = P.runK;
  if (k > 0.6 && k < 0.92 && leg[0] < -0.3) return 'toe';
  if ((k > 0.92 || k < 0.1) && leg[0] > 0.35) return 'heel';
  return 'flat';
}
function bootFor(P, leg, flat, toe, heel) { const b = bootKind(P, leg); return b === 'toe' ? toe : b === 'heel' ? heel : flat; }
function keyFX(P, J) {
  // 蹴り出しの土ぼこり: つま先の後ろの地面に
  for (const L of [J.legF, J.legB]) {
    if (P.runK == null || P.runK < 0.68 || P.runK > 0.88) continue;
    const [fx] = P2B(L[1]); if (L[1][0] > -0.05) continue; // 後ろへ伸びた脚だけ
    DUST.forEach((r, j) => [...r].forEach((c, i) => { if (c !== '.') { const x = Math.round(fx) - 6 + i, y = OY - 3 + j; if (!buf[y * BW + x]) put(x, y, IDX[c]); } }));
  }
  // 切り返しの決めコマ: 踏ん張る後ろの足から、流れてきた向き（体の後ろ）へ靴底が床をこすった筋と、筋の端の土ぼこり。踏ん張りが強いほど長い
  if ((P.rev || 0) > 0.2) {
    const [fx] = P2B(J.legB[1]), L = Math.round(4 + 10 * P.rev), x0 = Math.round(fx) - 2;
    for (let i = 0; i < L; i++) {
      const x = x0 - i, fade = i / L;
      if (!buf[(OY - 1) * BW + x] && !(fade > 0.6 && (x & 1))) put(x, OY - 1, IDX[fade < 0.35 ? '4' : '3']); // 床のすぐ上の筋（先は網点で薄く）
      if (i % 3 === 1 && fade < 0.7 && !buf[(OY - 2) * BW + x]) put(x, OY - 2, IDX['3']); // 跳ねた砂粒
    }
    DUST.forEach((r, j) => [...r].forEach((c, i) => { if (c !== '.') { const x = x0 - L - 2 + i, y = OY - 4 + j; if (!buf[y * BW + x]) put(x, y, IDX[c]); } }));
  }
  // 振り抜きの残像: 溜めの腕の角度（3.0）から今の腕までを、肩を中心に弧で塗る（外ほど明るく、古いほど網点で薄く）
  const te = P.throwE ?? -1;
  if (te >= 0.03 && te <= 0.1 && J.sh) {
    const a1 = P.armF[0], a0 = 3.0, R = (0.3 + 0.28) * PPU, [sx, sy] = P2B(J.sh), fade = 1 - (te - 0.03) / 0.07;
    for (let a = a1; a <= a0; a += 0.02) {
      const q = (a - a1) / (a0 - a1); // 0 = 腕の所、1 = 振り始め
      if (q > fade) break;
      for (const [dr, c] of [[7, '5'], [6, '5'], [5, '5'], [4, '4'], [3, '4'], [2, '3'], [1, '3']]) { // 籠手から武器の先までの帯（すき間なく）
        if (q > 0.5 && dr < 3) continue; // 古い所ほど細く
        const x = Math.round(sx + Math.sin(a) * (R + dr)), y = Math.round(sy + Math.cos(a) * (R + dr));
        if (q > 0.25 && (x + y) & 1) continue; // 古い所は網点
        if (!buf[y * BW + x]) put(x, y, IDX[c]);
      }
    }
  }
}
// 騎士（鎧あり）を描く。ctx は足元が原点・上が +y・右が前（向きは呼ぶ側で反転済み）
export function drawPixelKnight(ctx, P, J, opt = {}) {
  board();
  const STEEL = ['1', '2', '3', '4'], STEEL_F = ['2', '3', '4', '5'];
  const knee = (L) => L[0], foot = (L) => L[1];
  // マント（いちばん奥）: 肩から下がる点列に沿って、下ほど広く塗る。裾に金の縁
  if (opt.cape && opt.cape.length > 2) {
    const C = opt.cape, n = C.length;
    for (let i = 0; i < n - 1; i++) limb(C[i], C[i + 1], 2.4 + i * 0.45, 2.4 + (i + 1) * 0.45, false, ['c', 'C', 'b', 'B']);
    const [ex, ey] = P2B(C[n - 1]); for (let dx = -3; dx <= 3; dx++) put(ex + dx, ey + 3, IDX.g);
    buf.fill(0, (OY + 1) * BW); // 地面より下へはみ出した裾は描かない
  }
  // 奥の脚・奥の腕
  limb(J.hip, knee(J.legB), 2.6, 2.2, true, STEEL); limb(knee(J.legB), foot(J.legB), 2.2, 1.8, true, STEEL);
  { const [fx, fy] = P2B(foot(J.legB)); drawStamp(bootFor(P, P.legB, BOOT_B, BOOT_TOE_B, BOOT_HEEL_B), fx, fy); }
  limb(J.shB || J.sh, J.armB[0], 1.9, 1.7, true, STEEL); limb(J.armB[0], J.armB[1], 1.7, 1.5, true, STEEL);
  { const [hx, hy] = P2B(J.armB[1]); drawStamp(HAND_B, hx, hy); }
  { const [sx, sy] = P2B(J.shB || J.sh); drawStamp(PAULDRON_B, sx - 3, sy); }
  // 胴（前かがみが大きいときは段階的にずらす）
  { const [hx, hy] = P2B(J.hip), [nx, ny] = P2B(J.neck); const lean = Math.atan2(nx - hx, hy - ny);
    if (Math.abs(lean) < 0.5) drawStamp(TORSO, (hx + nx) / 2, hy);
    else { drawStamp(TORSO, hx + Math.sin(lean) * 3, hy - 1); limb(J.hip, J.neck, 3.2, 3.6, false, STEEL); } }
  // 前の脚
  limb(J.hip, knee(J.legF), 2.7, 2.3, false, STEEL_F); limb(knee(J.legF), foot(J.legF), 2.3, 1.9, false, STEEL_F);
  { const [kx, ky] = P2B(knee(J.legF)); put(kx + 1, ky, IDX.g); put(kx + 1, ky - 1, IDX.w); put(kx, ky, IDX.G); }
  { const [fx, fy] = P2B(foot(J.legF)); drawStamp(bootFor(P, P.legF, BOOT, BOOT_TOE, BOOT_HEEL), fx, fy); }
  // 頭（羽根は速さでなびく形に切り替え）
  // 首の上下（視線・見回し。P.head が − で見上げる）を 1 ドットの上下にする
  const gy = P.head < -0.22 ? -1 : P.head > 0.22 ? 1 : 0;
  { const [hx, hy] = P2B(J.neck); drawStamp(HEAD[(opt.plume ?? 0) > 0.35 ? 1 : 0], hx, hy + 1 + gy, (P.lookBack || 0) > 0.5); } // 後ろの気配へ振り向くと兜が裏返る
  // 前の腕と肩当て
  { const [sx, sy] = P2B(J.shF || J.sh); drawStamp(PAULDRON, sx, sy); }
  limb(J.shF || J.sh, J.armF[0], 2.0, 1.8, false, STEEL_F); limb(J.armF[0], J.armF[1], 1.8, 1.6, false, STEEL_F);
  { const [ex, ey] = P2B(J.armF[0]); put(ex, ey, IDX.g); }
  { const [hx, hy] = P2B(J.armF[1]); drawStamp(HAND, hx, hy); }
  outline();
  keyFX(P, J); // 決めコマの飾り（土ぼこり・振り抜きの残像）
  // 兜の気合: 面頬の息穴から前へ白い息（輪郭なし・薄い所は網点）。のぞき穴の光の位置 (0.235, 0.018) を頭の座標の基準にする
  const vb = (P.lookBack || 0) > 0.5 ? null : opt.breath || null; // anim.js の visorBreath（呼ぶ側が渡す）
  if (vb) { const [hx, hy] = P2B(J.neck), ex = Math.round(hx) + 5, ey = Math.round(hy) - 4 + gy * 2;
    for (const f of vb.puffs) { const cx0 = ex + (f.x - 0.235) * PPU, cy0 = ey - (f.y - 0.018) * PPU, R = Math.max(1, f.r * PPU);
      for (let y = Math.floor(cy0 - R); y <= Math.ceil(cy0 + R); y++) for (let x = Math.floor(cx0 - R); x <= Math.ceil(cx0 + R); x++) {
        const q = Math.hypot(x - cx0, y - cy0) / R; if (q > 1 || buf[y * BW + x]) continue;
        if (f.a < 0.55 && (x + y) & 1) continue; if (f.a < 0.3 && (x & 1)) continue;
        put(x, y, IDX[q < 0.5 && f.a > 0.5 ? '5' : '4']); } } }
  // のぞき穴の光（表情で強さが変わる）
  flush(opt.flash || 0);
  if (opt.eye) { const [hx, hy] = P2B(J.neck); cx.fillStyle = opt.eye; { if (!(P.blink > 0.5)) { const wide = P.mood === 'brave' || P.mood === 'joy' || P.mood === 'win' || (vb && vb.k > 0.4); cx.fillRect(Math.round(hx) + 4, Math.round(hy) - 4 + gy * 2, wide ? 3 : 2, 1); if (P.mood === 'brave') cx.fillRect(Math.round(hx) + 6, Math.round(hy) - 5 + gy * 2, 1, 1); if (vb && vb.k > 0.6) { cx.fillStyle = '#ffffff'; cx.fillRect(Math.round(hx) + 5, Math.round(hy) - 4 + gy * 2, 1, 1); cx.fillRect(Math.round(hx) + 7, Math.round(hy) - 5 + gy * 2, 1, 1); } } } } // 構えは光が 3 ドットに伸び、先が上へ吊り上がる（にらむ目）・喜びも 3 ドット // まばたきの間は光が消える // のぞき穴の中で光も上下に動く
  ctx.save(); ctx.imageSmoothingEnabled = false; ctx.scale(1 / PPU, -1 / PPU); ctx.drawImage(cv, -OX, -OY); ctx.restore();
}
// ---- 鎧なしの騎士（赤い胴着・素顔）。顔の部品は表情ごとに 1 ドットずつ置く
const BARE_HEAD = stamp([
  '...hhhhhh....',
  '..hHHHHHHh...',
  '.hHTTHHHHHh..',
  '.hHHHTHHHHHh.',
  'hHHHHHHHHHHHh',
  'hHHHHUUUUUUhh',
  'hHHHTUUUUUUU.',
  'hHHTUUUUUUUUU',
  '.hHTUUUUUUUUU',
  '.hTTUUUUUUUUV',
  '..TTUUUUUUUU.',
  '..TTTUUUUUUT.',
  '...TTTTTTTT..',
  '.....TTTT....',
], 6, 13);
const BARE_HAIR_UP = stamp([ // 慌てたとき・速いとき、髪が逆立つ
  '..h.h.h.h....',
  '.hHhHhHhHh...',
], 6, 1);
// 顔の部品（頭の板の左上が 0,0。右が前）。[x, y, 色]
const FACE = {
  calm: [[8, 6, 'h'], [9, 6, 'h'], [10, 6, 'h'], [8, 7, 'W'], [9, 7, 'v'], [8, 8, 'W'], [9, 8, 'v'], [9, 10, 'M'], [10, 10, 'M']],
  worried: [[8, 5, 'h'], [9, 5, 'h'], [10, 6, 'h'], [8, 7, 'W'], [9, 7, 'v'], [8, 8, 'W'], [9, 8, 'v'], [10, 10, 'M'], [3, 6, 'e'], [3, 7, 'e'], [2, 7, 'e']],
  panic: [[8, 5, 'h'], [9, 5, 'h'], [10, 4, 'h'], [8, 7, 'W'], [9, 7, 'W'], [10, 7, 'W'], [8, 8, 'W'], [9, 8, 'v'], [10, 8, 'W'], [9, 10, 'M'], [10, 10, 'M'], [9, 11, 'M'], [10, 11, 'M'], [7, 9, 'z']],
  hurt: [[8, 6, 'h'], [9, 7, 'h'], [8, 8, 'h'], [11, 6, 'h'], [10, 7, 'h'], [11, 8, 'h'], [9, 10, 'M'], [10, 11, 'M'], [11, 10, 'M']],
  effort: [[8, 5, 'h'], [9, 6, 'h'], [10, 6, 'h'], [8, 7, 'W'], [9, 7, 'v'], [9, 10, 'W'], [10, 10, 'W'], [11, 10, 'W'], [9, 11, 'M'], [10, 11, 'M'], [11, 11, 'M']],
  win: [[8, 7, 'h'], [9, 6, 'h'], [10, 7, 'h'], [9, 9, 'M'], [10, 10, 'M'], [11, 10, 'M'], [12, 9, 'M'], [10, 9, 'W'], [11, 9, 'W'], [7, 9, 'z']],
};
const BARE_BOOT = stamp(['.nnnn.', 'nnnnnn'], 2, 1);
// 騎士（鎧なし）を描く。手足は鎧ありと同じ関節に沿って塗る
export function drawPixelKnightBare(ctx, P, J, opt = {}) {
  board();
  const SKIN = ['S', 'T', 'U', 'V'], TUNIC = ['x', 'y', 'z', 'Z'], PANTS = ['p', 'q', 'Q', 'P'];
  const knee = (L) => L[0], foot = (L) => L[1];
  // 奥の脚・奥の腕
  limb(J.hip, knee(J.legB), 2.2, 1.9, true, PANTS); limb(knee(J.legB), foot(J.legB), 1.9, 1.6, true, PANTS);
  { const [fx, fy] = P2B(foot(J.legB)); drawStamp(BARE_BOOT, fx, fy); }
  limb(J.shB || J.sh, J.armB[0], 1.7, 1.5, true, TUNIC); limb(J.armB[0], J.armB[1], 1.5, 1.3, true, SKIN);
  { const [hx, hy] = P2B(J.armB[1]); put(hx, hy, IDX.T); put(hx + 1, hy, IDX.T); put(hx, hy + 1, IDX.S); }
  // 胴着（下ほど少し広い）と革の帯
  limb(J.hip, J.neck, 3.6, 3.0, false, TUNIC);
  { const [hx, hy] = P2B(J.hip), [nx, ny] = P2B(J.neck);
    for (let i = -3; i <= 3; i++) { put(hx + i, hy - 1, IDX.l); put(hx + i, hy - 2, IDX.L); } put(hx + 2, hy - 1, IDX.g); put(hx + 2, hy - 2, IDX.G);
    for (let k = 1; k <= 2; k++) { const t = k / 3, x = hx + (nx - hx) * t, y = hy + (ny - hy) * t; put(x + 1, y, IDX.x); put(x, y + 1, IDX.x); } } // しわ
  // 前の脚
  limb(J.hip, knee(J.legF), 2.3, 2.0, false, PANTS); limb(knee(J.legF), foot(J.legF), 2.0, 1.7, false, PANTS);
  { const [fx, fy] = P2B(foot(J.legF)); drawStamp(BARE_BOOT, fx, fy); }
  // 頭と顔
  const gy = P.head < -0.22 ? -1 : P.head > 0.22 ? 1 : 0; // 視線・見回しの首の上下（1 ドット）
  { const [hx, hy0] = P2B(J.neck), hy = hy0 + gy, x0 = Math.round(hx) - BARE_HEAD.ax, y0 = Math.round(hy) + 1 - BARE_HEAD.ay;
    const fl = (P.lookBack || 0) > 0.5, fx = (x) => (fl ? Math.round(hx) + BARE_HEAD.ax - x - x0 : x); // 振り向き: 頭と顔を左右に裏返す
    drawStamp(BARE_HEAD, hx, hy + 1, fl);
    const fm = P.mood === 'joy' ? 'win' : P.mood === 'brave' ? 'effort' : P.mood === 'sad' ? 'worried' : P.mood, mood = FACE[fm] ? fm : 'calm'; // 喜び→笑顔・構え→気合の顔（anim.js の FACE_MOOD）
    if (mood === 'panic' || (opt.plume ?? 0) > 0.35) drawStamp(BARE_HAIR_UP, hx, hy + 1 - 14, fl); // 頭の上の 2 段
    // まばたき: 白目と瞳（W・v）を消して、目の下の段に閉じた線を引く
    const face = P.blink > 0.5 ? FACE[mood].filter(([, , c]) => c !== 'W' && c !== 'v').concat([[8, 8, 'h'], [9, 8, 'h']]) : FACE[mood];
    const m = P.mouth || 0, open = m > 0.25 && mood !== 'win'; // 口を開けている間は、顔の口の画素の代わりに開きに応じた穴を置く（上の段は歯）
    for (const [x, y, c] of face) if (!(open && c === 'M')) put(x0 + fx(x), y0 + y, IDX[c]);
    if (open) { const w = m > 0.7 ? 3 : 2, h = 1 + (m > 0.5 ? 1 : 0) + (m > 0.8 ? 1 : 0); for (let i = 0; i < w; i++) { put(x0 + fx(9 + i), y0 + 10, IDX.W); for (let j = 1; j <= h; j++) put(x0 + fx(9 + i), y0 + 10 + j, IDX.M); } } }
  // 前の腕（赤い袖と素手）
  limb(J.shF || J.sh, J.armF[0], 1.8, 1.6, false, TUNIC); limb(J.armF[0], J.armF[1], 1.6, 1.4, false, SKIN);
  { const [hx, hy] = P2B(J.armF[1]); put(hx, hy, IDX.U); put(hx + 1, hy, IDX.U); put(hx, hy + 1, IDX.T); put(hx + 1, hy - 1, IDX.V); }
  outline();
  flush(opt.flash || 0);
  ctx.save(); ctx.imageSmoothingEnabled = false; ctx.scale(1 / PPU, -1 / PPU); ctx.drawImage(cv, -OX, -OY); ctx.restore();
}
// 1 体が使う色（アーケード基板の 1 スプライト 24 色までに収める）
const VARIANTS = { armor: ['k', '1', '2', '3', '4', '5', 'g', 'G', 'r', 'R', 'v', 'e', 'l', 'L', 'w', 'c', 'C', 'b', 'B'], bare: ['k', 'v', 'e', 'l', 'L', 'g', 'G', 'S', 'T', 'U', 'V', 'x', 'y', 'z', 'Z', 'p', 'q', 'Q', 'P', 'h', 'H', 'n', 'W', 'M'] };
export const PIXEL_KNIGHT = { PPU, PAL, FACE, VARIANTS, STAMPS: { HEAD, TORSO, PAULDRON, PAULDRON_B, HAND, HAND_B, BOOT, BOOT_B, BOOT_TOE, BOOT_TOE_B, BOOT_HEEL, BOOT_HEEL_B, BARE_HEAD, BARE_HAIR_UP, BARE_BOOT } };
