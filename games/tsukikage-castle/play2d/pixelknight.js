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
  const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy || 1e-6, L = Math.sqrt(L2), nx = -dy / L, ny = dx / L;
  const lx = Math.min(ax, bx) - 4, hx = Math.max(ax, bx) + 4, ly = Math.min(ay, by) - 4, hy = Math.max(ay, by) + 4;
  for (let y = Math.floor(ly); y <= hy; y++) for (let x = Math.floor(lx); x <= hx; x++) {
    const px = x + 0.5 - ax, py = y + 0.5 - ay, t = Math.max(0, Math.min(1, (px * dx + py * dy) / L2));
    const qx = px - dx * t, qy = py - dy * t, d = Math.hypot(qx, qy), r = r0 + (r1 - r0) * t;
    if (d > r) continue;
    const side = (qx * nx + qy * ny) / r * Math.sign(nx * -1 + ny * -1 || 1); // 左上側が負
    const lit = -(qx * 0.7 + qy * 0.7) / r; // 左上ほど大きい
    let c = lit > 0.45 ? ramp[3] : lit > -0.1 ? ramp[2] : lit > -0.6 ? ramp[1] : ramp[0];
    if (back) c = ramp[Math.max(0, ramp.indexOf(c) - 1)];
    void side; put(x, y, IDX[c]);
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
  { const [fx, fy] = P2B(foot(J.legB)); drawStamp(BOOT_B, fx, fy); }
  limb(J.sh, J.armB[0], 1.9, 1.7, true, STEEL); limb(J.armB[0], J.armB[1], 1.7, 1.5, true, STEEL);
  { const [hx, hy] = P2B(J.armB[1]); drawStamp(HAND_B, hx, hy); }
  { const [sx, sy] = P2B(J.sh); drawStamp(PAULDRON_B, sx - 3, sy); }
  // 胴（前かがみが大きいときは段階的にずらす）
  { const [hx, hy] = P2B(J.hip), [nx, ny] = P2B(J.neck); const lean = Math.atan2(nx - hx, hy - ny);
    if (Math.abs(lean) < 0.5) drawStamp(TORSO, (hx + nx) / 2, hy);
    else { drawStamp(TORSO, hx + Math.sin(lean) * 3, hy - 1); limb(J.hip, J.neck, 3.2, 3.6, false, STEEL); } }
  // 前の脚
  limb(J.hip, knee(J.legF), 2.7, 2.3, false, STEEL_F); limb(knee(J.legF), foot(J.legF), 2.3, 1.9, false, STEEL_F);
  { const [kx, ky] = P2B(knee(J.legF)); put(kx + 1, ky, IDX.g); put(kx + 1, ky - 1, IDX.w); put(kx, ky, IDX.G); }
  { const [fx, fy] = P2B(foot(J.legF)); drawStamp(BOOT, fx, fy); }
  // 頭（羽根は速さでなびく形に切り替え）
  { const [hx, hy] = P2B(J.neck); drawStamp(HEAD[(opt.plume ?? 0) > 0.35 ? 1 : 0], hx, hy + 1); }
  // 前の腕と肩当て
  { const [sx, sy] = P2B(J.sh); drawStamp(PAULDRON, sx, sy); }
  limb(J.sh, J.armF[0], 2.0, 1.8, false, STEEL_F); limb(J.armF[0], J.armF[1], 1.8, 1.6, false, STEEL_F);
  { const [ex, ey] = P2B(J.armF[0]); put(ex, ey, IDX.g); }
  { const [hx, hy] = P2B(J.armF[1]); drawStamp(HAND, hx, hy); }
  outline();
  // のぞき穴の光（表情で強さが変わる）
  flush(opt.flash || 0);
  if (opt.eye) { const [hx, hy] = P2B(J.neck); cx.fillStyle = opt.eye; cx.fillRect(Math.round(hx) + 4, Math.round(hy) - 4, 2, 1); }
  ctx.save(); ctx.imageSmoothingEnabled = false; ctx.scale(1 / PPU, -1 / PPU); ctx.drawImage(cv, -OX, -OY); ctx.restore();
}
export const PIXEL_KNIGHT = { PPU, PAL, STAMPS: { HEAD, TORSO, PAULDRON, PAULDRON_B, HAND, HAND_B, BOOT, BOOT_B } };
