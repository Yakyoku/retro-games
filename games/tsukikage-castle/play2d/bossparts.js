// 月影の魔城 — ボスの目立つ所（顔・武器）に重ねる、手で置いたドット部品。
// ボスはベクターの絵を 24 ドット／単位の板に描いてドット化している（pixelboss.js）。顔や武器は小さく、自動のドット化では
// 目鼻がつぶれやすいので、描くときに「部品の位置と向き」（その時点の変換行列）を覚えておき、ドット化の後で手置きの部品を
// 最近傍で貼る。行列をそのまま使うので、向き（左右反転）・傾き・溜めの揺れにもついて行き、ドットはにじまない。
const PPU = 24;

// 部品: rows（右向き・上が先頭の行）、ax, ay = 部品の原点（描画側の原点に重なるドット）、pal = 文字 → 色
const SKIN = { k: '#140c0a', 1: '#5e4a36', 2: '#93795c', 3: '#c6b08e', 4: '#ecdcb8', b: '#2e180c', o: '#1a0e08', e: '#ffd23a', E: '#fff4b0', m: '#3a1a12', t: '#f2e8cc', n: '#a8906e' };
const ANGRY = { ...SKIN, e: '#ff4a2a', E: '#ffd0a0' };
const FACE = [
  '....kkkkkkk......',
  '..kk3344443kk....',
  '.k23344444443k...',
  '.k233444444443k..',
  'k1233444444443k..',
  'k1233344444433k..',
  'k122bbbb34bbbbbk.',
  'k122oooo33ooooo3k',
  'k12ooeEo33oeEoo3k',
  'k122oooo334ooo33k',
  'k1222333344433nnk',
  'k12223333344433nk',
  'k1222233333344n3k',
  '.k122223333333kk.',
  '.k12mmmmmmmmmmk..',
  '.k12mtmtmmtmtmk..',
  '.k11mmmmmmmmmmk..',
  '.k112mtmtmtmm3k..',
  '..k112222233kk...',
  '...kk1112kkk.....',
  '.....kkkk........',
];
// 怒り（溜め・突進）: 眉を吊り上げ、口を大きく開けて歯をむく
const FACE_ANGRY = [
  '....kkkkkkk......',
  '..kk3344443kk....',
  '.k23344444443k...',
  '.k233444444443k..',
  'k1233444444443k..',
  'k12bb33444443bbk.',
  'k122bbbb34bbbb3k.',
  'k122oooo33ooooo3k',
  'k12ooeEo33oeEoo3k',
  'k122oooo334ooo33k',
  'k1222333344433nnk',
  'k12223333344433nk',
  'k12mmmmmmmmmmmn3k',
  '.k1mtmtmtmtmtmkk.',
  '.k1mmmmmmmmmmmk..',
  '.k1mmmmmmmmmmmk..',
  '.k1mtmtmtmtmtmk..',
  '.k11mmmmmmmmm3k..',
  '..k112222233kk...',
  '...kk1112kkk.....',
  '.....kkkk........',
];
// 錆びた大シャベルの刃（柄の付け根が上。刃先が下）
const IRON = { k: '#100e14', 1: '#3e444e', 2: '#5e6670', 3: '#8a949e', 4: '#c4ccd4', 5: '#eef2f6', r: '#7a3a1c', R: '#a8582a', s: '#4a2a14', w: '#5a3a1e', W: '#7a5a34' };
const BLADE = [
  '.........kWk.........',
  '.........kWk.........',
  '.......kkkwkkk.......',
  'kkkkkkk1222223kkkkkkk',
  'k5444443333333444445k',
  'k4333333333333333334k',
  'k3322223333332222234k',
  'k3222222332223222224k',
  'k3222r2222222222223k.',
  '.k22rRr222222222234k.',
  '.k222r222222222r234k.',
  '.k2222222222222R23k..',
  '..k222222222222234k..',
  '..k2222222r2222234k..',
  '...k22222rRr22223k...',
  '...k222222r222234k...',
  '....k222222222234k...',
  '....k22222222223k....',
  '.....k222222223k.....',
  '......k2222223k......',
  '.......k22224k.......',
  '........k224k........',
  '.........k5k.........',
  '..........k..........',
];
const mk = (rows, ax, ay, pal) => ({ rows, ax, ay, pal, w: Math.max(...rows.map((r) => r.length)), h: rows.length });
export const BOSS_PARTS = {
  gravekeeper: {
    // 顔: 頭巾の中の原点（bosses.js で translate/rotate した直後）。x は −0.125〜0.58u、y は +0.42〜−0.46u
    face: (b) => mk(b.st === 'chargeWind' || b.st === 'charge' ? FACE_ANGRY : FACE, 3, 10, b.st === 'chargeWind' || b.st === 'charge' ? ANGRY : SKIN),
    // 刃: シャベルの枠の原点。刃は x −0.42〜0.46u、y −1.92〜−2.92u（柄の付け根は −1.9u 付近）
    blade: () => mk(BLADE, 10, -46, IRON),
  },
};

// 描画中に呼ぶ: その時点の変換を覚える（ドット表示で、記録の箱 b._anc がある時だけ）
export function anchor(ctx, b, name) { if (b._anc && ctx.getTransform) b._anc[name] = ctx.getTransform(); }

const rgbCache = new Map();
const rgb = (hex) => { let v = rgbCache.get(hex); if (!v) { v = [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)]; rgbCache.set(hex, v); } return v; };
// 部品 1 つを板の画素へ貼る。M = 部品の原点での変換（ワールド u → 板のドット）。板のドットごとに逆変換で部品のドットを引く（最近傍）
export function stampPart(d, W, H, part, M) {
  const inv = M.inverse(), { rows, ax, ay, pal, w, h } = part;
  // 部品の四隅を板へ写して範囲を決める
  const cs = [[-ax, ay], [w - ax, ay], [-ax, ay - h], [w - ax, ay - h]].map(([x, y]) => M.transformPoint({ x: x / PPU, y: y / PPU }));
  const x0 = Math.max(0, Math.floor(Math.min(...cs.map((p) => p.x)))), x1 = Math.min(W - 1, Math.ceil(Math.max(...cs.map((p) => p.x))));
  const y0 = Math.max(0, Math.floor(Math.min(...cs.map((p) => p.y)))), y1 = Math.min(H - 1, Math.ceil(Math.max(...cs.map((p) => p.y))));
  let n = 0;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const q = inv.transformPoint({ x: x + 0.5, y: y + 0.5 });
    const i = Math.floor(q.x * PPU + ax), j = Math.floor(ay - q.y * PPU);
    if (j < 0 || j >= h || i < 0) continue;
    const ch = rows[j][i]; if (!ch || ch === '.') continue;
    const c = rgb(pal[ch]), o = (y * W + x) * 4; d[o] = c[0]; d[o + 1] = c[1]; d[o + 2] = c[2]; d[o + 3] = 255; n++;
  }
  return n;
}
// ドット化の後に呼ぶ: 覚えた位置へ、そのボスの部品をすべて貼る。貼ったドット数を返す
export function stampBossParts(cv, b) {
  const set = BOSS_PARTS[b.type], anc = b._anc; if (!set || !anc) return 0;
  const c = cv.getContext('2d', { willReadFrequently: true }), W = cv.width, H = cv.height, im = c.getImageData(0, 0, W, H);
  let n = 0;
  for (const [name, fn] of Object.entries(set)) if (anc[name]) n += stampPart(im.data, W, H, fn(b), anc[name]);
  if (n) c.putImageData(im, 0, 0);
  return n;
}
