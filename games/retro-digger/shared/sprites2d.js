import { antennaBend, dodgeHop, emergeDrop, gloatJoy, fireMouthOpen, smokePhase, puffShape, rubblePiece, cheerPose, gaitIndiv, hopIndiv, pumpStroke, heavyStep, hopPose, hopFootSquash, hopScaled, landDust, fireLid, flail, blinkOpen, deathPose, deathFace, crushPose, emergePose, responsePose, fireGait, smokeOffset, smokeVert, heroIdle, sinkPose, smoothRange, chaserMouth, fireFace, fireAttackPose, waitIdle } from './rules.js';
// 2D のキャラクター（ベクターで描く。単位は 1 セル = S）。造形はすべてこの作品のオリジナル。
//   主人公「ポンプ隊員」: 黄色いヘルメット＋ヘッドランプ、大きな目、緑のつなぎ、背中の赤い空気タンク、手元のノズルとホース
//   追跡型「プクモ」: ミント色の丸い体、頭に双葉の触角、大きな目と頬。通り抜け中は砂の輪郭と目と触角だけ
//   火炎型「ボイラン」: 朱色のずんぐりした釜の体、頭に煙突、眠たげなまぶた、横に広い口。溜めると煙突が吹き、頬と口が光る
export const PAL = {
  helmet: '#ffcf2e', helmetDark: '#d89a10', lamp: '#fffbe0', skin: '#ffd9b0', suit: '#2fa86a', suitDark: '#1f7a4c',
  boot: '#6b3a1f', glove: '#8a4a26', tank: '#e0503a', tankDark: '#9e2a1e', metal: '#c9ced8', ink: '#1a1020',
  chaser: '#5fe0b5', chaserDark: '#2fae86', leaf: '#3fcf6a', blush: '#ff8fb0',
  fire: '#ff7a3a', fireDark: '#c2441e', chimney: '#5a4a48', ember: '#ffd35a',
  // 膨らみが戻りかけの点滅（12/9: 色覚の模擬で 1 型・2 型の色の差が 14 しかなかった。明暗を交互にして全員に 41 以上）
  chaserFlashHi: '#eafff7', chaserFlashLo: '#2a9c78', fireFlash: '#ffe6cc',
};
const TAU = Math.PI * 2;

