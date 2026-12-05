// 月影の魔城 — ボスのドット絵化。ベクターの絵を 1 単位 = 24 ドット（騎士・魔物と同じ密度）の板に描き、
// ① 半透明の縁は 2×2 の網点で「塗る／塗らない」に分け ② 色合いは保ったまま明るさを 8 段に丸め ③ 外側に 1 ドットの輪郭を付ける。
// 動き・予兆・やられ方はベクター版の式のまま、にじまないドット絵で出る（設定「キャラの絵」でベクターに戻せる）。
import { BOSS_PARTS, stampPart } from './bossparts.js';
export const BOSS_PPU = 24;
const OUT = [11, 10, 20];
const BAYER = [0, 2, 3, 1]; // 2×2
const LEVELS = 8;
let low = null;
export function bossBoard(units) {
  const n = Math.ceil(units * BOSS_PPU);
  if (!low || low.width !== n) { low = document.createElement('canvas'); low.width = low.height = n; }
  const c = low.getContext('2d', { willReadFrequently: true }); c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, n, n); // 毎回読み戻すので CPU 側に置く
  return { cv: low, c, n };
}
// 板の画素をドット絵に置き直す（その場で書き換える）
// b を渡すと、描画中に覚えた位置（b._anc）へ手置きの部品（顔・武器）を重ねる（bossparts.js）
export function pixelizeBoard(cv, b) {
  const c = cv.getContext('2d', { willReadFrequently: true }), W = cv.width, H = cv.height, im = c.getImageData(0, 0, W, H), d = im.data;
  const solid = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, o = i * 4, a = d[o + 3];
    if (a === 0) continue;
    const b = BAYER[(y & 1) * 2 + (x & 1)];
    if (a >= 140 || (a >= 50 && b < 2) || (a >= 24 && b === 0)) {
      solid[i] = 1;
      // 色合いと鮮やかさはそのまま、明るさだけを 8 段に丸める（グラデーションが手描きの陰の段になる）
      const r = d[o], g = d[o + 1], bl = d[o + 2], v = Math.max(r, g, bl);
      if (v > 0) { const q = Math.max(1, Math.round((v / 255) * LEVELS)) / LEVELS * 255 / v; d[o] = Math.min(255, r * q); d[o + 1] = Math.min(255, g * q); d[o + 2] = Math.min(255, bl * q); }
      d[o + 3] = 255;
    } else d[o + 3] = 0;
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x; if (solid[i]) continue;
    if ((x > 0 && solid[i - 1] === 1) || (x < W - 1 && solid[i + 1] === 1) || (y > 0 && solid[i - W] === 1) || (y < H - 1 && solid[i + W] === 1)) {
      const o = i * 4; d[o] = OUT[0]; d[o + 1] = OUT[1]; d[o + 2] = OUT[2]; d[o + 3] = 255; solid[i] = 2;
    }
  }
  const set = b && b._anc && BOSS_PARTS[b.type];
  if (set) for (const [name, fn] of Object.entries(set)) if (b._anc[name]) { const part = fn(b); if (part) stampPart(d, W, H, part, b._anc[name]); } // null = その状態では貼らない
  c.putImageData(im, 0, 0);
  return solid;
}
