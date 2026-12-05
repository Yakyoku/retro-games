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
// 魔女: 緑の肌・鉤鼻のいぼ・白い乱れ髪（顔は帽子のつばの下だけ。帽子は別の部品で上に重ねる）
const HAG = { k: '#0e140a', 1: '#3e5a30', 2: '#5e8248', 3: '#8cb478', 4: '#bcdca4', b: '#1a2a12', e: '#ffd650', E: '#fff6c0', m: '#2a1010', t: '#f0ead0', w: '#2e4422', h: '#e8e4f0', H: '#a8a0bc' };
const HAG_CAST = { ...HAG, e: '#e070ff', E: '#ffe0ff' };
const HAG_FACE = [
  'Hhk2233333334k',
  'hk22333bbbb34k',
  'hk2233333eE334k',
  'hk12233333333444k',
  'hk122233333333344k',
  'Hk1222333w3332k44k',
  'hk122mmmmmm32k.kk',
  '.k1122mtmm22k',
  '..k11122222k',
  '...kkkkkkkk',
];
const HAT = { k: '#0a0614', 1: '#1a1230', 2: '#2a1d48', 3: '#3e2c66', 4: '#5a4488', p: '#6a2450', P: '#a8407a', z: '#d8b25a', Z: '#fff0a0' };
const WITCH_HAT = [
  '..........kk',
  '..........k3kk',
  '...........k33kk',
  '............k233k',
  '.............k233k',
  '.............k2234k',
  '.............k22234k',
  '............k122234k',
  '............k122234k',
  '...........k1222334k',
  '...........k1222334k',
  '..........k12222334k',
  '..........k122223334k',
  '.........k1122223334k',
  '.........k1122223334k',
  '........k11222223334k',
  '........k11222223334k',
  '.......k111222223334k',
  '.......k1112222233344k',
  '.......kppppPPPPPPppk',
  '.......kpppppzZzpppPk',
  '.kkkkkkkppppzkzppppPkkkkk',
  'k1122222222222223333344kk',
  'k11122222222222333334443k',
  '.kk1111222222222333344kk',
  '...kkkkkkkkkkkkkkkkkkk',
];
// 行の長さがまちまちでも右を '.' で埋めてそろえる（描くときは右端を気にしなくてよい）
const mk = (rows, ax, ay, pal) => { const w = Math.max(...rows.map((r) => r.length)); return { rows: rows.map((r) => r.padEnd(w, '.')), ax, ay, pal, w, h: rows.length }; };
// 魔王: 正面向きの仮面（左半分を描き、右半分は鏡写しで外側を 1 段暗く＝光は左上から）。目の数は形態で 2 → 3 → 5、位置は絵と同じ式
const MASK = { k: '#0a0610', 1: '#5a5070', 2: '#8a80a4', 3: '#b4acc8', 4: '#dcd4ec', b: '#3a2a4a', o: '#140818', e: '#ffd650', E: '#fff6c0', m: '#1a0a10', t: '#d8d0c0' };
const MASK_RED = { ...MASK, e: '#ff4630', E: '#ffd0b0' };
const MASK_HALF = [
  '......kkkkkkkk',
  '....kk44444444',
  '...k4444444444',
  '..k44444444444',
  '.k344444444444',
  '.k344444444444',
  'k3344444444444',
  'k3344444444444',
  'k3333bbbb44444',
  'k3334444b44444',
  'k3234444444444',
  'k3233444444444',
  'k3223334444434',
  '.k322233344434',
  '.k3b2223334434',
  '.k32b222333444',
  '..k32b22233333',
  '..k3222mmmmmmm',
  '..k322mtmtmtmt',
  '...k32mmmmmmmm',
  '...k322mmmmmmm',
  '....k322tmtmtm',
  '.....k322mmmmm',
  '......kk322222',
  '........kkkkkk',
];
const DIM = { 4: '3', 3: '2', 2: '1' };
const MASK_BASE = MASK_HALF.map((r) => r + r.slice(0, 13).split('').map((c, i) => (i < 7 ? DIM[c] || c : c)).reverse().join('')); // 暗くするのは外側だけ（真ん中に継ぎ目を作らない）
const maskCache = new Map();
function lordMask(ph, red) {
  const key = ph + (red ? 'r' : ''); let rows = maskCache.get(key); if (rows) return rows;
  const g = MASK_BASE.map((r) => r.split(''));
  const eyes = ph >= 2 ? [[-0.2, 0.05], [0.2, 0.05], [0, 0.25]] : [[-0.18, 0.05], [0.18, 0.05]];
  if (ph >= 3) eyes.push([-0.33, 0.22], [0.33, 0.22]);
  const SOCK = ['.ooo.', 'ooeEo', 'oeeeo', '.ooo.'];
  for (const [x, y] of eyes) { const cx = 13 + Math.round(x * 24) - 2, cy = 11 - Math.round(y * 24) - 1;
    SOCK.forEach((r, j) => [...r].forEach((c, i) => { if (c !== '.' && g[cy + j] && g[cy + j][cx + i] && g[cy + j][cx + i] !== '.') g[cy + j][cx + i] = c; })); }
  rows = g.map((r) => r.join('')); maskCache.set(key, rows); return rows;
}
export const BOSS_PARTS = {
  gravekeeper: {
    // 顔: 頭巾の中の原点（bosses.js で translate/rotate した直後）。x は −0.125〜0.58u、y は +0.42〜−0.46u
    face: (b) => mk(b.st === 'chargeWind' || b.st === 'charge' ? FACE_ANGRY : FACE, 3, 10, b.st === 'chargeWind' || b.st === 'charge' ? ANGRY : SKIN),
    // 刃: シャベルの枠の原点。刃は x −0.42〜0.46u、y −1.92〜−2.92u（柄の付け根は −1.9u 付近）
    blade: () => mk(BLADE, 10, -46, IRON),
  },
  lord: {
    // 頭の枠（bosses.js の translate(0, 3.35) の直後）。王冠の付け根（y 0.45u〜）は絵のまま残す
    face: (b) => mk(lordMask(b.phase || 1, b.st === 'sweepWind'), 13, 11, b.st === 'sweepWind' ? MASK_RED : MASK),
  },
  witch: {
    // 頭の枠（bosses.js の translate(0.1, 1.75) の直後）。顔はつばの下（y +2〜−8 ドット）、帽子はつば〜先（y +27〜+2）
    face: (b) => mk(HAG_FACE, 5, 2, b.st === 'fanWind' || b.st === 'boltWind' ? HAG_CAST : HAG),
    hat: () => mk(WITCH_HAT, 13, 27, HAT),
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
