import test from 'node:test';
import assert from 'node:assert/strict';
import { makeMaterials, buildBoss, buildEnemy, buildKnight } from '../play3d/models.js';
makeMaterials(null);
const count = (g) => { let n = 0, c = 0; g.traverse((o) => { if (o.isMesh) { n++; if (o.castShadow) c++; } }); return { n, c }; };

test('3D の部品は描画命令が増えすぎない（Quest 向け: 全場面 200 回以下の目安を保つ）', () => {
  const k = count(buildKnight());
  assert.ok(k.n <= 71, `騎士の部品 ${k.n}（鎧と服の両方を含む）`); // 71 = 兜の気合の息（InstancedMesh 1 つ・鎧で叫ぶ 0.15 秒ほどだけ描く）を足した数
  for (const t of ['gravekeeper', 'witch', 'riverbeast', 'warden', 'flameknight', 'lord']) { const b = count(buildBoss(t)); assert.ok(b.n <= 30, `${t} の部品 ${b.n}`); }
});

test('騎士の鎧と服の切り替えはまとめた後も働く', () => {
  const g = buildKnight(), q = g.userData.parts;
  for (const l of [q.legF, q.legB, q.armF, q.armB]) { assert.ok(l.armor.length > 0 && l.cloth.length > 0); for (const m of [...l.armor, ...l.cloth]) assert.ok(m.parent, 'まとめた部品が木に入っている'); }
  assert.ok(q.armorTorso.length && q.clothTorso.length && q.armorHead.length && q.clothHead.length);
});

test('魔物のドット絵: 手で置いた部品の色はすべてパレットにあり、0 番は透明', async () => {
  const { PIXEL_ENEMY, PIXEL_ENEMY_INFO: I } = await import('../play2d/pixelenemy.js');
  assert.equal(I.KEYS[0], '.'); assert.equal(I.PAL['.'], null);
  for (const [name, v] of Object.entries(I.STAMPS)) for (const st of [].concat(v)) for (const row of st.rows) for (const ch of row) assert.ok(ch in I.PAL, `${name} の色 ${ch}`);
  assert.ok(PIXEL_ENEMY.ghoul && PIXEL_ENEMY.skeleton);
});

// 目印のドット絵化: 暗い影絵の画素だけを置き直し、縁に 1 ドットの輪郭、明るい画素はそのまま
test('目印のドット絵化（輪郭・月明かり・明るい画素は残す）', async () => {
  const { pixelize } = await import('../shared/landmarks.js');
  const w = 12, h = 12, data = new Uint8ClampedArray(w * h * 4);
  const set = (x, y, c) => { const o = (y * w + x) * 4; data[o] = c[0]; data[o + 1] = c[1]; data[o + 2] = c[2]; data[o + 3] = c[3]; };
  for (let y = 4; y < 12; y++) for (let x = 3; x < 9; x++) set(x, y, [38, 44, 74, 255]); // 影絵
  set(5, 8, [255, 200, 120, 255]); // 光る窓
  const img = pixelize({ data, width: w, height: h }, 'graveyard');
  const px = (x, y) => Array.from(img.data.slice((y * w + x) * 4, (y * w + x) * 4 + 4));
  assert.equal(px(2, 6)[3], 230, '左の縁に輪郭');
  assert.deepEqual(px(5, 8), [255, 200, 120, 255], '光る窓はそのまま');
  assert.ok(px(5, 4)[2] > 74, '上の縁は月明かりで明るい');
  assert.equal(px(0, 0)[3], 0, '離れた所は透明のまま');
});

