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
// 炎騎士: 角の兜（覗き穴から溶岩の光・息抜きの穴）と、根元ほど白熱する大剣
const HELM = { k: '#0a0608', 1: '#1e161c', 2: '#352a32', 3: '#54474f', 4: '#807279', 5: '#b2a5ac', h: '#2a2228', H: '#4e424a', f: '#ff6a1a', F: '#ffb040', W: '#fff2b8' };
const FK_HELM = [
  '.k..................k',
  '.kk................kk',
  '.kHk..............kHk',
  '..kHk............kHk',
  '..kHhk..........khHk',
  '..kHhk..........khHk',
  '...kHhk........khHk',
  '...kHhk........khHk',
  '...kHhhk......khhHk',
  '....kHhk......khHk',
  '....kHhhk....khhHk',
  '.....kHhk....khHk',
  '.....kHhkkkkkkhHk',
  '.......k4555554kk',
  '......k345555554kk',
  '.....k33455555543k',
  '....k2334555555543k',
  '....k23344555555443k',
  '...k223344555554443k',
  '...k2233444555544433k',
  '...k22333kkkkkkkkkkkk',
  '...k2233kfFFWWFFFFffk',
  '...k22333kkkkkkkkkkk',
  '...k12233443k4k4k43k',
  '....k1223344344k4k3k',
  '....k11223333333332k',
  '.....kk11222222222kk',
  '.......kkkkkkkkkkk',
];
const BLADE_PAL = { k: '#1a0804', z: '#b88a3a', Z: '#f0d080', g: '#6a4a1e', W: '#fff6d0', Y: '#ffe08a', F: '#ffb040', f: '#ff7a24', r: '#c8401a' };
const FK_SWORD = (() => {
  const rows = ['kkkkkkkkkkk', 'kZZzzzzzzgk', 'kkkkWYFkkkk']; // 鍔（金）と根元
  const n = 32;
  for (let i = 0; i < n; i++) { // 根元は白熱 → 先へ行くほど橙・赤。ところどころ火の粉のような明るい点
    const q = i / n, core = q < 0.3 ? 'W' : q < 0.65 ? 'Y' : 'F', edge = q < 0.45 ? 'Y' : q < 0.8 ? 'F' : 'f', back = q < 0.5 ? 'F' : q < 0.85 ? 'f' : 'r';
    const spark = (i * 7) % 11 === 3;
    rows.push('...k' + edge + (spark ? 'W' : core) + back + 'k...');
  }
  rows.push('...kYFrk...', '....kFk....', '....kfk....', '.....k.....');
  return rows;
})();
// 沼獣: 太い眉の下の縦長の瞳（飛び出た目）と、閉じた口の線から出る牙（口を開けている間は絵の牙のまま）
const FISH = { k: '#06100e', s: '#24524c', S: '#3f7a74', L: '#76aaa0', o: '#b86818', y: '#e8c838', Y: '#fff090', p: '#0a0a0a', w: '#ffffff', t: '#f4ecd6', T: '#b8ae98' };
const FISH_RED = { ...FISH, y: '#ff6a30', Y: '#ffd0a0', o: '#a02010' };
const RB_EYE = [
  '...kkkkkkkk',
  '.kkSSSSSSSSkk',
  'kSSLLLLLLSSSSk',
  'kssSSSSSSSSssSk',
  'kkkkkkkkkkkksSk',
  '.koyyyywYyyokSk',
  '.koyyypYYyyyokk',
  '.koyyyppYyyyok',
  '.koyyyppyyyyok',
  '..koyyppyyyok',
  '...kooyyyook',
  '....kkkkkkk',
];
const RB_MOUTH = (() => { // 口の線（絵と同じ 2 次曲線 (1.4,0.75)→(0.9,0.62)→(0.35,0.78)）と上下の牙
  const W = 28, H = 9, g = Array.from({ length: H }, () => Array(W).fill('.')), AY = 21, AX = -8;
  for (let i = 0; i <= 80; i++) { const t = i / 80, x = (1 - t) ** 2 * 1.4 + 2 * (1 - t) * t * 0.9 + t * t * 0.35, y = (1 - t) ** 2 * 0.75 + 2 * (1 - t) * t * 0.62 + t * t * 0.78;
    const c = Math.round(x * 24) + AX, r = AY - Math.round(y * 24); for (const dr of [0, 1]) if (g[r + dr] && c >= 0 && c < W) g[r + dr][c] = 'k'; }
  const fang = (c, down, len) => { let r = g.findIndex((row) => row[c] === 'k'); if (r < 0) return; if (down) { while (g[r + 1] && g[r + 1][c] === 'k') r++; for (let j = 1; j <= len; j++) if (g[r + j]) { g[r + j][c] = j === len ? 'T' : 't'; if (g[r + j][c + 1] === '.') g[r + j][c + 1] = 'k'; } } else for (let j = 1; j <= len; j++) if (g[r - j]) { g[r - j][c] = 't'; if (g[r - j][c - 1] === '.') g[r - j][c - 1] = 'k'; } };
  fang(24, true, 3); fang(19, true, 2); fang(12, true, 3); fang(21, false, 2); fang(15, false, 2);
  return { rows: g.map((r) => r.join('')), ax: -AX, ay: AY };
})();
// 番人（梟頭）: 顔の円盤・耳の羽角・怒った眉・鉤のくちばし。左半分を描いて鏡写し
const OWL = { k: '#140e08', 1: '#6a4a20', 2: '#9a7034', 3: '#c08c44', 4: '#e0b060', 5: '#f4d488', b: '#3a2414', w: '#fff0c0', W: '#d8c898', i: '#ff9a20', I: '#ffd060', p: '#140e08', B: '#3a2a18', C: '#7a5a30' };
const OWL_RED = { ...OWL, i: '#ff3a20', I: '#ffc0a0' };
const OWL_HALF = [
  'k............',
  'kk...........',
  'k3k..........',
  '.k3k.........',
  '.k33k........',
  '..k33k.......',
  '..k343k......',
  '...k34kkkkkkk',
  '..k3344444444',
  '.k33444455555',
  'k333444555555',
  'k33bbb4555555',
  'k3344bbbb4555',
  'k3344wwbbbbb5',
  'k334wwwwwbbb5',
  'k33wwwiiiwww5',
  'k33wwiipIiww5',
  'k33wwiippiww5',
  'k33wwwiiiwwwC',
  'k334wwwwwwwCB',
  'k3344444444CB',
  '.k33444444kCB',
  '.k333444444kB',
  '..k33344444kB',
  '...kk33333kkk',
  '.....kkkkkkk.',
];
const ODIM = { 5: '4', 4: '3', 3: '2' };
const OWL_ROWS = OWL_HALF.map((r) => r + r.slice(0, 12).split('').map((c, i) => (i < 6 ? ODIM[c] || c : c)).reverse().join(''));
// ---- 胴体の大きな面に置く手描きの模様
// 墓守の外套のつぎはぎ: 織り目（斜めの明るい糸）と縁の縫い目を、大きさに合わせて 1 ドットずつ置く
function patchRows(w, h, seed) {
  const rows = [];
  for (let y = 0; y < h; y++) { let r = '';
    for (let x = 0; x < w; x++) {
      if (y === 0 || y === h - 1 || x === 0 || x === w - 1) r += 'k';
      else if ((y === 1 || y === h - 2 || x === 1 || x === w - 2) && (x + y + seed) % 3 === 0) r += 's'; // 縫い目
      else r += (x + 2 * y + seed) % 4 === 0 ? 'c' : (x - y + seed) % 5 === 0 ? 'a' : 'b'; // 織り目
    }
    rows.push(r); }
  return rows;
}
const PATCH_PAL = [
  { k: '#140c0a', a: '#2e2440', b: '#4a3c5c', c: '#6a5a80', s: '#d8c8a0' },
  { k: '#140c0a', a: '#4a3a1e', b: '#6a5a34', c: '#8a7a4a', s: '#d8c8a0' },
  { k: '#140c0a', a: '#2a3a2a', b: '#405440', c: '#5a7058', s: '#d8c8a0' },
];
const GK_SKULL = ['.kkkkkk.', 'k444443k', 'k4oo4ook', 'k444n43k', '.k3t3t3k', '..kkkkk.'];
const BONE = { k: '#140c0a', 3: '#b8ae94', 4: '#ece4cc', o: '#140c0c', n: '#5a5040', t: '#f8f2e0' };
// 沼獣の腹: 縦の節（蛇腹）の線と、節ごとの明るい縁
const RB_BELLY = (() => {
  const W = 46, H = 13, rows = [];
  for (let y = 0; y < H; y++) { let r = '';
    for (let x = 0; x < W; x++) {
      const u = (x - W / 2 + 0.5) / (W / 2 - 1.5), v = (y - H / 2 + 0.5) / (H / 2 - 1); // 楕円の内側だけ
      if (u * u + v * v > 0.82) { r += '.'; continue; }
      r += x % 6 === 0 ? 'L' : x % 6 === 1 && y < H / 2 ? 'H' : '.';
    }
    rows.push(r); }
  return rows;
})();
const BELLY = { L: '#8e8a5a', H: '#f0eebc' };
// 魔王の外套の紋章（三角の中の目）と、喉元の宝石の留め金
const SIGIL = [
  '.....k.....',
  '....kZk....',
  '...kZ.zk...',
  '...kz.zk...',
  '..kz.k.zk..',
  '..kzkekzk..',
  '.kz.kek.zk.',
  '.kz..k..zk.',
  'kzzzzzzzzzk',
  'kkkkkkkkkkk',
];
const CLASP = ['.kkkkk.', 'kzZZZzk', 'kzeEezk', 'kzeeezk', '.kzzzk.', '..kkk..'];
const GOLD = { k: '#0a0610', z: '#b88a3a', Z: '#f0d080', e: '#b070f0', E: '#f0d0ff' };
const GOLD_RED = { ...GOLD, e: '#ff3a40', E: '#ffd0c0' };
// 魔女の衣の刺繍（三日月と星）
const MOON = ['..kkk.', '.kzZk.', 'kzk...', 'kZk...', 'kzk...', '.kzZk.', '..kkk.'];
const STAR = ['..k..', '.kZk.', 'kZzZk', '.kZk.', '..k..'];
// 番人の胸当て: 羽根の鱗（U の形）を線だけで刻む。楕円の内側だけ、段ごとに半分ずらす
const WD_SCALES = (() => {
  const W = 24, H = 28, rows = [];
  for (let y = 0; y < H; y++) { let r = '';
    for (let x = 0; x < W; x++) {
      const u = (x - W / 2 + 0.5) / (W / 2), v = (y - H / 2 + 0.5) / (H / 2);
      if (u * u + v * v > 0.8 || y < 3) { r += '.'; continue; }
      const row = Math.floor(y / 5), cx = (x + (row & 1 ? 3 : 0)) % 6, cy = y % 5;
      r += (cy === 4 && cx >= 1 && cx <= 4) || ((cx === 0 || cx === 5) && (cy === 2 || cy === 3)) ? 'a' : cy === 3 && cx >= 2 && cx <= 3 ? 'h' : '.';
    }
    rows.push(r); }
  return rows;
})();
const BRONZE = { a: '#7a5020', h: '#fff0b8' };
// 炎騎士の胸: 板の継ぎ目（2 本）と鋲、手で引いた溶岩の割れ目（芯が白く、外へ橙→赤）
const FK_CHEST = (() => {
  const W = 28, H = 30, g = Array.from({ length: H }, () => Array(W).fill('.'));
  const inside = (x, y) => { const u = (x - W / 2 + 0.5) / (W / 2), v = (y - H / 2 + 0.5) / (H / 2); return u * u + v * v <= 0.78; };
  for (const yy of [11, 20]) for (let x = 0; x < W; x++) if (inside(x, yy)) { g[yy][x] = 'k'; if (g[yy - 1] && inside(x, yy - 1)) g[yy - 1][x] = 'h'; }
  for (const [x, y] of [[6, 13], [21, 13], [5, 22], [22, 22], [8, 5], [19, 5]]) if (inside(x, y)) { g[y][x] = 'R'; if (g[y - 1]) g[y - 1][x] = 'r'; }
  // 割れ目: 左上から右下へ折れ曲がる線（手で置いた点列）と枝
  const path = [[7, 4], [8, 5], [9, 6], [10, 6], [11, 7], [12, 8], [12, 9], [13, 10], [14, 10], [15, 11], [16, 12], [16, 13], [17, 14], [18, 15], [18, 16], [19, 17], [20, 18],
    [12, 9], [11, 10], [10, 11], [10, 12], [17, 14], [16, 15], [15, 16], [15, 17], [14, 18], [14, 19], [13, 20], [13, 21], [12, 22], [12, 23], [11, 24]];
  for (const [x, y] of path) { g[y][x] = 'W'; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + dx, Y = y + dy; if (g[Y] && g[Y][X] === '.') g[Y][X] = 'F'; } }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (g[y][x] === '.' && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => g[y + dy] && g[y + dy][x + dx] === 'F') && (x + y) & 1) g[y][x] = 'f';
  return g.map((r) => r.join(''));
})();
const LAVA = { k: '#141016', h: '#6a5e68', R: '#2a2228', r: '#9a8e98', W: '#fff2b8', F: '#ff9a30', f: '#c8401a' };
export const BOSS_PARTS = {
  gravekeeper: {
    // 顔: 頭巾の中の原点（bosses.js で translate/rotate した直後）。x は −0.125〜0.58u、y は +0.42〜−0.46u
    face: (b) => mk(b.st === 'chargeWind' || b.st === 'charge' ? FACE_ANGRY : FACE, 3, 10, b.st === 'chargeWind' || b.st === 'charge' ? ANGRY : SKIN),
    // 刃: シャベルの枠の原点。刃は x −0.42〜0.46u、y −1.92〜−2.92u（柄の付け根は −1.9u 付近）
    blade: () => mk(BLADE, 10, -46, IRON),
    // つぎはぎ 3 枚と縄の帯の頭蓋（胴の枠 translate(0, 1.0)・rotate の直後。絵の矩形と同じ位置・大きさ）
    patch1: () => mk(patchRows(10, 9, 0), 18, 35, PATCH_PAL[0]),
    patch2: () => mk(patchRows(9, 7, 1), -6, 18, PATCH_PAL[1]),
    patch3: () => mk(patchRows(7, 6, 2), 8, 15, PATCH_PAL[2]),
    skull: () => mk(GK_SKULL, -9, 7, BONE),
  },
  lord: {
    // 頭の枠（bosses.js の translate(0, 3.35) の直後）。王冠の付け根（y 0.45u〜）は絵のまま残す
    runeL: (b) => mk(SIGIL, 5, 6, (b.phase || 1) >= 3 ? GOLD_RED : GOLD), // 外套の左右（広がりについて行く）
    runeR: (b) => mk(SIGIL, 5, 6, (b.phase || 1) >= 3 ? GOLD_RED : GOLD),
    clasp: (b) => mk(CLASP, 3, 66, (b.phase || 1) >= 3 ? GOLD_RED : GOLD), // 喉元の留め金（体の原点・仮面のあごのすぐ下）
    face: (b) => mk(lordMask(b.phase || 1, b.st === 'sweepWind'), 13, 11, b.st === 'sweepWind' ? MASK_RED : MASK),
  },
  flameknight: {
    // 兜: 頭の枠（translate(0.12, 2.55) の直後）。角の先 y +0.88u〜あご −0.27u
    chest: () => mk(FK_CHEST, 13, 54, LAVA), // 胸の中心 (0.03, 1.62)・体の原点
    helm: () => mk(FK_HELM, 11, 21, HELM),
    // 大剣: 剣の枠（translate(0.45, 1.95)・rotate の直後）。鍔 y −0.33u から刃先 −1.9u まで
    sword: () => mk(FK_SWORD, 5, -8, BLADE_PAL),
  },
  riverbeast: {
    // 体の原点（足元）。目は (0.85, 1.45) を中心に、口は閉じている間だけ
    eye: (b) => mk(RB_EYE, -13, 42, b.st === 'onLand' ? FISH_RED : FISH),
    belly: () => mk(RB_BELLY, 23, 6, BELLY), // 腹の楕円（中心 (0.1, 0.35)）
    mouth: (b) => (b.st === 'onLand' && b.t > 0.75 && b.t < 1.3 ? null : mk(RB_MOUTH.rows, RB_MOUTH.ax, RB_MOUTH.ay, FISH)),
  },
  warden: {
    // 顔の枠（translate(0, 2.15) の直後）。羽角の先 y +0.7u〜くちばしの先 −0.35u
    chest: () => mk(WD_SCALES, 12, 45, BRONZE), // 胸の中心 (0, 1.3)・体の原点
    face: (b) => mk(OWL_ROWS, 12, 17, b.st === 'diveWind' ? OWL_RED : OWL),
  },
  witch: {
    // 頭の枠（bosses.js の translate(0.1, 1.75) の直後）。顔はつばの下（y +2〜−8 ドット）、帽子はつば〜先（y +27〜+2）
    face: (b) => mk(HAG_FACE, 5, 2, b.st === 'fanWind' || b.st === 'boltWind' ? HAG_CAST : HAG),
    hat: () => mk(WITCH_HAT, 13, 27, HAT),
    // 衣の刺繍（体の原点。揺れ・急降下の傾きの後）
    moon: () => mk(MOON, -2, 29, GOLD),
    star1: () => mk(STAR, 6, 22, GOLD),
    star2: () => mk(STAR, -4, 21, GOLD),
    star3: () => mk(STAR, 2, 34, GOLD),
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
  const A = inv.a, B = inv.b, C = inv.c, D = inv.d, E = inv.e, F = inv.f; // 画素ごとに点の入れ物を作らないよう、逆行列の掛け算を直接書く（transformPoint と同じ順の式）
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const px = x + 0.5, py = y + 0.5, qx = A * px + C * py + E, qy = B * px + D * py + F;
    const i = Math.floor(qx * PPU + ax), j = Math.floor(ay - qy * PPU);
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