function orient(ctx, x, y, face, turn, wide = false) {
  ctx.translate(x, y);
  // 自走 182 回目: wide（主人公）は上下を向くとき直前の左右の向きを保つ（左を向いていたら鏡のまま上下へ回る）。
  // 以前は左 ↔ 上下の向き変えで鏡が -1 → 1 と反転し、途中で幅 0.08 の細い線になっていた
  if (wide && turn) {
    const a = faceAM(turn.from, turn.fromSide), b = faceAM(face, turn.side);
    if (turn.k < 1 && turn.from !== face) {
      ctx.rotate(a[0] + (b[0] - a[0]) * turn.k);
      if (a[1] !== b[1]) { const f = a[1] + (b[1] - a[1]) * turn.k; ctx.scale(turnScale(f), 1); return f; } // 鏡が入れ替わるときは正面のコマを通す
      ctx.scale(b[1], 1); return undefined;
    }
    ctx.rotate(b[0]); ctx.scale(b[1], 1); return undefined;
  }
  if (turn && turn.k < 1 && turn.from !== face) {
    const o = turnOrient(turn.from, face, turn.k); ctx.rotate(o.angle);
    ctx.scale(o.mx, 1); return undefined;
  }
  if (face === 'left') ctx.scale(-1, 1);
  else if (face === 'up') ctx.rotate(-Math.PI / 2);
  else if (face === 'down') ctx.rotate(Math.PI / 2);
}
// 向き（回転・鏡）。上下は直前の左右の向き side（-1 左）で鏡のまま回す: 左向きで上 = rotate(π/2)・鏡
export function faceAM(face, side = 1) {
  if (face === 'left') return [0, -1];
  if (face === 'up') return side < 0 ? [Math.PI / 2, -1] : [-Math.PI / 2, 1];
  if (face === 'down') return side < 0 ? [-Math.PI / 2, -1] : [Math.PI / 2, 1];
  return [0, 1];
}
// 向き変えのつなぎ（12/9: 1 コマで 180° 反転していた）。向き＝回転 angle と左右の鏡 mx。from → to を k（0〜1）で補間し、
// 左右が入れ替わるときは mx が 1 → 0 → -1 と細くなって振り向いて見える（幅は 0.08 未満にしない）
const FACE_AM = { right: [0, 1], left: [0, -1], up: [-Math.PI / 2, 1], down: [Math.PI / 2, 1] };
export function turnOrient(from, to, k) {
  const a = FACE_AM[from] || FACE_AM.right, b = FACE_AM[to] || FACE_AM.right;
  let mx = a[1] + (b[1] - a[1]) * k; if (Math.abs(mx) < 0.08) mx = 0.08 * (k < 0.5 ? a[1] : b[1]);
  return { angle: a[0] + (b[0] - a[0]) * k, mx };
}
// 描画側で向きの変化を覚える（ロジックは一瞬で向きを変えたまま。見た目だけ dur 秒でつなぐ）。
// h: 左右の向き（上下へ進む間も前の左右を保つ。敵が上下に動くたびに右を向き直さない）
export const TURN_DUR = 0.1;
export function turnTrack(s, face, t, dur = TURN_DUR) {
  if (!s.face) { s.face = face; s.from = face; s.t0 = -9; s.h = face === 'left' ? -1 : 1; s.hFrom = s.h; s.ht0 = -9; }
  if (face !== s.face) { s.from = s.face; s.face = face; s.t0 = t; s.fromSide = s.h; }
  const nh = face === 'left' ? -1 : face === 'right' ? 1 : s.h;
  if (nh !== s.h) { s.hFrom = s.flip ?? s.h; s.h = nh; s.ht0 = t; }
  const ease = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
  const k = ease((t - s.t0) / dur), hk = ease((t - s.ht0) / (dur * 1.4));
  s.flip = s.hFrom + (s.h - s.hFrom) * hk;
  return { from: s.from, k, flip: s.flip, p: s.h === s.hFrom ? 1 : hk, side: s.h, fromSide: s.fromSide ?? s.h };
}
// 振り向きの中間（12/9 自走 126 回目: 左右の振り向きで体が幅 0.08 の細い線になっていた）。
// 体の幅は TURN_MIN_W 未満にせず（正面を向いた丸い体）、顔のパーツは横顔の位置から正面の位置へ動かす。
// turnFeature(f, x0, xf): 鏡 f（-1〜1）のとき、横顔の位置 x0・正面の位置 xf のパーツを置く、体の座標（scale(turnScale(f)) の中）の x
export const TURN_MIN_W = 0.62;
export function turnWidth(f) { return TURN_MIN_W + (1 - TURN_MIN_W) * Math.min(1, Math.abs(f)); }
export function turnScale(f) { return (f < 0 ? -1 : 1) * turnWidth(f); }
export function turnFeature(f, x0, xf) { const a = Math.min(1, Math.abs(f)); return (a * x0 + (f < 0 ? -1 : 1) * (1 - a) * xf) / turnWidth(f); }
// 踏み替えの足（振り向きの間に、後ろ足→前足の順に 1 回ずつ持ち上げて向きを変える）。p: 振り向きの進み 0〜1（1 で終わり）。
// 返り値 [足0, 足1] の持ち上げ 0〜1
export function turnStep(p) {
  if (p === undefined || p >= 1 || p <= 0) return [0, 0];
  const b = (x) => (x <= 0 || x >= 1 ? 0 : Math.sin(Math.PI * x));
  return [b(p / 0.6), b((p - 0.4) / 0.6)];
}
function ell(ctx, x, y, rx, ry, rot = 0) { ctx.beginPath(); ctx.ellipse(x, y, Math.max(0.01, rx), Math.max(0.01, ry), rot, 0, TAU); }
function circ(ctx, x, y, r) { ctx.beginPath(); ctx.arc(x, y, Math.max(0.01, r), 0, TAU); }
function rrect(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
function outline(ctx, S) { ctx.lineWidth = S * 0.035; ctx.strokeStyle = PAL.ink; ctx.stroke(); }

// ---------------- 主人公 ----------------
// 足の運び（描画の単位: 主人公の 1 単位）。walk は歩いた距離（描画単位に換算済み）。
// 主人公は 1 秒に身長の 4 倍ほど進む（人なら駆け足）ので、走りの運び: 片足の接地は周期の HERO_DUTY だけ、
// 接地中は足が体に対して一定の速さで後ろへ動き、その距離＝体の進んだ距離（滑らない）。両足が浮く間に体が少し上がる。
// 止まると HERO_REST 秒で休みの姿勢（0）へなめらかに戻す。
export const HERO_FOOT_A = 0.16, HERO_DUTY = 0.3, HERO_STRIDE = 2 * HERO_FOOT_A / HERO_DUTY, HERO_REST = 0.12;
export function heroFeet(walk, still = 0) {
  const A = HERO_FOOT_A, D = HERO_DUTY, u = ((walk / HERO_STRIDE) % 1 + 1) % 1;
  // 足首（12/9）: 接地の終わりはつま先を支点にかかとが上がり（蹴り出し）、振り出しでつま先が下→水平→上（着地の準備）、着地の瞬間に地面と平ら
  const ANK = 0.4, HALF = 0.11;
  const foot = (v) => {
    if (v < D) { const c = v / D, a = c > 0.65 ? ANK * (c - 0.65) / 0.35 : 0; return [A - 2 * A * v / D, -Math.sin(a) * HALF, a]; }
    const w = (v - D) / (1 - D), a = w < 0.35 ? ANK * (1 - w / 0.35) : w < 0.8 ? -0.3 * (w - 0.35) / 0.45 : -0.3 * (1 - (w - 0.8) / 0.2);
    return [-A + 2 * A * w, -Math.sin(w * Math.PI) * 0.07 - (w < 0.35 ? Math.sin(a) * HALF * (1 - w / 0.35) : 0), a];
  };
  const s = Math.min(1, still / HERO_REST), k = 1 - s * s * (3 - 2 * s); // 止まるとき 1 → 0
  const a = foot(u), b = foot((u + 0.5) % 1);
  const w = (u % 0.5) * 2, st = 2 * D; // 半周期のうち接地の割合
  const bob = w < st ? Math.sin(w / st * Math.PI) * 0.012 : -Math.sin((w - st) / (1 - st) * Math.PI) * 0.035;
  return { a: [a[0] * k, a[1] * k, a[2] * k], b: [b[0] * k, b[1] * k, b[2] * k], bob: bob * k, k, u, grounded: [u < D, (u + 0.5) % 1 < D] };
}
export function drawHero(ctx, x, y, S, st, t) {
  ctx.save();
  const MF = orient(ctx, x, y, st.face, st.turn, true) ?? 1; // 自走 141 回目: 振り向きの鏡（|MF| < 1 で正面寄り）
  const FT = (x0, xf) => turnFeature(MF, x0, xf), front = 1 - Math.min(1, Math.abs(MF)); // 顔のパーツを横顔の位置 → 正面の位置へ
  const TS = st.dead ? [0, 0] : turnStep(st.turn && st.turn.k < 1 && st.turn.from !== st.face ? st.turn.k : 1); // 振り向きの間に踏み替える
  ctx.scale(S * 1.12, S * 1.12); // 主人公は敵より少し大きく見せる（当たり判定は同じ）
  const u = 1 / S; // 線の太さを S に合わせるため、以下は単位 1 = 1 セル
  if (st.dead) { heroDeath(ctx, st, t); ctx.restore(); return; }
  const CP = st.cheer ? cheerPose(st.cheerT ?? 0.6 + t) : null; // 自走 168 回目: 勝ちのしぐさ（ため→跳んで突き上げ→着地→胸を張って 2 回突き上げ）
  if (CP) { ctx.translate(0, 0.4 + CP.dy); ctx.rotate(CP.lean); ctx.scale(CP.sx, CP.sy); ctx.translate(0, -0.4); }
  const DH = st.dodgeT != null ? dodgeHop(st.dodgeT) : null; // 自走 180 回目: 落石に驚いて跳び退く（ため→後ろへ反って跳ぶ→着地でつぶれる）
  if (DH && DH.dust >= 0) { const D = landDust(DH.dust, 1), DC = st.dustRGB || [232, 206, 160]; if (D) for (const sd of [-1, 1]) for (let i = 0; i < 2; i++) { const kk = D.k * (1 - i * 0.25); ctx.fillStyle = `rgba(${DC[0]},${DC[1]},${DC[2]},${(D.a * (0.85 - i * 0.25)).toFixed(3)})`; circ(ctx, sd * (0.25 + 0.45 * kk + i * 0.12), 0.38 - 0.08 * kk * (1 + i), 0.05 + 0.08 * kk - i * 0.012); ctx.fill(); } }
  if (DH && DH.k > 0.001) { ctx.translate(0, 0.4 + DH.dy); ctx.rotate(DH.lean); ctx.scale(DH.sx, DH.sy); ctx.translate(0, -0.4); }
  const F = heroFeet(st.walk || 0, st.moving ? 0 : (st.still ?? 1));
  const ID = heroIdle(st.idle || 0, st.moving ? 0 : st.threat || 0); // 12/9: 待機のしぐさ（見回す・持ち直す・足でとんとん）。自走 143 回目: 敵が近いと身構える
  const bob = F.bob + Math.sin(t * 2.4) * 0.008 * (1 - F.k);
  let sq = 1;
  const PS = pumpStroke(st.pumping); // 自走 165 回目: 引いて（予備動作）→ 一気に突いて行き過ぎ（誇張）→ ゆっくり戻る
  if (st.pumping >= 0) sq = 1 - 0.08 * Math.max(0, PS.v); // 送気のたびに体が縮む
  ctx.translate(0, bob);
  ctx.scale(1 / sq * 0.98 + 0.02, sq);
  const lw = 0.035;
  ctx.lineWidth = lw; ctx.strokeStyle = PAL.ink; ctx.lineJoin = 'round';
  // 足
  ctx.fillStyle = PAL.boot;
  ell(ctx, -0.1 + F.a[0] - 0.07 * ID.brace, 0.33 + F.a[1] - 0.07 * TS[0], 0.11, 0.07, F.a[2]); ctx.fill(); ctx.stroke();
  ell(ctx, 0.1 + F.b[0] + 0.11 * ID.tap + 0.09 * ID.brace, 0.33 + F.b[1] - 0.07 * TS[1] - 0.09 * ID.tap, 0.11, 0.07, F.b[2] - 0.5 * ID.tap); ctx.fill(); ctx.stroke(); // 前の足: とんとん（つま先を上げて下ろす）／身構えると半歩前へ
  // 上半身（12/9）: 走ると腰を支点に前へ傾き（踏み出しの瞬間ほど深く）、送気では踏ん張って少し後ろへ反る。足は傾けない
  const pump0 = st.pumping >= 0 ? PS.v : 0; // 引くときは前へかがみ、突くと後ろへ反る
  const R = responsePose(st.go || 0, st.moving ? 0 : (st.still ?? 1)); // 12/9: 踏み出しの倒れ込みと、止まりののめり・揺り戻し
  const lean = (0.11 + 0.03 * Math.cos(F.u * 4 * Math.PI)) * F.k - 0.13 * pump0 + R.lean + 0.14 * ID.brace; // 自走 185 回目: 押し込みで大きく反る（以前 0.05 で見えにくかった） // 身構えると前へ少し倒す
  const crouch = 1 - 0.12 * ID.brace; // 身構えると腰を落とす（足元を支点に縦に縮む）
  ctx.translate(0, 0.33); ctx.scale(1, crouch); ctx.translate(0, -0.33);
  { const chest = 1 + 0.06 * Math.max(0, pump0); ctx.translate(0, 0.28); ctx.rotate(lean); ctx.scale((1 + (1 - R.sy) * 0.5) * (1 + 0.04 * Math.max(0, pump0)), R.sy * chest); ctx.translate(0, -0.28); } // 自走 185 回目: 押し込みで胸を張って上体が伸びる
  // 空気タンク（背中）
  ctx.fillStyle = PAL.tank; rrect(ctx, -0.42, -0.12, 0.2, 0.4, 0.08); ctx.fill(); ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.45)'; rrect(ctx, -0.39, -0.08, 0.05, 0.28, 0.025); ctx.fill();
  ctx.fillStyle = PAL.metal; rrect(ctx, -0.36, -0.18, 0.08, 0.07, 0.02); ctx.fill(); ctx.stroke();
  // 胴（つなぎ）
  ctx.fillStyle = PAL.suit; rrect(ctx, -0.24, -0.06, 0.46, 0.38, 0.14); ctx.fill(); ctx.stroke();
  ctx.fillStyle = PAL.suitDark; rrect(ctx, -0.24, 0.17, 0.46, 0.06, 0.02); ctx.fill(); // ベルト
  ctx.fillStyle = PAL.helmet; rrect(ctx, -0.03, 0.17, 0.07, 0.06, 0.015); ctx.fill(); // バックル
  // ホース（タンク → 手元のノズル）
  ctx.strokeStyle = '#2a2a33'; ctx.lineWidth = 0.06; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-0.32, -0.16); ctx.bezierCurveTo(-0.2, -0.36, 0.1, 0.32, 0.3, 0.08); ctx.stroke();
  ctx.strokeStyle = PAL.metal; ctx.lineWidth = 0.025; ctx.stroke();
  ctx.lineWidth = lw; ctx.strokeStyle = PAL.ink;
  // 手とノズル（発射中は前へ突き出す）。12/9: 手に動きを付けた
  //   送気のたび: 手前の手がホースを前へ押し出し（ポンプのひと押し）、ノズルを持つ手はぎゅっと握る（横に縮み、指の線が寄る）
  //   走り: 足と逆の位相で手前の手が前後に振れ、ノズルの手も小さく上下する
  const pk = st.pumping >= 0 ? PS.v : ID.grip; // 0 → 1 → 0（送気 1 回）。待機の持ち直しではゆるめて（負）→ 握り直す
  const swing = Math.sin(F.u * 2 * Math.PI) * F.k; // 走りの腕振り（-1〜1）
  const push = st.shooting ? 0.06 : 0.03 * pk + 0.06 * ID.brace; // 身構えるとノズルを前へ突き出す
  const armY = (st.digging ? Math.sin(t * 30) * 0.04 : 0) + (st.pumping >= 0 ? PS.arc : 0) + swing * 0.02 + ID.dip * 0.05 - ID.brace * 0.05; // 身構えるとノズルを少し上げる
  if (!st.cheer) { // 手前の手（ホースを握る）
    const s = 0.5 + 0.16 * pk - 0.1 * swing, bz = (a, b, c, d) => (1 - s) ** 3 * a + 3 * (1 - s) ** 2 * s * b + 3 * (1 - s) * s * s * c + s ** 3 * d;
    const hx = bz(-0.32, -0.2, 0.1, 0.3), hy = bz(-0.16, -0.36, 0.32, 0.08);
    ctx.fillStyle = PAL.glove; ell(ctx, hx, hy, 0.065 * (1 - 0.12 * pk), 0.065); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = 'rgba(26,16,32,0.55)'; ctx.lineWidth = 0.014; // 握った指の線
    for (const k of [-1, 1]) { ctx.beginPath(); ctx.moveTo(hx + k * 0.018 * (1 - 0.4 * pk), hy - 0.04); ctx.lineTo(hx + k * 0.018 * (1 - 0.4 * pk), hy + 0.01); ctx.stroke(); }
    ctx.lineWidth = lw; ctx.strokeStyle = PAL.ink;
  }
  // ガッツポーズ（st.cheer）: 肩を軸にノズルを空へ掲げ、小さく振る
  if (st.cheer) { ctx.save(); ctx.translate(0.24, 0.08); ctx.rotate(CP.rot); ctx.translate(-0.24, -0.08); }
  ctx.fillStyle = PAL.metal; rrect(ctx, 0.24 + push, 0.03 + armY, 0.2, 0.08, 0.03); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#7d8592'; rrect(ctx, 0.4 + push, 0.01 + armY, 0.06, 0.12, 0.02); ctx.fill(); ctx.stroke();
  { // ノズルを持つ手: 親指をグリップにかけ、送気でぎゅっと握る
    const gx = 0.24 + push, gy = 0.08 + armY, sq = 1 - 0.14 * pk;
    ctx.fillStyle = PAL.glove; ell(ctx, gx, gy, 0.08 * sq, 0.08 * (1 + 0.05 * pk)); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = 'rgba(26,16,32,0.55)'; ctx.lineWidth = 0.014;
    for (let i = 0; i < 3; i++) { const yy = gy - 0.03 + i * 0.03; ctx.beginPath(); ctx.moveTo(gx + 0.035 * sq, yy); ctx.lineTo(gx + 0.065 * sq, yy); ctx.stroke(); } // 指の節
    ctx.fillStyle = PAL.glove; ctx.strokeStyle = PAL.ink; ctx.lineWidth = lw * 0.8;
    ell(ctx, gx + 0.05 * sq, gy - 0.065 + 0.012 * pk, 0.04, 0.026); ctx.fill(); ctx.stroke(); // 親指（握ると下がる）
    ctx.lineWidth = lw;
  }
  if (st.cheer) { // ノズルの先から泡がぽこぽこ（掲げたことが一目で分かる）
    for (let i = 0; i < 5; i++) { const k = (t * 1.6 + i / 5) % 1, r = 0.03 + 0.05 * k;
      ctx.globalAlpha = (1 - k) * 0.9; ctx.fillStyle = 'rgba(200,240,255,0.55)'; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 0.018;
      circ(ctx, 0.52 + k * 0.62, 0.07 + Math.sin((t * 5 + i * 1.7)) * 0.06 * k, r); ctx.fill(); ctx.stroke(); }
    ctx.globalAlpha = 1; ctx.lineWidth = lw; ctx.strokeStyle = PAL.ink;
    ctx.restore();
  }
  // 頭（12/9）: 体の上下より少し遅れてついてきて（首のしなり）、前傾の 6 割を打ち消して目線を水平に保つ
  const lagBob = (heroFeet((st.walk || 0) - 0.05, st.moving ? 0 : (st.still ?? 1)).bob - F.bob) * 0.8;
  ctx.translate(0.04, -0.06 + lagBob); ctx.rotate(-lean * 0.6 + ID.tilt); ctx.translate(-0.04, 0.06);
  ctx.fillStyle = PAL.skin; circ(ctx, 0.04, -0.24, 0.2); ctx.fill(); ctx.stroke();
  // 目（大きく、進行方向を見る）
  const blink = (0.15 + 0.85 * blinkOpen(t, 0.37)) * (1 - 0.4 * ID.brace); // ばらばらの間隔で、なめらかに閉じて開く。身構えると目を細める
  const ey = -0.22 + ID.lookY * 0.05; let ex = FT(0.13 + ID.lookX * 0.11, 0.11); // 見回すと目が後ろ・上へ動く。振り向きの正面では右目の位置へ
  for (let eye = front > 0.2 ? 1 : 0; eye >= 0; eye--) { // 正面寄りのコマでは左目も描く（横顔では頭の向こうで見えない）
  if (eye) ex = FT(0.13 + ID.lookX * 0.11 - 0.2, -0.03); else ex = FT(0.13 + ID.lookX * 0.11, 0.11);
  // 12/9: まぶた。黒目はそのままの大きさで、上から肌色のまぶたが下りて、縁に線が出る（以前は黒目が縦につぶれるだけで、つばの陰で閉じが見えにくかった）
  const op = (blink - 0.15) / 0.85;
  // 自走 172・173 回目: 敵が近いと目を見開き（白目が出て、つばの下から少し下がる）、黒目が敵の方へ寄る
  const GZ = st.gaze || [0, 0], GW = Math.min(1, Math.hypot(GZ[0], GZ[1]) * 2.2), eyY = ey + 0.018 * GW;
  if (GW > 0.02 && op > 0.3) { ctx.globalAlpha = GW; ctx.fillStyle = '#fff'; ell(ctx, ex, eyY, 0.05, 0.075); ctx.fill(); ctx.strokeStyle = PAL.ink; ctx.lineWidth = 0.014; ctx.stroke(); ctx.lineWidth = lw; ctx.globalAlpha = 1; }
  const pw = 0.045 - 0.017 * GW, ph = 0.07 - 0.022 * GW, gx = GZ[0] / Math.max(1e-6, Math.hypot(GZ[0], GZ[1])) * (0.05 - pw) * GW * 1.1, gy = GZ[1] / Math.max(1e-6, Math.hypot(GZ[0], GZ[1])) * (0.075 - ph) * GW * 1.1;
  ctx.fillStyle = PAL.ink; ell(ctx, ex + gx, eyY + gy, pw, ph); ctx.fill();
  if (op > 0.45) { ctx.fillStyle = '#fff'; circ(ctx, ex + gx + 0.012, eyY + gy - 0.022, 0.015); ctx.fill(); }
  if (op < 0.98) {
    const ly = eyY - 0.075 + 0.15 * (1 - op);
    ctx.save(); ell(ctx, ex, eyY, 0.052, 0.078); ctx.clip();
    ctx.fillStyle = PAL.skin; ctx.fillRect(ex - 0.06, eyY - 0.09, 0.12, ly - (eyY - 0.09)); ctx.restore();
    ctx.strokeStyle = PAL.ink; ctx.lineWidth = 0.022; ctx.beginPath(); const hw = 0.05 * Math.sqrt(Math.max(0.15, 1 - ((ly - eyY) / 0.078) ** 2));
    ctx.moveTo(ex - hw, ly - 0.004); ctx.quadraticCurveTo(ex, ly + 0.012, ex + hw, ly - 0.004); ctx.stroke(); ctx.lineWidth = lw;
  }
  }
  ctx.fillStyle = '#ff9a8a'; ell(ctx, FT(0.06 + ID.lookX * 0.07, 0.15), -0.14, 0.045, 0.025); ctx.fill(); if (front > 0.2) { ell(ctx, FT(0.06 + ID.lookX * 0.07 - 0.2, -0.07), -0.14, 0.045, 0.025); ctx.fill(); } // 頬（振り返ると顔の向きと一緒に後ろへ）
  // 鼻と口
  ctx.fillStyle = '#f2b68a'; circ(ctx, FT(0.22 + ID.lookX * 0.12, 0.04), -0.18 + ID.lookY * 0.03, 0.035); ctx.fill();
  { // 12/9: 口。ふだんは小さな笑み → 送気では歯を食いしばる横一文字 → 見上げると小さく「お」の口 → 喜ぶと大きく開いて笑う（どれも連続した量でつなぐ）
    const mx = FT(0.125 + ID.lookX * 0.08, 0.04), my = -0.105 + ID.lookY * 0.02, strain = Math.max(0, pk);
    const open = st.cheer ? 0.035 + 0.01 * Math.sin(t * 9) : Math.max(0, -ID.lookY) * 0.022, curve = st.cheer ? 0.03 : 0.018 * (1 - strain) - 0.006 * strain;
    const wdt = 0.03 + 0.012 * strain + (st.cheer ? 0.015 : 0);
    ctx.strokeStyle = PAL.ink; ctx.lineWidth = 0.02;
    if (open > 0.004) { ctx.fillStyle = '#7a2a2a'; ctx.beginPath(); ctx.moveTo(mx - wdt, my); ctx.quadraticCurveTo(mx, my + curve * 2 + open * 1.6, mx + wdt, my); ctx.quadraticCurveTo(mx, my - open * 0.4, mx - wdt, my); ctx.fill(); ctx.stroke(); }
    else { ctx.beginPath(); ctx.moveTo(mx - wdt, my); ctx.quadraticCurveTo(mx, my + curve * 2, mx + wdt, my); ctx.stroke(); }
    ctx.lineWidth = lw;
  }
  // ヘルメット
  ctx.fillStyle = PAL.helmet;
  ctx.beginPath(); ctx.arc(0.02, -0.28, 0.23, Math.PI * 1.02, Math.PI * 2.02); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = PAL.helmetDark; rrect(ctx, -0.22, -0.3, 0.5, 0.06, 0.03); ctx.fill(); ctx.stroke(); // つば
  ctx.fillStyle = 'rgba(255,255,255,0.5)'; ell(ctx, -0.04, -0.42, 0.08, 0.035, -0.3); ctx.fill();
  // ヘッドランプ
  const lc = FT(0.17, 0.03) - 0.17; // 振り向きの正面ではランプが額のまん中へ
  ctx.fillStyle = '#555'; rrect(ctx, 0.12 + lc, -0.44, 0.1, 0.09, 0.02); ctx.fill(); ctx.stroke();
  ctx.fillStyle = PAL.lamp; circ(ctx, 0.17 + lc + 0.03 * (1 - front), -0.395, 0.04); ctx.fill();
  ctx.globalAlpha = 1 - front; // 光の筋は前を向いた分だけ
  const glow = ctx.createRadialGradient(0.22, -0.395, 0.01, 0.22, -0.395, 0.35);
  glow.addColorStop(0, 'rgba(255,250,210,0.45)'); glow.addColorStop(1, 'rgba(255,250,210,0)');
  ctx.fillStyle = glow; ctx.beginPath(); ctx.moveTo(0.22, -0.4); ctx.lineTo(0.62, -0.62); ctx.lineTo(0.62, -0.16); ctx.closePath(); ctx.fill(); ctx.globalAlpha = 1;
  ctx.restore();
  void u;
}
function heroDeath(ctx, st, t) {
  const k = st.deadT;
  // 12/9: やられた瞬間にタンク・靴・ノズルが 1 コマで消えていた → 靴とタンクは体と一緒に崩れ、ノズルは手を離れて落ちて跳ねる
  { const m = ctx.getTransform(), inv = m.inverse ? m.inverse() : null; let gx = 0, gy = 1;
    if (inv) { const o = inv.transformPoint({ x: 0, y: 0 }), d = inv.transformPoint({ x: 0, y: 1 }), L = Math.hypot(d.x - o.x, d.y - o.y) || 1; gx = (d.x - o.x) / L; gy = (d.y - o.y) / L; }
    const fall = Math.min(0.32, 3.2 * k * k), bounce = k > 0.32 ? Math.abs(Math.sin((k - 0.32) * 14)) * 0.06 * Math.exp(-(k - 0.32) * 5) : 0, d2 = fall - bounce;
    ctx.save(); ctx.translate(0.34 + 0.25 * Math.min(1, k * 2) + gx * d2, 0.07 + gy * d2); ctx.rotate(Math.min(1.6, k * 5));
    ctx.lineWidth = 0.03; ctx.strokeStyle = PAL.ink; ctx.fillStyle = PAL.metal; rrect(ctx, -0.1, -0.04, 0.2, 0.08, 0.03); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#7d8592'; rrect(ctx, 0.06, -0.06, 0.06, 0.12, 0.02); ctx.fill(); ctx.stroke(); ctx.restore(); }
  if (st.cause === 'rock') { // ぺしゃんこ（足元を支点に 0.06 秒でつぶれ、はね返って落ち着く）
    const c = crushPose(k); ctx.translate(0, 0.33); ctx.scale(c.sx, c.sy); ctx.translate(0, -0.33);
  } else { // 衝撃 → よろめき → 崩れ（rules.js の deathPose）
    const d = deathPose(k); ctx.translate(d.dx, 0); ctx.translate(0, 0.33); ctx.scale(d.sx * d.scale, d.sy * d.scale); ctx.translate(0, -0.33); ctx.rotate(d.rot);
  }
  ctx.lineWidth = 0.035; ctx.strokeStyle = PAL.ink;
  ctx.fillStyle = PAL.boot; ell(ctx, -0.1, 0.33, 0.11, 0.07); ctx.fill(); ctx.stroke(); ell(ctx, 0.1, 0.33, 0.11, 0.07); ctx.fill(); ctx.stroke(); // 靴（12/9）
  ctx.fillStyle = PAL.tank; rrect(ctx, -0.42, -0.12, 0.2, 0.4, 0.08); ctx.fill(); ctx.stroke(); // タンク（12/9）
  ctx.fillStyle = PAL.suit; rrect(ctx, -0.24, -0.06, 0.46, 0.38, 0.14); ctx.fill(); ctx.stroke();
  const DF = deathFace(k); // 自走 145 回目: 目・ランプ・手・ベルト・ホースを数コマかけて変える（1 コマ目で消さない）
  ctx.fillStyle = PAL.suitDark; rrect(ctx, -0.24, 0.17, 0.46, 0.06, 0.02); ctx.fill(); // ベルト
  ctx.fillStyle = PAL.helmet; rrect(ctx, -0.03, 0.17, 0.07, 0.06, 0.015); ctx.fill(); // バックル
  const hx = 0.24 + 0.05 * DF.fling, hy = 0.08 - 0.22 * DF.fling;
  ctx.strokeStyle = '#2a2a33'; ctx.lineWidth = 0.06; ctx.lineCap = 'round'; // ホース: タンクから放り出された手の方へたるむ
  ctx.beginPath(); ctx.moveTo(-0.32, -0.16); ctx.bezierCurveTo(-0.2, -0.36 + 0.3 * DF.fling, 0.1, 0.32, hx + 0.06, hy); ctx.stroke();
  ctx.strokeStyle = PAL.metal; ctx.lineWidth = 0.025; ctx.stroke(); ctx.strokeStyle = PAL.ink;
  { // 手: ノズルを離した手が開いて上へ放り出される（生きているときのノズルの手の位置から）
    const a = -2.2 * DF.fling; ctx.fillStyle = PAL.glove; ctx.lineWidth = 0.035;
    ell(ctx, hx, hy, 0.08, 0.08 * (1 - 0.2 * DF.fling), a); ctx.fill(); ctx.stroke(); }
  ctx.fillStyle = PAL.skin; circ(ctx, 0.04, -0.24, 0.2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#ff9a8a'; ell(ctx, 0.06, -0.14, 0.045, 0.025); ctx.fill(); // 頬
  ctx.fillStyle = '#f2b68a'; circ(ctx, 0.22, -0.18, 0.035); ctx.fill(); // 鼻
  // 目: 見開いた丸い目（衝撃）→ × の目へ。2 つ目の目（向こう側）は × になりながら現れる
  if (DF.shock > 0) { ctx.globalAlpha = DF.shock; ctx.fillStyle = '#fff'; ell(ctx, 0.13, -0.225, 0.06, 0.08); ctx.fill(); ctx.strokeStyle = PAL.ink; ctx.lineWidth = 0.02; ctx.stroke();
    ctx.fillStyle = PAL.ink; circ(ctx, 0.13, -0.225, 0.025); ctx.fill(); ctx.globalAlpha = 1; }
  ctx.strokeStyle = PAL.ink; ctx.lineWidth = 0.03;
  for (const ex of [0.0, 0.13]) { const c = DF.cross * 0.03; if (c <= 0.001) continue; ctx.globalAlpha = ex ? 1 : DF.cross; ctx.beginPath(); ctx.moveTo(ex - c, -0.235 - c * 1.17); ctx.lineTo(ex + c, -0.235 + c * 1.17); ctx.moveTo(ex + c, -0.235 - c * 1.17); ctx.lineTo(ex - c, -0.235 + c * 1.17); ctx.stroke(); }
  ctx.globalAlpha = 1; ctx.lineWidth = 0.035;
  ctx.fillStyle = PAL.helmet; ctx.beginPath(); ctx.arc(0.02, -0.28, 0.23, Math.PI, TAU); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = PAL.helmetDark; rrect(ctx, -0.22, -0.3, 0.5, 0.06, 0.03); ctx.fill(); ctx.stroke(); // つば（生きているときと同じ）
  ctx.fillStyle = '#555'; rrect(ctx, 0.12, -0.44, 0.1, 0.09, 0.02); ctx.fill(); ctx.stroke(); // ランプ: 消えかけて点滅し、消える
  ctx.fillStyle = DF.lamp > 0 ? PAL.lamp : '#6a6650'; ctx.globalAlpha = DF.lamp > 0 ? 0.35 + 0.65 * DF.lamp : 1; circ(ctx, 0.2, -0.395, 0.04); ctx.fill(); ctx.globalAlpha = 1;
  // 12/9: 口は衝撃で 0.15 秒かけて「お」の形に開く（いきなり表情を切り替えない）。岩では横につぶれた口
  { const o = Math.min(1, k / 0.15); ctx.fillStyle = '#7a2a2a'; ctx.lineWidth = 0.02;
    ell(ctx, 0.08, -0.11, 0.025 + (st.cause === 'rock' ? 0.02 * o : 0), 0.008 + (st.cause === 'rock' ? 0.004 : 0.028) * o); ctx.fill(); ctx.stroke(); }
  // 頭の上の星
  if (st.cause !== 'rock' && k > 0.3) for (let i = 0; i < 3; i++) {
    const a = t * 5 + i * 2.1; ctx.fillStyle = PAL.ember;
    circ(ctx, Math.cos(a) * 0.3, -0.55 + Math.sin(a) * 0.08, 0.05); ctx.fill();
  }
}

// ---------------- 追跡型「プクモ」 ----------------
export function drawChaser(ctx, x, y, S, st, t) {
  if (st.state === 'pop') return;
  ctx.save(); ctx.translate(x, y); ctx.scale(S, S);
  ctx.lineJoin = 'round';
  const WI = st.state === 'wait' && !st.amt ? waitIdle(st.t || 0, st.blinkOff || 0) : null; // 自走 159 回目: 待つ間は左右を見回しながら小さく跳ねる（落ち着きがない）
  if (WI && WI.k > 0.01) st = { ...st, look: [WI.look, (st.look || [0, 0])[1] * (1 - WI.k)] };
  const flip = st.flip ?? (st.face === 'left' ? -1 : 1); // st.flip: 振り向きの途中は -1〜1 の間（目と口が顔の上を横切る）
  if (st.state === 'crushed') { // 自走 183 回目: つぶれても触角・足・顔のあるプクモのまま足元を支点に平たくなり、目が 0.12 秒で「× ×」へ移る（以前は 1 コマで顔のない楕円に切り替わった）
    const k = st.t ?? 9, c = crushPose(k); ctx.translate(0, 0.42); ctx.scale(c.sx, c.sy); ctx.translate(0, -0.42);
    drawChaser(ctx, 0, 0, 1, { ...st, state: 'walk', amt: 0, hopW: 0, resp: null, pounce: null, joyT: null, punch: 0, fright: 0, squeeze: null, look: [0, 0], crushX: Math.min(1, k / 0.12) }, t); ctx.restore(); return; }
  const ghost = st.state === 'ghost';
  const warn = st.state === 'ghostWarn';
  const amt = st.amt;
  const r0 = 0.38;
  const r = r0 * (1 + amt * 0.95) * (1 + (st.punch || 0));
  const wob = amt > 0 ? Math.sin(t * (st.recovering ? 26 : 9)) * 0.03 * (st.recovering ? 2 : 1) : 0;
  const hopping = !amt && !ghost && !warn && st.state !== 'wait';
  const hw = ghost || warn ? 0 : st.hopW ?? (hopping ? 1 : 0); // 12/9: 状態が変わると 0.12 秒で跳ねを収める／始める
  const GI = gaitIndiv(st.blinkOff || 0); // 自走 167 回目: 個体ごとに跳ねの高さ・つぶれ方・前のめりが違う
  const H = hw > 0.001 ? hopIndiv(hopScaled(st.anim, hw), GI) : null; // しゃがむ→跳ぶ（伸び）→放物線→着地でつぶれる
  const JY = st.joyT != null && !st.amt && !ghost && !warn ? gloatJoy(st.joyT, st.blinkOff || 0) : null; // 自走 175 回目: 主人公がやられると笑って跳ねて喜ぶ
  const hop = (H ? H.lift * -0.09 : WI ? -WI.hop : 0) - (JY ? JY.hop : 0);
  const fr = !amt && !ghost && !warn ? (st.fright || 0) : 0; // 頭上の岩におびえる
  const ED = st.state === 'land' ? emergeDrop(st.t || 0) : null; // 自走 179 回目: 通り抜けから戻ると上から落ちて大きくつぶれる
  const DC = st.dustRGB || [232, 206, 160]; // 自走 179 回目: 土ぼこりはその深さの地層の色
  { const DD = H ? landDust(H.u, hw) : ED && ED.dust >= 0 ? landDust(ED.dust, 1) : null, big = H ? 1 : 1.5, fy = r * 0.99; // 自走 142 回目: 着地で足元に土ぼこりが左右へ広がって消える（体の上下とは別に地面に置く）
    if (DD) { const D = DD; for (const sd of [-1, 1]) for (let i = 0; i < 2; i++) { const kk = D.k * (1 - i * 0.25);
      ctx.fillStyle = `rgba(${DC[0]},${DC[1]},${DC[2]},${(D.a * (0.85 - i * 0.25)).toFixed(3)})`; circ(ctx, sd * (0.3 + 0.42 * kk * big + i * 0.12) * r / 0.38, fy - 0.03 - 0.08 * kk * (1 + i), (0.05 + 0.07 * kk - i * 0.012) * (H ? 1 : 1.3)); ctx.fill(); } } }
  ctx.translate(Math.sin(t * 55) * 0.025 * fr, hop); st = { ...st, hopY: hop };
  if (st.resp && !amt && (st.resp.kick > 0.01 || Math.abs(st.resp.halt) > 0.01)) { const fy = r * 0.99, R = st.resp; ctx.translate(0, fy); ctx.rotate(R.lean * 0.55 * Math.sign(flip || 1)); { const jy = R.sy + 0.09 * R.halt; ctx.scale(1 / Math.sqrt(jy), jy); } /* 自走 171 回目: やわらかい体は止まるとぷるんと縦横に揺れる */ ctx.translate(0, -fy); } // 12/9: 踏み出しで前へ倒れ込み、止まりでのめって揺り戻す（足元が支点）
  if (H) { const fy = r * 0.99; ctx.translate(0, fy); ctx.rotate(GI.tilt * hw * Math.sign(flip || 1)); ctx.scale(H.sx, H.sy); ctx.translate(0, -fy); }
  const PO = st.pounce; // 自走 170 回目: 主人公に近づくと低く溜め、触れる直前に主人公の方へ伸びて飛び出す
  if (PO && (PO.crouch > 0.01 || PO.lunge > 0.01)) { const D = st.dir || [1, 0], a = Math.atan2(D[1], D[0]), fy = r * 0.99;
    ctx.translate(D[0] * PO.off, D[1] * PO.off); ctx.translate(0, fy); ctx.scale(PO.cx, PO.cy); ctx.translate(0, -fy); ctx.rotate(a); ctx.scale(PO.ln, PO.lw); ctx.rotate(-a); } // 足元を支点に伸び縮み（個体ごとの前のめり・そり）
  if (st.squeeze) ctx.scale(st.squeeze.sx, st.squeeze.sy); // 12/9: 膨らむと通路の壁に押されて平たくなる
  if (ED) { const fy = r * 0.99; ctx.translate(0, fy + ED.dy); ctx.scale(ED.sx, ED.sy); ctx.translate(0, -fy); } // 12/9: 土から出た直後は縦に伸び→つぶれ→戻る
  if (ghost || warn) {
    const a = ghost ? 0.85 : 0.5 + 0.5 * Math.sin(t * 30);
    // 砂の輪郭（波打つ）
    ctx.setLineDash([0.06, 0.05]);
    ctx.beginPath();
    for (let i = 0; i <= 24; i++) { const an = i / 24 * TAU; const rr2 = r0 * (1 + 0.08 * Math.sin(an * 5 + t * 8)); ctx.lineTo(Math.cos(an) * rr2, Math.sin(an) * rr2); }
    // 明るい土の上でも見えるよう、濃い縁取りを下に敷いてから明るい砂の線（コントラスト 2:1 → 両方の色で 5:1 以上）
    ctx.lineWidth = 0.085; ctx.strokeStyle = `rgba(26,15,10,${a * 0.8})`; ctx.stroke();
    ctx.lineWidth = 0.04; ctx.strokeStyle = `rgba(255,225,160,${a})`; ctx.stroke(); ctx.setLineDash([]);
    if (warn) { // 12/9: 前ぶれの間に、足元を支点に縦につぶれながら土へ沈む（点滅は弱めて残す）
      const K = sinkPose(st.sink ?? 0.5, t), fy = r * 0.99; ctx.save(); ctx.beginPath(); ctx.rect(-1.5, -1.5, 3, 1.5 + fy + 0.02); ctx.clip();
      ctx.translate(K.jit, K.dy * r * 2); ctx.translate(0, fy); ctx.scale(K.sx, K.sy); ctx.translate(0, -fy);
      ctx.globalAlpha = K.alpha * (0.75 + 0.25 * Math.sin(t * 30)); body(); ctx.restore(); ctx.globalAlpha = 1;
      ctx.fillStyle = 'rgba(255,225,160,0.7)'; for (let i = 0; i < 5; i++) { const sa = (i / 5 + t * 1.3) % 1; circ(ctx, (i - 2) * 0.13, fy - sa * 0.12, 0.03 * (1 - sa)); ctx.fill(); } // 足元に砂がこぼれる
    }
    eyes(0.65); antennae(0.85);
    if (warn) { ctx.fillStyle = '#ffd35a'; ctx.beginPath(); ctx.moveTo(0.42 * flip, -0.62); ctx.lineTo(0.56 * flip, -0.36); ctx.lineTo(0.28 * flip, -0.36); ctx.closePath(); ctx.fill(); ctx.strokeStyle = PAL.ink; ctx.lineWidth = 0.025; ctx.stroke(); }
    ctx.restore(); return;
  }
  body(); antennae(1); eyes(1);
  if (fr > 0.3) sweat(ctx, -0.27 * flip, -r * 0.62, t);
  ctx.restore();

  function body() {
    // 手足（膨らむと外へ開き、小さくなる）
    ctx.fillStyle = PAL.chaserDark; ctx.strokeStyle = PAL.ink; ctx.lineWidth = 0.035;
    const fs = 1 - amt * 0.5, spread = r * 0.75;
    // 12/9: 両足をそろえて跳ぶ。接地中は足が地面に止まる（st.footL＝接地中に体が進む距離、描画単位）
    const step = H ? H.slide * (st.footL || 0) * flip : st.state === 'wait' || amt ? 0 : Math.sin(st.anim * 8) * 0.06;
    const ank = H ? 0.45 * H.lift * flip : 0; // 足首: 空中はつま先が下がり、着地で地面と平ら（12/9）
    const s2 = H ? step : -step;
    const TS = amt ? [0, 0] : turnStep(st.turnP); // 12/9: 振り向きの間に後ろ足→前足と踏み替える
    const fq = H ? hopFootSquash(H.u) * (H.w ?? 1) : 0, fy2 = 0.07 * 0.35 * fq; // 自走 152 回目: 着地の衝撃で足が一瞬つぶれて横へ広がる（底は地面に残す）
    ell(ctx, -spread * 0.55 + step, r * 0.92 - TS[flip < 0 ? 1 : 0] * 0.07 + fy2, 0.1 * fs * (1 + 0.2 * fq), 0.07 * fs * (1 - 0.35 * fq), ank); ctx.fill(); ctx.stroke();
    ell(ctx, spread * 0.55 + s2, r * 0.92 - TS[flip < 0 ? 0 : 1] * 0.07 + fy2, 0.1 * fs * (1 + 0.2 * fq), 0.07 * fs * (1 - 0.35 * fq), ank); ctx.fill(); ctx.stroke();
    if (amt > 0) for (const sd of [-1, 1]) { const fl = flail(t, amt, st.recovering, sd); ell(ctx, sd * r * 1.04, -fl * 0.18, 0.1, 0.065, -sd * fl * 0.7); ctx.fill(); ctx.stroke(); } // 手をばたつかせる
    // 胴（膨らむほど横にも縦にも張り、収縮前はぷるぷる）
    const g = ctx.createRadialGradient(-r * 0.3, -r * 0.35, r * 0.1, 0, 0, r * 1.05);
    const tint = st.recovering ? (Math.floor(t * 10) % 2 ? PAL.chaserFlashHi : PAL.chaserFlashLo) : PAL.chaser;
    g.addColorStop(0, '#d8fff0'); g.addColorStop(0.35, tint); g.addColorStop(1, PAL.chaserDark);
    ctx.fillStyle = g;
    ell(ctx, 0, 0, r * (1 + wob), r * (1 - wob) * (amt ? 1 : 0.94)); ctx.fill(); ctx.stroke();
    // 頬（膨らむほど赤く大きく）
    ctx.fillStyle = PAL.blush; ctx.globalAlpha = 0.55 + amt * 0.4;
    ell(ctx, (r * 0.45) * flip, r * 0.22, 0.07 + amt * 0.07, 0.04 + amt * 0.04); ctx.fill();
    ell(ctx, (-r * 0.25) * flip, r * 0.25, 0.06 + amt * 0.06, 0.035 + amt * 0.035); ctx.fill();
    ctx.globalAlpha = 1;
    // 口（通常は笑顔、膨らむと「お」の口）
    ctx.strokeStyle = PAL.ink; ctx.lineWidth = 0.03;
    { // 自走 149 回目: 笑み → おびえの「o」→ 膨らみの「O」を 1 つの形の量でつなぐ（両端と上唇・下唇の 2 本の曲線。開くほど笑みのたわみが消える）
      const M0 = chaserMouth(amt, fr, r), J = JY ? JY.joy : 0, M = J > 0 ? { ...M0, hw: M0.hw * (1 + 0.5 * J), hh: M0.hh + 0.035 * J, sag: M0.sag + 0.035 * J } : M0, mx = M.cx * flip, y0 = M.cy; // 喜ぶと大きく開いた D の口
      ctx.beginPath(); ctx.moveTo(mx - M.hw, y0); ctx.quadraticCurveTo(mx, y0 + 2 * M.sag - 2 * M.hh, mx + M.hw, y0); ctx.quadraticCurveTo(mx, y0 + 2 * M.sag + 2 * M.hh, mx - M.hw, y0);
      if (M.hh > 0.002) { ctx.fillStyle = '#5a1a2a'; ctx.fill(); } ctx.stroke();
    }
  }
  function antennae(alpha) {
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = PAL.ink; ctx.lineWidth = 0.03;
    // 12/9: 体の加速に遅れてしなるばね（st.sway: a＝横、b＝縦）。止まると揺れ戻って収まる。ふだんの小さな揺れも残す
    const sa = st.sway ? st.sway.a : 0, sb = st.sway ? st.sway.b : 0;
    const sway = Math.sin(t * 3 + st.anim) * 0.03 + sa * 0.75;
    for (const s of [-1, 1]) {
      const bx = s * 0.1, by = -r * 0.92, tx0 = bx + s * 0.1 * (1 - sb * 0.6) + sway, ty0 = by - 0.18 * (1 + sb * 0.9);
      const [tx, ty] = antennaBend(s, bx, by, tx0, ty0, st.ceil != null ? st.ceil - (st.hopY || 0) : null); // 自走 184 回目: 天井が土なら触角が天井で曲がって寝る
      ctx.beginPath(); ctx.moveTo(bx, by); ctx.quadraticCurveTo(bx, ty, tx, ty); ctx.stroke();
      ctx.fillStyle = PAL.leaf; ell(ctx, tx + s * 0.05, ty - 0.02, 0.08, 0.04, s * 0.5); ctx.fill(); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
  function eyes(alpha) {
    ctx.globalAlpha = alpha;
    const ex = 0.16, ey = -r * 0.25, er = 0.11 + amt * 0.05;
    // まばたき: 2.6 秒ごとに 0.13 秒（敵ごとにずらす。12/9: 2D の待機中は 1 秒 2 回の点滅で半分の時間目を閉じていた）
    const bo = !amt && !fr ? blinkOpen(t, 1 + (st.blinkOff || 0)) : 1, blinkWait = bo < 0.35; // 12/9: 敵ごとにばらばらの間隔
    for (const s of [-1, 1]) {
      const cx = s * ex + 0.06 * flip;
      ctx.fillStyle = '#fff'; ell(ctx, cx, ey, er * 0.85, Math.max(0.02, er * bo)); ctx.fill(); ctx.strokeStyle = PAL.ink; ctx.lineWidth = 0.03; ctx.stroke();
      // 12/9: 表情は膨らみの量で連続につなぐ（瞳が縮む・困り眉が生える・「> <」へ移る、どれも 1 コマで切り替えない）
      const sqz = smoothRange(0.75, 0.9, amt), browK = smoothRange(0.2, 0.35, amt), pr = 0.05 - 0.02 * smoothRange(0.35, 0.65, amt);
      if (!blinkWait && sqz < 0.98) {
        ctx.globalAlpha = alpha * (1 - sqz);
        ctx.fillStyle = PAL.ink; circ(ctx, cx + st.look[0] * 0.035, ey + st.look[1] * 0.035, pr); ctx.fill();
        ctx.fillStyle = '#fff'; circ(ctx, cx + st.look[0] * 0.035 + 0.015, ey + st.look[1] * 0.035 - 0.02, 0.014); ctx.fill();
        ctx.globalAlpha = alpha;
      }
      // 膨らむと困り眉（内側の端が上がる）、破裂直前は「> <」の目でぎゅっ（眉の内側が下がる）。眉は伸びながら現れ、傾きは連続に変わる
      if (browK > 0.01) {
        const by = ey - er - 0.05, ix = cx - s * 0.06 * browK, ox = cx + s * 0.06 * browK;
        const inY = -0.03 + 0.06 * sqz, outY = 0.02 - 0.04 * sqz;
        ctx.strokeStyle = PAL.ink; ctx.lineWidth = 0.03; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(ix, by + inY * browK); ctx.lineTo(ox, by + outY * browK); ctx.stroke();
      }
      if (JY && JY.joy > 0.02) { const J = JY.joy; // 喜ぶと目を細めて「^ ^」
        ctx.globalAlpha = alpha * J; ctx.fillStyle = PAL.chaser; ell(ctx, cx, ey, er * 0.97, er * 1.07); ctx.fill();
        ctx.strokeStyle = PAL.ink; ctx.lineWidth = 0.035; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(cx - 0.065, ey + 0.025); ctx.quadraticCurveTo(cx, ey - 0.075, cx + 0.065, ey + 0.025); ctx.stroke(); ctx.globalAlpha = alpha; }
      if (st.crushX > 0.02) { // 自走 183 回目: つぶれると目が「× ×」へ移る（量でつなぐ）
        ctx.globalAlpha = alpha * st.crushX; ctx.fillStyle = PAL.chaser; ell(ctx, cx, ey, er * 0.97, er * 1.07); ctx.fill();
        ctx.strokeStyle = PAL.ink; ctx.lineWidth = 0.035; ctx.lineCap = 'round'; const xs = 0.05 * st.crushX; ctx.beginPath(); ctx.moveTo(cx - xs, ey - xs); ctx.lineTo(cx + xs, ey + xs); ctx.moveTo(cx + xs, ey - xs); ctx.lineTo(cx - xs, ey + xs); ctx.stroke(); ctx.globalAlpha = alpha; }
      if (sqz > 0.02) { // 白目にまぶたがかぶさっていき、「> <」の線が濃くなる
        ctx.fillStyle = PAL.chaser; ell(ctx, cx, ey, er * 0.95, er * 1.05 * sqz); ctx.fill();
        ctx.globalAlpha = alpha * sqz; ctx.strokeStyle = PAL.ink; ctx.lineWidth = 0.035; ctx.lineJoin = 'round';
        ctx.beginPath(); ctx.moveTo(cx + s * 0.05, ey - 0.05 * sqz); ctx.lineTo(cx - s * 0.04, ey); ctx.lineTo(cx + s * 0.05, ey + 0.05 * sqz); ctx.stroke(); ctx.globalAlpha = alpha;
      }
    }
    ctx.globalAlpha = 1;
  }
}

// ---------------- 火炎型「ボイラン」 ----------------
export function drawFire(ctx, x, y, S, st, t) {
  if (st.state === 'pop') return;
  ctx.save(); ctx.translate(x, y); ctx.scale(S, S); ctx.lineJoin = 'round';
  if (st.state === 'crushed') { // 自走 183 回目: ボイランも釜・煙突・足のある形のまま平たくなり、目が「× ×」へ移る
    const k = st.t ?? 9, c = crushPose(k); ctx.translate(0, 0.42); ctx.scale(c.sx, c.sy); ctx.translate(0, -0.42);
    drawFire(ctx, 0, 0, 1, { ...st, state: 'walk', amt: 0, hopW: 0, resp: null, punch: 0, fright: 0, squeeze: null, anger: 0, look: [0, 0], crushX: Math.min(1, k / 0.12) }, t); ctx.restore(); return; }
  const flip = st.flip ?? (st.face === 'left' ? -1 : 1); // 振り向きの途中は正面を向く（体は細い線にならない）
  const F = (x0, xf) => turnFeature(flip, x0, xf), TS = turnStep(st.turnP);
  const amt = st.amt;
  const charging = st.state === 'charge', breathing = st.state === 'breath';
  const ghost = st.state === 'ghost', warn = st.state === 'ghostWarn';
  const pu = st.punch || 0, w = 0.44 * (1 + amt * 0.85) * (1 + pu), h = 0.34 * (1 + amt * 1.0) * (1 + pu * 0.6);
  const fr = !amt && !ghost && !warn && !charging && !breathing ? (st.fright || 0) : 0; // 頭上の岩におびえる
  const FF = fireFace(st.anger ?? (charging || breathing ? 1 : 0), amt, fr); // 自走 150 回目: 怒り・膨らみ・おびえの量で表情をつなぐ
  const YW = st.state === 'wait' && !amt ? waitIdle(st.t || 0, st.blinkOff || 0).yawn : 0; // 自走 159 回目: 待つ間はのんびり伸び上がって大あくび
  const shake = charging ? Math.sin(t * 60) * 0.02 : Math.sin(t * 55) * 0.025 * fr;
  const waddle = Math.sin(st.anim * 7) * 0.06 * gaitIndiv(st.blinkOff || 0).sway * (st.hopW ?? (!amt && st.state === 'walk' ? 1 : 0)); // 12/9: 揺れも 0.12 秒でつなぐ
  ctx.translate(shake, 0); ctx.rotate(waddle * 0.5);
  { const HS = heavyStep(st.anim, (st.hopW ?? (!amt && st.state === 'walk' ? 1 : 0)) * gaitIndiv(st.blinkOff || 0).squash); if (HS.s > 0.005) { ctx.translate(0, 0.42); ctx.scale(HS.sx, HS.sy); ctx.translate(0, -0.42); } } // 自走 163 回目: 足が着くたびに足元を支点にずしんと沈む（足音と同じ時機）
  if (st.resp && !amt && (st.resp.kick > 0.01 || Math.abs(st.resp.halt) > 0.01)) { const R = st.resp; ctx.translate(0, 0.38); ctx.rotate(R.lean * 0.45 * Math.sign(flip || 1)); ctx.scale(1 / Math.sqrt(R.sy), R.sy); ctx.translate(0, -0.38); } // 12/9: 重い釜は小さめに倒れ込む
  ctx.scale(turnScale(flip), 1);
  if (YW > 0.005) { ctx.translate(0, 0.42); ctx.scale(1 / Math.sqrt(1 + 0.07 * YW), 1 + 0.07 * YW); ctx.translate(0, -0.42); }
  if (charging || breathing) { const AP = fireAttackPose(st.state, st.t || 0, st.warn ?? 0.8); ctx.translate(-AP.back, 0.42); ctx.rotate(AP.lean); ctx.scale(AP.sx, AP.sy); ctx.translate(0, -0.42); } // 自走 157 回目: 溜めで沈んで反り、吐くと伸びへ跳ね返って反動で押される（足元が支点）
  if (st.state === 'land') { const E = emergeDrop(st.t || 0), DC = st.dustRGB || [232, 206, 160]; // 自走 179 回目: 上から落ちて大きくつぶれ、地層の色の土ぼこり
    const D = E.dust >= 0 ? landDust(E.dust, 1) : null; if (D) for (const sd of [-1, 1]) for (let i = 0; i < 2; i++) { const kk = D.k * (1 - i * 0.25); ctx.fillStyle = `rgba(${DC[0]},${DC[1]},${DC[2]},${(D.a * (0.85 - i * 0.25)).toFixed(3)})`; circ(ctx, sd * (0.4 + 0.6 * kk + i * 0.12), 0.38 - 0.03 - 0.08 * kk * (1 + i), (0.06 + 0.09 * kk - i * 0.012)); ctx.fill(); }
    ctx.translate(0, 0.38 + E.dy); ctx.scale(E.sx, E.sy); ctx.translate(0, -0.38); } // 12/9: 土から出た直後の伸び縮み
  if (st.squeeze) ctx.scale(st.squeeze.sx, st.squeeze.sy); // 12/9: 膨らむと通路の壁に押されて平たくなる
  // 自走 151 回目: 前ぶれ（ghostWarn）では体を描き、足元を支点に横へ広がりながら縦につぶれて土へ沈む（以前は点線の輪郭と目だけで沈み込みが無かった）
  let BA = 1, WK = null; const WFY = 0.42;
  if (warn) { WK = sinkPose(st.sink ?? 0.5, t); ctx.save(); ctx.beginPath(); ctx.rect(-1.5, -1.5, 3, 1.5 + WFY + 0.02); ctx.clip();
    ctx.translate(WK.jit, WK.dy * 0.8); ctx.translate(0, WFY); ctx.scale(WK.sx, WK.sy); ctx.translate(0, -WFY); BA = WK.alpha * (0.75 + 0.25 * Math.sin(t * 30)); ctx.globalAlpha = BA; }
  if (ghost) {
    const ga = 0.85;
    ctx.setLineDash([0.06, 0.05]); ell(ctx, 0, 0.04, 0.44, 0.34);
    ctx.lineWidth = 0.085; ctx.strokeStyle = `rgba(26,15,10,${ga * 0.8})`; ctx.stroke();
    ctx.lineWidth = 0.04; ctx.strokeStyle = `rgba(255,200,140,${ga})`; ctx.stroke(); ctx.setLineDash([]);
    eyesF(0.7); ctx.restore(); return;
  }
  ctx.strokeStyle = PAL.ink; ctx.lineWidth = 0.035;
  // 足
  const fs = 1 - amt * 0.5;
  ctx.fillStyle = PAL.fireDark;
  // 12/9: 重い歩き。接地中の足は地面に止まり（体の速さで後ろへ）、踏みしめて平ら → かかとを上げて蹴る → 低く振り出す
  const FG = fireGait(st.anim || 0, st.spd || 0, !amt && !charging && !breathing ? (st.hopW ?? (st.state === 'walk' ? 1 : 0)) : 0, st.vspd || 0, st.gaitRate || 1);
  [-0.2, 0.18].forEach((bx, i) => { const f = FG.feet[i], ts = TS[i] * 0.07; // ts: 振り向きの踏み替え
    ell(ctx, bx * (1 + amt) + f.x, h * 0.95 + 0.04 - f.y - ts + f.sq * 0.015, 0.1 * fs * (1 + 0.15 * f.sq), 0.06 * fs * (1 - 0.3 * f.sq), -f.a); ctx.fill(); ctx.stroke(); });
  ctx.translate(0, FG.sink); // 踏みしめた瞬間に釜が沈む
  // 煙突（頭の上）。溜め中は煙が速く出る
  const cy = -h - 0.06;
  const chx = F(-0.105, 0) + 0.105; // 煙突は正面向きで頭のまん中の後ろ
  const LD = fireLid(st.anim || 0, !amt && !charging && !breathing ? (st.hopW ?? (st.state === 'walk' ? 1 : 0)) : 0); // 自走 144 回目: 踏みしめの後に煙突が傾いて揺れ戻り、ふたが遅れて跳ねる
  ctx.save(); ctx.translate(-0.105 + chx - 0.105, cy + 0.08); ctx.rotate(LD.tilt); ctx.translate(-(-0.105 + chx - 0.105), -(cy + 0.08));
  ctx.fillStyle = PAL.chimney; rrect(ctx, -0.17 + chx - 0.105, cy - 0.12, 0.13, 0.2, 0.03); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#3a2e2c'; rrect(ctx, -0.2 + chx - 0.105, cy - 0.15 - LD.lift, 0.19, 0.06, 0.02); ctx.fill(); ctx.stroke();
  ctx.restore();
  const puffRate = charging ? 6 : breathing ? 4 : amt ? 3.2 : 1.2, smode = charging || breathing ? 1 : amt ? 2 : 0; // 自走 171 回目: 溜めは噴き上がり、膨らむとぷすぷす途切れる
  const sph = st.sway ? smokePhase(st.sway, puffRate * 0.5, t) : t * puffRate * 0.5; // 速さが変わっても煙が跳ばない
  for (let i = 0; i < 3; i++) {
    const kr = sph + i / 3, k = kr % 1, PF = puffShape(k, smode, Math.floor(kr) * 3 + i); if (PF.a <= 0.01) continue;
    ctx.fillStyle = charging ? `rgba(255,200,120,${PF.a.toFixed(3)})` : `rgba(220,210,200,${PF.a.toFixed(3)})`;
    const SV = smokeVert(k, st.smokeV || 0, i); // 自走 147 回目: 上へ進むと煙は低く寝て左右に広がり、下へ進むと高く伸びる
    circ(ctx, -0.11 + chx - 0.105 - k * 0.12 + smokeOffset(k, st.smoke || 0) + SV.dx, cy - 0.18 - PF.rise + Math.abs(st.smoke || 0) * k * 0.08 + SV.dy, PF.r + Math.abs(SV.dy) * 0.12); ctx.fill(); // 12/9: 進むと後ろへたなびき、止まるとゆっくり真上へ戻る
  }
  // 胴（釜）
  const g = ctx.createRadialGradient(-w * 0.3, -h * 0.4, 0.02, 0, 0, w * 1.2);
  g.addColorStop(0, '#ffd0a0'); g.addColorStop(0.4, st.recovering && Math.floor(t * 10) % 2 ? PAL.fireFlash : PAL.fire); g.addColorStop(1, PAL.fireDark);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(-w, -h * 0.35); ctx.quadraticCurveTo(-w, -h, -w * 0.4, -h); ctx.lineTo(w * 0.4, -h); ctx.quadraticCurveTo(w, -h, w, -h * 0.35);
  ctx.quadraticCurveTo(w * 1.08, h * 0.9, 0, h); ctx.quadraticCurveTo(-w * 1.08, h * 0.9, -w, -h * 0.35); ctx.closePath();
  ctx.fill(); ctx.stroke();
  // 帯（釜のふち）
  ctx.strokeStyle = PAL.fireDark; ctx.lineWidth = 0.05;
  ctx.beginPath(); ctx.moveTo(-w * 0.95, -h * 0.25); ctx.quadraticCurveTo(0, -h * 0.05, w * 0.95, -h * 0.25); ctx.stroke();
  ctx.strokeStyle = PAL.ink; ctx.lineWidth = 0.035;
  // 腕
  ctx.fillStyle = PAL.fireDark;
  { // 12/9: 歩くと腕を振り（揺れと逆）、溜めでは腕を上げて踏ん張り、膨らむとばたつかせる
    const sw = !amt && st.state === 'walk' ? Math.sin(st.anim * 7 + 1.2) * 0.45 : 0;
    const up = charging ? -0.9 - Math.min(1, st.t * 3) * 0.3 : breathing ? -0.5 : 0;
    const fl = flail(t, amt, st.recovering, -1);
    ell(ctx, -w - 0.03, h * 0.15 + up * 0.08 - fl * 0.08, 0.07 * fs, 0.09 * fs, 0.4 + sw + up + fl * 0.6); ctx.fill(); ctx.stroke();
  }
  // 頬（溜め中は黄色く光る）
  ctx.fillStyle = charging || breathing ? PAL.ember : '#ff9a7a'; ctx.globalAlpha = BA * (charging ? 0.6 + 0.4 * Math.sin(t * 30) : 0.6);
  ell(ctx, F(w * 0.45, w * 0.42), h * 0.35, 0.08 + amt * 0.06, 0.05 + amt * 0.04); ctx.fill();
  if (Math.abs(flip) < 0.95) { ctx.globalAlpha *= 1 - Math.abs(flip); ell(ctx, F(-w * 0.2, -w * 0.42), h * 0.35, 0.08 + amt * 0.06, 0.05 + amt * 0.04); ctx.fill(); } // 正面ではもう片方の頬も見える
  ctx.globalAlpha = BA;
  eyesF(BA);
  // 口（横に広い。溜め・噴射で開いて光る）
  const open = fireMouthOpen(st.state, st.t || 0, amt, st.anger ?? (charging || breathing ? 1 : 0), fr, YW); // 自走 174 回目: 3D と同じ関数 // 自走 150 回目: 溜めの口も怒りの量で開く
  ctx.fillStyle = charging || breathing ? '#ffef9a' : '#4a1408';
  rrect(ctx, F(w * 0.6, 0) - w * 0.35, h * 0.45 - open / 2, w * 0.7, open + 0.02, 0.02); ctx.fill(); ctx.stroke();
  if (fr > 0.3) sweat(ctx, -w * 0.55, -h * 0.7, t);
  if (warn) { ctx.restore(); ctx.globalAlpha = 1; // 沈む体の上に、足元からこぼれる砂と「!」の印
    ctx.fillStyle = 'rgba(255,225,160,0.7)'; for (let i = 0; i < 6; i++) { const sa = (i / 6 + t * 1.3) % 1; circ(ctx, (i - 2.5) * 0.15, WFY - sa * 0.12, 0.035 * (1 - sa)); ctx.fill(); }
    ctx.fillStyle = '#ffd35a'; ctx.beginPath(); ctx.moveTo(0.46 * Math.sign(flip || 1), -0.62); ctx.lineTo(0.6 * Math.sign(flip || 1), -0.36); ctx.lineTo(0.32 * Math.sign(flip || 1), -0.36); ctx.closePath(); ctx.fill(); ctx.strokeStyle = PAL.ink; ctx.lineWidth = 0.025; ctx.stroke(); }
  ctx.restore();

  function eyesF(alpha) {
    ctx.globalAlpha = alpha;
    const ey = -h * 0.45;
    [F(w * 0.15, -w * 0.27), F(w * 0.62, w * 0.27)].forEach((ex, k) => {
      ctx.fillStyle = '#fff'; ell(ctx, ex, ey, 0.085 + amt * 0.04, 0.09 + amt * 0.05); ctx.fill(); ctx.strokeStyle = PAL.ink; ctx.lineWidth = 0.03; ctx.stroke();
      // 自走 156 回目: 瞳が主人公の方を追う（以前のボイランは瞳が前に固定で、プクモだけが主人公を見ていた）。顔の向きで左右を直し、白目からはみ出さない
      const LK = st.look || [0, 0], lxl = Math.max(-1, Math.min(1, LK[0] * Math.sign(flip || 1))), lyl = Math.max(-1, Math.min(1, LK[1])) * (1 - Math.min(1, fr * 3)) * (1 - Math.min(1, amt * 2));
      ctx.fillStyle = PAL.ink; circ(ctx, ex + 0.012 + 0.03 * lxl, ey + FF.py + 0.025 * lyl, FF.pupil); ctx.fill();
      // 眠たげなまぶた（溜めで持ち上がって目がすわる。おびえ・膨らみで薄れて見開く）。自走 150 回目: どれも量でつなぐ
      if (FF.lidA > 0.01) {
        ctx.fillStyle = PAL.fireDark; ctx.globalAlpha = alpha * FF.lidA;
        const lid = FF.lid + 0.05 * YW + (1 - FF.brow) * (1 - blinkOpen(t, 2 + (st.blinkOff || 0))) * 0.13 * (1 - YW); // あくびではまぶたが重く下がる // まぶたが下りてまばたき（溜めの間は瞬かない）
        ctx.beginPath(); ctx.ellipse(ex, ey - 0.09 + lid, 0.095, 0.06, 0, Math.PI, TAU); ctx.closePath(); ctx.fill(); ctx.globalAlpha = alpha;
      }
      // 怒り眉（自走 150 回目: 溜めの間に、目の上で内側が下がった太い眉が伸びながら現れる）
      if (FF.brow > 0.02) {
        const inner = k === 0 ? 1 : -1, len = 0.1 * FF.brow, by = ey - 0.13, xi = ex + inner * 0.05;
        ctx.strokeStyle = '#3a1408'; ctx.lineWidth = 0.035 * FF.brow + 0.01; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(xi, by + 0.045 * FF.brow); ctx.lineTo(xi - inner * len * 1.6, by - 0.02 * FF.brow); ctx.stroke(); ctx.lineCap = 'butt';
      }
      if (st.crushX > 0.02) { // 自走 183 回目: つぶれると目が「× ×」へ移る
        ctx.globalAlpha = alpha * st.crushX; ctx.fillStyle = PAL.fire; ell(ctx, ex, ey, 0.1, 0.11); ctx.fill();
        ctx.strokeStyle = PAL.ink; ctx.lineWidth = 0.035; ctx.lineCap = 'round'; const xs = 0.05 * st.crushX; ctx.beginPath(); ctx.moveTo(ex - xs, ey - xs); ctx.lineTo(ex + xs, ey + xs); ctx.moveTo(ex + xs, ey - xs); ctx.lineTo(ex - xs, ey + xs); ctx.stroke(); ctx.globalAlpha = alpha; }
    });
    ctx.globalAlpha = BA;
  }
}

// 冷や汗のしずく（上から下へ少しずつ流れる）
function sweat(ctx, x, y, t) {
  const k = (t * 1.6) % 1, yy = y + k * 0.1;
  ctx.save(); ctx.globalAlpha = 1 - k * 0.6; ctx.fillStyle = '#9fe0ff'; ctx.strokeStyle = PAL.ink; ctx.lineWidth = 0.025;
  ctx.beginPath(); ctx.moveTo(x, yy - 0.16); ctx.quadraticCurveTo(x + 0.085, yy - 0.03, x, yy + 0.03); ctx.quadraticCurveTo(x - 0.085, yy - 0.03, x, yy - 0.16); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.restore();
}


// ---------------- 岩 ----------------
export function drawRock(ctx, x, y, S, theme, crumble, t, pose) {
  ctx.save(); ctx.translate(x, y); ctx.scale(S, S);
  if (pose && pose.dust !== undefined && pose.dust < 1) { // 着地の土ぼこり（左右へ広がって薄れる）
    const k = pose.dust; ctx.fillStyle = `rgba(214,190,150,${0.6 * (1 - k)})`;
    for (const sd of [-1, 1]) for (let i = 0; i < 3; i++) { circ(ctx, sd * (0.3 + k * (0.35 + i * 0.18)), 0.42 - k * (0.12 + i * 0.07), 0.07 + k * 0.1 - i * 0.012); ctx.fill(); }
  }
  if (pose && !crumble) { ctx.translate(0, 0.44); ctx.scale(pose.sx, pose.sy); ctx.translate(0, -0.44); } // 底を支点に伸び縮み
  if (crumble > 0) { // 崩れる: いくつかの破片に割れて沈む（12/9: 割れ始めは元の形の岩がひびを入れて薄れながら破片に変わる。1 コマで小さな破片に跳ばない）
    const whole = Math.max(0, 1 - crumble / 0.3);
    if (whole > 0) { ctx.globalAlpha = whole; rockBody(theme, 0.44 * (1 - 0.15 * (1 - whole))); ctx.strokeStyle = PAL.ink; ctx.lineWidth = 0.03; ctx.beginPath(); ctx.moveTo(-0.3, -0.25); ctx.lineTo(0, 0.05); ctx.lineTo(0.25, -0.3); ctx.moveTo(0, 0.05); ctx.lineTo(0.05, 0.4); ctx.stroke(); }
    for (let i = 0; i < 5; i++) { // 自走 169 回目: 破片は散りながら床へ落ちて小さく跳ね、止まる（消えた後も rubble で床に残る）
      const R = rubblePiece(i, crumble, pose && pose.rubbleAge || 0); if (R.a <= 0.01) continue;
      ctx.globalAlpha = R.a; ctx.save(); ctx.translate(R.x, R.y); ctx.rotate(R.rot); rockBody(theme, R.s); ctx.restore();
    }
    ctx.globalAlpha = 1; ctx.restore(); return;
  }
  rockBody(theme, 0.44);
  ctx.restore();
  function rockBody(th, r) {
    const base = th === 'crystal' ? '#6b6f8f' : th === 'volcano' ? '#3a2f33' : '#8d8478';
    const lite = th === 'crystal' ? '#b9c3ef' : th === 'volcano' ? '#6a5a60' : '#c9c0b0';
    ctx.lineWidth = 0.035; ctx.strokeStyle = PAL.ink;
    ctx.beginPath();
    const pts = [[-1, -0.55], [-0.45, -0.95], [0.4, -0.9], [0.95, -0.4], [1, 0.45], [0.55, 0.92], [-0.5, 0.95], [-0.98, 0.4]];
    pts.forEach(([px, py], i) => (i ? ctx.lineTo(px * r, py * r) : ctx.moveTo(px * r, py * r)));
    ctx.closePath();
    const g = ctx.createLinearGradient(-r, -r, r, r); g.addColorStop(0, lite); g.addColorStop(1, base);
    ctx.fillStyle = g; ctx.fill(); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.35)'; ell(ctx, -r * 0.35, -r * 0.45, r * 0.3, r * 0.15, -0.5); ctx.fill();
    if (th === 'crystal') { ctx.fillStyle = '#9ff4ff'; ctx.beginPath(); ctx.moveTo(r * 0.1, r * 0.1); ctx.lineTo(r * 0.35, -r * 0.35); ctx.lineTo(r * 0.55, r * 0.2); ctx.lineTo(r * 0.3, r * 0.5); ctx.closePath(); ctx.fill(); ctx.stroke(); }
    if (th === 'volcano') { ctx.strokeStyle = `rgba(255,${140 + 60 * Math.sin(t * 3)},60,0.9)`; ctx.lineWidth = 0.03; ctx.beginPath(); ctx.moveTo(-r * 0.5, r * 0.1); ctx.lineTo(-r * 0.1, r * 0.25); ctx.lineTo(r * 0.2, -r * 0.05); ctx.lineTo(r * 0.5, r * 0.3); ctx.stroke(); }
    if (th === 'soil') { ctx.strokeStyle = 'rgba(40,30,20,0.5)'; ctx.lineWidth = 0.025; ctx.beginPath(); ctx.moveTo(r * 0.2, -r * 0.6); ctx.lineTo(r * 0.05, -r * 0.1); ctx.lineTo(r * 0.4, r * 0.2); ctx.stroke(); }
  }
}

// ---------------- 炎 ----------------
export function drawFlame(ctx, x, y, dir, reach, S, t) {
  if (reach <= 0.05) return;
  ctx.save(); ctx.translate(x + dir * S * 0.42, y + S * 0.1); ctx.scale(dir * S, S);
  const L = reach;
  const layers = [['rgba(255,90,30,0.9)', 0.3], ['rgba(255,170,40,0.95)', 0.21], ['rgba(255,245,180,1)', 0.1]];
  for (const [col, w] of layers) {
    ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(0, -w * 0.4);
    const n = 10;
    for (let i = 1; i <= n; i++) { const k = i / n; ctx.lineTo(k * L, -w * (0.4 + k * 0.8) - Math.sin(t * 40 + k * 9) * 0.04); }
    ctx.quadraticCurveTo(L + 0.2, 0, L, w * 1.2);
    for (let i = n; i >= 1; i--) { const k = i / n; ctx.lineTo(k * L, w * (0.4 + k * 0.8) + Math.sin(t * 37 + k * 7) * 0.04); }
    ctx.lineTo(0, w * 0.4); ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}