// 表引きに書き換えた後も、書き換え前と 1 バイトも違わない（書き換え前の出力の指紋と照合）
test('目印のドット絵化は表引きでも以前と同じ画素を出す（6 テーマ）', async () => {
  const { pixelize } = await import('../shared/landmarks.js');
  const { createHash } = await import('node:crypto');
  const gold = { graveyard: 'bea6450462fb0aca', village: '3d0a1f0b1359e7a9', cave: '32454465bbabfd39', tower: '2ea7cf91c712fbf0', fortress: 'be2e58249231c06b', citadel: '07cf2ef3c132678e' };
  const w = 240, h = 180;
  for (const theme of Object.keys(gold)) for (let rep = 0; rep < 2; rep++) { // 2 回目は作り置きの表を使う
    const d = new Uint8ClampedArray(w * h * 4); let s = 7;
    const rnd = () => (s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = (y * w + x) * 4; if (Math.hypot(x - 120, y - 100) < 60 + 20 * Math.sin(x / 9) || rnd() < 0.05) { d[o] = rnd() * 160; d[o + 1] = rnd() * 160; d[o + 2] = rnd() * 160; d[o + 3] = 40 + rnd() * 215; } }
    const hex = createHash('sha1').update(pixelize({ data: d, width: w, height: h }, theme, 336).data).digest('hex').slice(0, 16);
    assert.equal(hex, gold[theme], theme);
  }
});

// 描き直しを省く目印は、本当に時間で絵が変わらないこと（描く命令の記録を時刻違いで比べる）。動く目印は変わること
test('動かない目印は描き直さなくてよい（描く命令が時刻によらない）', async () => {
  const { LANDMARK_DRAW, STILL_LANDMARKS, LANDMARK_KINDS } = await import('../shared/landmarks.js');
  const record = (kind, t) => { const log = []; const grad = { addColorStop: (...a) => log.push(['stop', ...a]) };
    const ctx = new Proxy({}, { get: (o, k) => k in o ? o[k] : (...a) => { log.push([k, ...a]); return grad; }, set: (o, k, v) => { log.push(['=' + String(k), v]); return true; } });
    LANDMARK_DRAW[kind](ctx, t, '#123', 'rgba(1,2,3,0.3)'); return JSON.stringify(log); };
  for (const kind of LANDMARK_KINDS) {
    const same = [0.3, 1.7, 5.2, 11.9].every((t) => record(kind, t) === record(kind, 0.01));
    assert.equal(same, STILL_LANDMARKS.has(kind), kind + (same ? ' は動かないので STILL_LANDMARKS に入れる' : ' は動くので描き直しが要る'));
  }
});

test('ボスごとのやられ方（6 体とも違う動き・持ち物の表がそろう）', async () => {
  const { bossDeath, BOSS_DROPS } = await import('../shared/anim.js');
  const types = ['gravekeeper', 'witch', 'riverbeast', 'warden', 'flameknight', 'lord'];
  const sig = new Set();
  for (const t of types) {
    const a = bossDeath(t, 1.1, 0), z = bossDeath(t, 2.4, 0);
    for (const k of ['dx', 'dy', 'rot', 'sx', 'sy', 'alpha']) assert.ok(Number.isFinite(a[k]) && Number.isFinite(z[k]), `${t}.${k}`);
    assert.ok(z.alpha <= 0.25 || z.sx < 0.2, `${t}: 最後は消える`);
    sig.add([a.dy, a.rot, a.sy].map((v) => v.toFixed(2)).join(','));
    assert.ok(BOSS_DROPS[t] && BOSS_DROPS[t].length >= 2, `${t}: 持ち物`);
  }
  assert.equal(sig.size, 6, '6 体のやられ方がすべて違う');
  assert.ok(bossDeath('gravekeeper', 1.4, 0).rot > 1, '墓守は後ろへ倒れる');
  assert.ok(bossDeath('flameknight', 1.0, 0).sy < 0.75, '炎騎士は膝をつく');
});

test('ボスごとの登場（6 体とも違う見せ場・最後は元の姿に戻る）', async () => {
  const { bossIntro, INTRO_T } = await import('../shared/anim.js');
  const types = ['gravekeeper', 'witch', 'riverbeast', 'warden', 'flameknight', 'lord'];
  const sig = new Set();
  for (const t of types) {
    const a = bossIntro(t, 0.2), m = bossIntro(t, 1.0), z = bossIntro(t, INTRO_T - 0.01), done = bossIntro(t, INTRO_T);
    for (const k of ['dx', 'dy', 'rot', 'sx', 'sy', 'alpha']) assert.ok(Number.isFinite(a[k]) && Number.isFinite(m[k]) && Number.isFinite(z[k]), `${t}.${k}`);
    assert.ok(Math.abs(z.dx) < 0.05 && Math.abs(z.dy) < 0.05 && z.alpha > 0.95, `${t}: 終わりで元の位置`);
    assert.deepEqual([done.dx, done.dy, done.sx, done.sy, done.alpha], [0, 0, 1, 1, 1], `${t}: 登場の後は何もしない`);
    assert.ok(a.fx, `${t}: 飾りがある`);
    sig.add([a.dx, a.dy, a.sx, a.alpha, m.dy, m.sy].map((v) => v.toFixed(2)).join(','));
  }
  assert.equal(sig.size, 6, '6 体の登場がすべて違う');
  assert.ok(bossIntro('gravekeeper', 0.2).dy < -2 && bossIntro('gravekeeper', 0.2).clip, '墓守は地面の下から');
  assert.ok(bossIntro('riverbeast', 1.1).dy > 4, '沼獣は水から高く跳ねる');
  assert.ok(bossIntro('warden', 0.2).dy > 5, '守護者は上から落ちる');
});

test('騎士の走り・やられはキーポーズの表（周期でつながる・倒れて終わる）', async () => {
  const { runKey, RUN_KEYS, deadKey, knightPose, STRIDE } = await import('../shared/anim.js');
  const a = runKey(0), z = runKey(1);
  assert.ok(Math.abs(a[0] - z[2]) < 1e-9 && Math.abs(a[2] - z[0]) < 1e-9, '半周期で左右が入れ替わってつながる');
  assert.ok(runKey(0.25)[5] < runKey(0.75)[5], '沈み込みは蹴り出しより低い');
  assert.equal(RUN_KEYS.length, 5);
  const P0 = knightPose({ state: 'run', walkPhase: 0, throwT: 0, landT: 0, turnT: 0, armor: true }, 0), P1 = knightPose({ state: 'run', walkPhase: STRIDE / 2, throwT: 0, landT: 0, turnT: 0, armor: true }, 0);
  assert.ok(Math.abs(P0.legF[0] - P1.legB[0]) < 1e-9, '半周期後は脚が入れ替わる');
  assert.ok(deadKey(0.1)[1] < -0.4 && deadKey(0.1)[7] > 2, 'のけぞって腕が跳ね上がる');
  assert.ok(deadKey(1)[2] < 0.25 && deadKey(1)[0] === 1, '最後は仰向け');
});

test('図鑑の予兆: 6 体のボスの攻撃がすべて予兆の色の表にある', async () => {
  const { ZUKAN } = await import('../shared/zukan.js');
  const { BOSS_TELL } = await import('../shared/anim.js');
  const bosses = ZUKAN.filter((z) => z.kind === 'boss');
  assert.equal(bosses.length, 6);
  for (const z of bosses) { assert.ok(z.tells && z.tells.length >= 2, z.type); for (const [st, name] of z.tells) assert.ok(BOSS_TELL[st] && name, `${z.type}.${st}`); }
});

// ボスのドット絵化: 半透明の縁は網点で塗り分け、色合いを保って明るさを段に丸め、外側に 1 ドットの輪郭
test('ボスのドット絵化（pixelizeBoard）', async () => {
  const { pixelizeBoard } = await import('../play2d/pixelboss.js');
  const W = 6, H = 6, data = new Uint8ClampedArray(W * H * 4);
  const set = (x, y, r, g, b, a) => { const o = (y * W + x) * 4; data[o] = r; data[o + 1] = g; data[o + 2] = b; data[o + 3] = a; };
  set(2, 2, 200, 100, 50, 255); set(3, 2, 200, 100, 50, 255); set(2, 3, 10, 10, 10, 10); // 塗り 2 つと、ほぼ透明 1 つ
  const im = { data }; let put = null;
  const cv = { width: W, height: H, getContext: () => ({ getImageData: () => im, putImageData: (i) => { put = i; } }) };
  const solid = pixelizeBoard(cv);
  assert.ok(put, '書き戻す');
  const px = (x, y) => [...data.slice((y * W + x) * 4, (y * W + x) * 4 + 4)];
  const [r, g, b, a] = px(2, 2);
  assert.equal(a, 255); assert.ok(Math.abs(r / g - 2) < 0.05 && Math.abs(g / b - 2) < 0.08, `色合いを保つ ${r},${g},${b}`);
  assert.equal(solid[2 * W + 2], 1); assert.equal(solid[2 * W + 1], 2, '左隣は輪郭'); assert.equal(solid[1 * W + 3], 2, '上隣は輪郭');
  assert.equal(px(1, 2)[3], 255); assert.ok(px(1, 2)[0] < 20, '輪郭は暗い');
  assert.equal(solid[0], 0, '離れた所は透明のまま');
  assert.equal(solid[3 * W + 2], 2, 'ほぼ透明の画素は塗らず、輪郭になる');
});

// 速くした pixelizeBoard が、書き換え前の素直な実装と 1 画素も違わないこと（ランダムな板 40 枚）
test('ボスのドット絵化: 速くした版と前の版の画素が一致', async () => {
  const { pixelizeBoard } = await import('../play2d/pixelboss.js');
  const OUT = [11, 10, 20], BAYER = [0, 2, 3, 1], L = 8;
  const ref = (d, W, H) => { // 書き換え前の実装（手を加えない）
    const solid = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x, o = i * 4, a = d[o + 3]; if (a === 0) continue;
      const b = BAYER[(y & 1) * 2 + (x & 1)];
      if (a >= 140 || (a >= 50 && b < 2) || (a >= 24 && b === 0)) { solid[i] = 1; const r = d[o], g = d[o + 1], bl = d[o + 2], v = Math.max(r, g, bl);
        if (v > 0) { const q = Math.max(1, Math.round((v / 255) * L)) / L * 255 / v; d[o] = Math.min(255, r * q); d[o + 1] = Math.min(255, g * q); d[o + 2] = Math.min(255, bl * q); } d[o + 3] = 255; } else d[o + 3] = 0;
    }
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; if (solid[i]) continue;
      if ((x > 0 && solid[i - 1] === 1) || (x < W - 1 && solid[i + 1] === 1) || (y > 0 && solid[i - W] === 1) || (y < H - 1 && solid[i + W] === 1)) { const o = i * 4; d[o] = OUT[0]; d[o + 1] = OUT[1]; d[o + 2] = OUT[2]; d[o + 3] = 255; solid[i] = 2; } }
    return solid;
  };
  let seed = 7; const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296);
  for (let k = 0; k < 40; k++) {
    const W = 8 + ((rnd() * 60) | 0), H = 8 + ((rnd() * 60) | 0), A = new Uint8ClampedArray(W * H * 4);
    const cx = rnd() * W, cy = rnd() * H, rr = 2 + rnd() * W / 2; // 塊（中は不透明、縁は半透明、ところどころ黒や真っ白）
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const dd = Math.hypot(x - cx, y - cy) / rr; if (dd > 1.15 && rnd() > 0.02) continue; const o = (y * W + x) * 4;
      A[o] = rnd() * 256; A[o + 1] = rnd() < 0.1 ? 0 : rnd() * 256; A[o + 2] = rnd() < 0.05 ? 255 : rnd() * 256; A[o + 3] = dd < 0.8 ? 255 : rnd() * 256; if (rnd() < 0.03) A[o] = A[o + 1] = A[o + 2] = 0; }
    const B = new Uint8ClampedArray(A); const sRef = ref(A, W, H);
    const im = { data: B }; const cv = { width: W, height: H, getContext: () => ({ getImageData: () => im, putImageData: () => {} }) };
    const sNew = pixelizeBoard(cv);
    assert.deepEqual([...sNew], [...sRef], `solid ${k}`); assert.deepEqual([...B], [...A], `画素 ${k}`);
  }
});

// 鎧なしの騎士のドット絵: 表情 6 種の顔の部品が頭の板の中に収まり、パレットの色だけを使う
test('鎧なしの騎士のドット絵（表情 6 種）', async () => {
  const { PIXEL_KNIGHT } = await import('../play2d/pixelknight.js');
  const H = PIXEL_KNIGHT.STAMPS.BARE_HEAD;
  for (const m of ['calm', 'worried', 'panic', 'hurt', 'effort', 'win']) {
    const f = PIXEL_KNIGHT.FACE[m]; assert.ok(f && f.length >= 5, m);
    for (const [x, y, c] of f) { assert.ok(x >= 0 && x < H.w && y >= 0 && y < H.h, `${m} ${x},${y}`); assert.ok(PIXEL_KNIGHT.PAL[c], `${m} 色 ${c}`); }
  }
  for (const st of Object.values(PIXEL_KNIGHT.STAMPS)) for (const row of (Array.isArray(st) ? st : [st]).flatMap((s) => s.rows)) for (const ch of row) assert.ok(ch === '.' || PIXEL_KNIGHT.PAL[ch], `未定義の色 ${ch}`);
});

// やられたときの残骸・持ち物の表（2D・3D 共通）: 雑魚 8 種・ボス 6 体すべてにあり、形は 3D で用意した形のどれか
test('残骸・持ち物の表がすべての敵とボスにある', async () => {
  const { ENEMY_DROPS, BOSS_DROPS } = await import('../shared/anim.js');
  const { ENEMIES, BOSSES } = await import('../shared/config.js');
  const SHAPES = ['shovel', 'sword', 'bone', 'hat', 'horn', 'tuft', 'crown', 'skull', 'helm', 'drop', 'clod', 'rock', 'rag', 'feather', 'scale', 'wing', 'mask', 'gem', 'plate'];
  for (const k of Object.keys(ENEMIES)) assert.ok(ENEMY_DROPS[k], `雑魚 ${k}`);
  for (const k of Object.keys(BOSSES)) assert.ok(BOSS_DROPS[k], `ボス ${k}`);
  for (const D of [...Object.values(ENEMY_DROPS), ...Object.values(BOSS_DROPS)]) for (const [shape, n, col] of D) { assert.ok(SHAPES.includes(shape), shape); assert.ok(n >= 1 && n <= 14); assert.match(col, /^#[0-9a-f]{6}$/); }
});

// 魔物のドット絵: 多角形の塗りを行ごとの交点数えに書き換えた後も、書き換え前と同じ画素（全種類・6 状態 × 12 コマの指紋）
test('魔物のドット絵は速く塗っても以前と同じ画素を出す', async () => {
  const { createHash } = await import('node:crypto');
  const all = createHash('sha1'), saved = globalThis.document;
  globalThis.document = { createElement: () => ({ getContext: () => ({ createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }), putImageData: (im) => all.update(im.data) }) }) };
  try {
    const ctx = new Proxy({}, { get: () => () => {}, set: () => true });
    const M = await import('../play2d/pixelenemy.js');
    for (const k of Object.keys(M.PIXEL_ENEMY)) for (const st of ['walk', 'cast', 'windup', 'smash', 'hop', 'dive']) for (let i = 0; i < 12; i++) M.PIXEL_ENEMY[k](ctx, { st, t: (i % 9) * 0.1, phase: i * 0.37, face: 1, w: 1, h: 1.6, vx: 1, vy: i - 6, dir: 1 }, { walk: i * 0.23, antic: (i % 5) / 4 }, i / 17, (i % 4) / 3);
    assert.equal(all.digest('hex').slice(0, 16), '7dae79dbb257c1e7'); // 2026-12-12 牙獣の肩甲骨・骨盤の回転（scapShift）と背骨のしなり（beastArch）で更新
  } finally { globalThis.document = saved; }
});

// ボスの手置き部品: 全部品の行の幅がそろい、使う文字はすべて色があり、左右反転・回転の行列でも部品の形どおりに貼られる
test('ボスの手置き部品（墓守の顔・刃）を行列どおりに貼る', async () => {
  const { BOSS_PARTS, stampPart } = await import('../play2d/bossparts.js');
  class M2 { constructor(a, b, c, d, e, f) { Object.assign(this, { a, b, c, d, e, f }); }
    transformPoint(p) { return { x: this.a * p.x + this.c * p.y + this.e, y: this.b * p.x + this.d * p.y + this.f }; }
    inverse() { const { a, b, c, d, e, f } = this, det = a * d - b * c; return new M2(d / det, -b / det, -c / det, a / det, (c * f - d * e) / det, (b * e - a * f) / det); } }
  for (const [type, set] of Object.entries(BOSS_PARTS)) for (const [name, fn] of Object.entries(set)) for (const st of ['idle', 'chargeWind', 'charge']) {
    const p = fn({ type, st }); if (!p) continue; // null = その状態では貼らない
    assert.equal(new Set(p.rows.map((r) => r.length)).size, 1, `${type}.${name} の行の幅`);
    for (const ch of new Set(p.rows.join(''))) if (ch !== '.') assert.ok(/^#[0-9a-f]{6}$/i.test(p.pal[ch] || ''), `${type}.${name} の「${ch}」に色`);
  }
  const face = BOSS_PARTS.gravekeeper.face({ st: 'idle' }), W = 64, H = 64;
  const count = (M) => { const d = new Uint8ClampedArray(W * H * 4); return { n: stampPart(d, W, H, face, M), d }; };
  const right = count(new M2(24, 0, 0, -24, 20, 32)), left = count(new M2(-24, 0, 0, -24, 44, 32));
  const solid = face.rows.join('').replace(/\./g, '').length;
  assert.equal(right.n, solid, '回転なしは部品のドットがちょうど全部貼られる');
  assert.equal(left.n, solid, '左右反転でも同じ数');
  // 反転したら左右が鏡写し: 右向きの (20+i, y) と左向きの (43-i, y) が同じ色
  for (let y = 22; y < 44; y++) for (let i = -3; i < 14; i++) { const a = (y * W + 20 + i) * 4, b = (y * W + 43 - i) * 4; assert.equal(right.d[a + 3], left.d[b + 3]); }
  const rot = count(new M2(24 * Math.cos(0.25), -24 * Math.sin(0.25), -24 * Math.sin(0.25), -24 * Math.cos(0.25), 30, 32));
  assert.ok(Math.abs(rot.n - solid) < solid * 0.12, '傾けても形はほぼ保つ（最近傍）');
});

// 騎士の走りの決めコマ: 足首の角度（anim.js の ankF/ankB）で、蹴り出し・離れた直後はつま先、前へ出て着く直前はかかとの靴になる。待機は平らな靴
test('走りの決めコマ（蹴り出しはつま先・接地はかかと）', async () => {
  const { bootKind } = await import('../play2d/pixelknight.js');
  const { knightPose, STRIDE } = await import('../shared/anim.js');
  const seen = { toe: 0, heel: 0, flat: 0 };
  for (let i = 0; i < 40; i++) {
    const P = knightPose({ state: 'run', walkPhase: (i / 40) * STRIDE, armor: true, throwT: 0 }, 0);
    for (const [L, A] of [[P.legF, P.ankF], [P.legB, P.ankB]]) { const k = bootKind(P, L); seen[k]++; if (k === 'toe') assert.ok(A > 0.3, 'つま先は足首が下を向いた脚（蹴り出し・離れた直後）'); if (k === 'heel') assert.ok(A < -0.15 && L[0] > 0, 'かかとは前へ出て着く直前の脚'); }
  }
  assert.ok(seen.toe >= 4 && seen.heel >= 4 && seen.flat >= 20, JSON.stringify(seen));
  assert.equal(bootKind(knightPose({ state: 'idle', armor: true, throwT: 0 }, 0), [0, 0]), 'flat');
});

test('梯子・しゃがみのキーポーズ: 左右交互に伸ばし、しゃがみは沈み過ぎてから落ち着き、立ち上がりは途中を通る', async () => {
  const { climbKey, CLIMB_KEYS, crouchKey, knightPose } = await import('../shared/anim.js');
  climbKey(0).forEach((v, i) => assert.ok(Math.abs(v - climbKey(1)[i]) < 1e-9, '梯子は 1 周期で元に戻る'));
  assert.ok(climbKey(0)[0] > climbKey(0)[1] && climbKey(0.5)[1] > climbKey(0.5)[0], '伸ばす腕が半周期ごとに入れ替わる');
  assert.ok(climbKey(0.25)[6] > climbKey(0)[6], '引き上げで体が上がる');
  assert.equal(CLIMB_KEYS.length, 5);
  assert.ok(crouchKey(0.05)[0] < crouchKey(0.2)[0], 'しゃがみは一度沈み過ぎる');
  const base = { armor: true, face: 1, throwT: 0, walkPhase: 0, climbPhase: 0, landT: 0, turnT: 0 };
  const c = knightPose({ ...base, state: 'crouch', st: 1 }, 0), up = knightPose({ ...base, state: 'idle', prev: 'crouch', st: 0.05 }, 0), st = knightPose({ ...base, state: 'idle', st: 1 }, 0);
  assert.ok(up.hipY > c.hipY && up.hipY < st.hipY, '立ち上がりの途中の腰の高さ');
  const a = knightPose({ ...base, state: 'climb', climbPhase: 0 }, 0), b = knightPose({ ...base, state: 'climb', climbPhase: 1 }, 0);
  assert.ok(a.legF[1] > a.legB[1] && b.legB[1] > b.legF[1], '上げる脚が入れ替わる');
});

// 消えたモデルの片付け（play3d/dispose.js）: 形とそのモデルだけの材質は捨て、共有の材質（MAT）は残す
test('消えた敵のモデルの形を片付け、共有の材質は残す', async () => {
  const { disposeModel } = await import('../play3d/dispose.js');
  const { MAT } = await import('../play3d/models.js');
  const m = buildEnemy('ghoul');
  const geos = new Set(), mats = new Set(); m.traverse((o) => { if (o.geometry) geos.add(o.geometry); const ms = o.material ? [].concat(o.material) : []; ms.forEach((x) => mats.add(x)); });
  const disposed = new Set(); for (const x of [...geos, ...mats]) x.addEventListener('dispose', () => disposed.add(x));
  const shared = new Set(Object.values(MAT));
  disposeModel(m, shared);
  assert.ok(geos.size > 5 && [...geos].every((g) => disposed.has(g)), `形 ${geos.size} 個をすべて捨てる`);
  for (const x of mats) assert.equal(disposed.has(x), !shared.has(x), '共有の材質は残し、その場で作った材質は捨てる');
});

test('ステージを作り直すと、そのステージの材質と絵も捨て、共有の材質の絵と使い回す絵は残す', async () => {
  const THREE = await import('three');
  const fs = await import('node:fs');
  const { disposeModel } = await import('../play3d/dispose.js');
  const { MAT } = await import('../play3d/models.js');
  const own = new THREE.Texture(), glow = new THREE.Texture(); glow.userData.shared = true;
  const baseMap = new THREE.Texture(); const base = new THREE.MeshStandardMaterial({ map: baseMap }); const copy = base.clone();
  const grp = new THREE.Group();
  const stoneMat = new THREE.MeshStandardMaterial({ map: own });
  grp.add(new THREE.Mesh(new THREE.BoxGeometry(), stoneMat), new THREE.Mesh(new THREE.BoxGeometry(), copy), new THREE.Mesh(new THREE.BoxGeometry(), MAT.gold));
  grp.add(new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({ map: glow })));
  const gone = new Set(); for (const x of [own, glow, baseMap, stoneMat, copy, MAT.gold]) x.addEventListener('dispose', () => gone.add(x));
  disposeModel(grp, new Set([...Object.values(MAT), base]));
  assert.ok(gone.has(own) && gone.has(stoneMat), 'ステージで作った絵と材質は捨てる');
  assert.ok(!gone.has(glow), '使い回す絵（userData.shared）は残す');
  assert.ok(gone.has(copy) && !gone.has(baseMap), '写した材質は捨てても、元の共有の材質の絵は残す');
  assert.ok(!gone.has(MAT.gold), '共有の材質は残す');
  const src = fs.readFileSync(new URL('../play3d/render3d.js', import.meta.url), 'utf8');
  assert.match(src, /disposeGroup\(grp\) \{[^\n]*disposeModel\(c, /, 'setStage・額縁の作り直しは disposeModel で材質と絵まで捨てる');
  assert.match(src, /_glowTex\.userData\.shared = true/, '光の粒の絵はステージをまたいで使い回すので残す');
});

test('歩き（3D の膝）: 二本足の雑魚の脚は腿・膝・足先に分かれ、接地中の足首は床の同じ所に止まる（足先の部品もまとめられずに回る）', async () => {
  const THREE = await import('three');
  const { poseEnemy } = await import('../play3d/models.js');
  const { BIPED, BIPED3, bipedLegs, enemyAnim } = await import('../shared/anim.js');
  for (const type of ['ghoul', 'skeleton', 'brute']) for (const face of [1, -1]) {
    const g = buildEnemy(type), q = g.userData.q;
    for (const l of q.legs) { assert.ok(l.userData.knee && l.userData.knee.parent === l, `${type} の膝`); assert.ok(l.userData.ft.parent === l.userData.knee, `${type} の足先が膝の子`); }
    let prev = null, slide = 0, lo = 9, hi = -9, n = 0, ftMove = 0, ft0 = null;
    for (let i = 0; i < 300; i++) {
      const x = 3 + face * i * 0.01, e = { type, x, y: 0, face, phase: 1.3, st: 'walk', ground: true, hp: 1, t: i / 60 };
      g.position.set(x, 0, 0); g.rotation.set(0, face > 0 ? 0 : Math.PI, 0); poseEnemy(g, e, i / 60); g.updateMatrixWorld(true);
      const L = bipedLegs(e, enemyAnim(e, i / 60), BIPED[type].amp, BIPED[type].lift)[0], l = q.legs[0];
      const p = l.userData.knee.localToWorld(new THREE.Vector3(0, -BIPED3[type].b, 0));
      if (ft0 !== null) ftMove = Math.max(ftMove, Math.abs(l.userData.ft.rotation.z - ft0)); ft0 = l.userData.ft.rotation.z;
      if (L.h === 0 && L.heel === 0) { if (prev) slide = Math.max(slide, Math.abs(p.x - prev.x)); prev = p; lo = Math.min(lo, p.y); hi = Math.max(hi, p.y); n++; } else prev = null;
    }
    assert.ok(n > 80, `${type} 接地のコマ ${n}`);
    assert.ok(slide < 0.002, `${type} ${face} 接地中の足首の滑り ${(slide * 100).toFixed(2)}cm`);
    assert.ok(hi - lo < 0.015 && lo > -0.01 && hi < 0.06, `${type} ${face} 接地中の足首の高さ ${(lo * 100).toFixed(1)}〜${(hi * 100).toFixed(1)}cm`);
    assert.ok(ftMove > 0.01, `${type} 足先が転がる`);
  }
});
