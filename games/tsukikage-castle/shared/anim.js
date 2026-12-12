import { ENEMIES, PLAYER } from './config.js';
// 見た目の物（破片・土くれ・水しぶき・マント）が落ちる重力（2026-12-12）: 騎士と同じ世界の重力にそろえる。以前は破片 18・マント 16 で騎士（24）よりゆっくり落ち、
// 体の大きさ・速さの見え方（大きさ速さ）が物ごとにずれていた。光の粒・魂・煙は浮くので別
export const WORLD_G = PLAYER.gravity;
// 月影の魔城 — 動きの計算（2D と 3D で同じ骨格・同じポーズを使う）
// 角度はラジアン。脚・腕は「真下 = 0、向いている方向（前）へ振ると +」。胴の傾きは前傾が +。
// 骨の長さ（u）: 腿 0.36・すね 0.36・足 0.06（腰の高さ 0.78）・胴 0.5・頭 0.36 → 立ち姿 1.64u（当たり判定 1.62）
export const BONES = { thigh: 0.36, shin: 0.36, foot: 0.06, torso: 0.5, head: 0.36, upper: 0.3, fore: 0.28, hipW: 0.12, shW: 0.17 };
const RUN_A = 0.767;                                         // 腿の振り幅
export const STRIDE = 4 * (BONES.thigh + BONES.shin) * Math.sin(RUN_A); // 1 周期で進む距離（足が地面を滑らない歩幅）
const lerp = (a, b, t) => a + (b - a) * t;
const ease = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

// 投げの見た目の長さ（秒）。core の throwT もこの値で始まる（発射は押した瞬間。絵だけが続く）
export const THROW_T = 0.22;
// [経過秒, 前の腕の肩, 前の腕の肘, 後ろの腕の肩, 前傾, 縦の伸び]
export const THROW_KEYS = [
  [0.00, 2.6, -1.6, 0.5, 0.16, 0.00],
  [0.03, 3.0, -2.0, 0.75, 0.22, -0.03], // 溜め: 振りかぶって沈む
  [0.07, 1.5, -0.02, -0.65, -0.12, 0.04], // 振り抜き: 腕が前へ伸び切り、体が前へ行き過ぎて伸びる
  [0.12, 1.2, -0.15, -0.4, -0.05, 0.01],  // 余韻: 戻り始め
  [THROW_T, 0.9, -0.3, -0.2, 0, 0],
];
// 投げの体重移動（立ち投げの腰の前後 u。+ が前）: 溜めで後ろの足へ乗り、振り抜きで前の足へ移って少し行き過ぎ、余韻で戻る
export const THROW_TWIST = [[0.00, 0], [0.03, -0.32], [0.07, 0.38], [0.12, 0.24], [0.3, 0]]; // 投げの肩のひねり（[経過秒, rad]: 溜めで投げる腕の肩を後ろへ引き、振り抜きで前へ回す）
export const PELVIS_K = 0.35, IDLE_TWIST = 0.07; // 走りの骨盤は肩と逆へ（3D だけ。2D の横から見た腰の幅は変わらない）・待機の重心の移しに合わせた肩のひねり
export const THROW_COM = [[0.00, -0.04], [0.03, -0.13], [0.07, 0.09], [0.12, 0.06], [THROW_T, 0]];
// キーの間は区間ごとの緩急で補間（溜めは加速、振り抜きは減速、余韻はなめらか）
export function throwPose(t) {
  const K = THROW_KEYS;
  let i = 0; while (i < K.length - 2 && t > K[i + 1][0]) i++;
  const a = K[i], b = K[i + 1], u = Math.min(1, Math.max(0, (t - a[0]) / (b[0] - a[0])));
  const e = i === 0 ? u * u : i === 1 ? 1 - (1 - u) * (1 - u) * (1 - u) : ease(u);
  return [1, 2, 3, 4, 5].map((j) => lerp(a[j], b[j], e));
}

// キーポーズの表を時刻 u で補間（区間ごとに smoothstep で緩急）。keys: [[時刻, ...値]]
function keyed(keys, u) {
  if (u <= keys[0][0]) return keys[0].slice(1);
  for (let i = 1; i < keys.length; i++) if (u <= keys[i][0]) { const a = keys[i - 1], b = keys[i], e = ease((u - a[0]) / (b[0] - a[0])); return a.slice(1).map((v, j) => lerp(v, b[j + 1], e)); }
  return keys[keys.length - 1].slice(1);
}
// 走り（半周期）: [時刻, 前脚の腿, 前脚の膝, 後脚の腿, 後脚の膝, 腕の振り, 上下, 前傾]
export const RUN_KEYS = [
  [0.00, RUN_A, 0.10, -RUN_A, 0.35, -0.6, 0.00, 0.12],   // 接地: 前の足を伸ばして着く
  [0.25, 0.30, 0.55, -0.30, 1.25, -0.3, -0.06, 0.17],   // 沈み込み: 体重を受けて膝が曲がる
  [0.50, -0.10, 0.20, 0.30, 1.60, 0.05, -0.01, 0.14],   // すれ違い: 後ろの脚を高くたたんで前へ
  [0.75, -0.50, 0.25, 0.62, 0.90, 0.45, 0.05, 0.10],    // 蹴り出し: 体が一番高い
  [1.00, -RUN_A, 0.35, RUN_A, 0.10, 0.6, 0.00, 0.12],   // 次の接地（左右が入れ替わる）
];
// 足が床に着くのは半歩の 0.16 のところ（「接地」のキーは足を前へ伸ばしたところで、まだ浮いている）。ここから PLANT_END まで足を床に止める。足音・土煙はここで出す
export const STEP_U = 0.16;
export const stepIndex = (walkPhase) => Math.floor(walkPhase / (STRIDE / 2) - STEP_U);
// 走りの腰の上下（u）。接地のまん中（半歩の 0.37）で一番低く、宙に浮いたまん中（0.87）で一番高い。幅 0.077u（約 8cm。人の駆け足の重心の上下 6〜9cm）
// 走りの体の上下（2026-12-12 に見直し）: いちばん低いのは接地のまん中（(STEP_U+PLANT_END)/2 ≈ 0.47 の手前 0.45）、宙の間の腰の加速度の平均は
// 世界の重力 WORLD_G（24u/s²）の約 9 割（以前は 0.37・0.0385 で、宙の間が重力の 6 割しか落ちずふわっと浮いて見えた）
export const RUN_BOB = 0.045, RUN_BOB_LOW = 0.45;
export const runBob = (v) => -RUN_BOB * Math.cos(2 * Math.PI * (v - RUN_BOB_LOW));
export const runKey = (u) => keyed(RUN_KEYS, u);
// 走りの肩のひねり（rad / 腕の振りの差 1rad あたり）。腕を 0.6rad 振ると 0.21rad（12°、人の駆け足の胸郭の回旋 10〜15°）。SH_X は肩の左右の半幅を横から見たときの前後のずれ
export const TWIST = 0.35, SH_X = 0.15;
// 梯子（1 周期 = climbPhase 2）: [位置, 前腕の肩, 後腕の肩, 前脚腿, 膝, 後脚腿, 膝, 上下]
// 伸ばす（片腕を上の段へ・反対の脚を上げる）→ 引き上げる（体が持ち上がり、上げた脚で段を踏む）→ 左右を入れ替え
const H0_ = BONES.thigh + BONES.shin + BONES.foot;
export const CLIMB_KEYS = [
  [0.00, 3.10, 2.00, 0.95, 1.05, 0.30, 0.05, -0.035], // 伸ばす（前の腕が上・前の脚を上げる）
  [0.25, 2.70, 2.35, 0.55, 0.40, 0.45, 0.30, 0.035],  // 引き上げる（体が高い・脚で踏む）
  [0.50, 2.00, 3.10, 0.30, 0.05, 0.95, 1.05, -0.035], // 伸ばす（後ろの腕が上・後ろの脚を上げる）
  [0.75, 2.35, 2.70, 0.45, 0.30, 0.55, 0.40, 0.035],  // 引き上げる
  [1.00, 3.10, 2.00, 0.95, 1.05, 0.30, 0.05, -0.035],
];
export const climbKey = (u) => keyed(CLIMB_KEYS, u);
// しゃがみの移り: [秒, 腰の高さ, 前脚腿, 膝, 後脚腿, 膝, 前傾, 縦の伸び]。入る時は少し沈み過ぎてから戻る
export const CROUCH_KEYS = [
  [0.00, H0_ - 0.06, 0.6, 0.9, 0.2, 0.8, 0.15, 0.97],
  [0.05, 0.36, 1.6, 2.5, 0.65, 2.4, 0.42, 0.93], // 沈み過ぎ（膝を深く・前へかがむ）
  [0.11, 0.42, 1.45, 2.3, 0.55, 2.2, 0.35, 1.0],  // 落ち着く
];
export const crouchKey = (t) => keyed(CROUCH_KEYS, t);
let CROUCH_HIPX = 0; // 落ち着いたしゃがみの hipX（立ち上がりの補間の始まり。下で crouchBalance から決める）
// やられ: [秒, dead, 前傾, 腰の高さ, 前脚腿, 膝, 後脚腿, 膝, 前腕, 後腕, 頭]
const H0 = BONES.thigh + BONES.shin + BONES.foot;
export const DEAD_KEYS = [
  [0.00, 0.0, 0.00, H0, 0.1, 0.1, -0.1, 0.1, 0.4, -0.3, 0.0],
  [0.10, 0.2, -0.55, H0 - 0.02, 0.5, 0.3, -0.2, 0.2, 2.2, 1.6, -0.5],   // のけぞる（腕が跳ね上がる）
  [0.30, 0.5, -0.35, 0.55, 0.9, 1.4, 0.3, 1.6, 1.0, -0.8, 0.2],         // 膝が折れてよろける
  [0.55, 0.95, -1.5, 0.16, 1.5, 0.2, 1.3, 0.3, 2.6, 2.2, -0.7],         // 仰向けに倒れる
  [0.65, 0.98, -1.38, 0.22, 1.6, 0.4, 1.4, 0.4, 2.4, 2.0, -0.55],       // 小さく弾む
  [0.80, 1.0, -1.45, 0.18, 1.5, 0.2, 1.4, 0.3, 2.6, 2.2, -0.6],
];
export const deadKey = (t) => keyed(DEAD_KEYS, t);
// 落ちる・沈むやられ（穴・溶岩・水）: 打たれて倒れる形ではなく、体は立ったまま core が少しずつ沈め、腕と脚でもがく。
// 穴＝落ちながら両腕を上へ振り回し脚をばたつかせる、溶岩＝熱さに跳ね上がるように腕を突き上げて速く暴れ体を反らす、水＝腕を上へ伸ばしてゆっくり水をかく。
// f＝もがく速さ（Hz）、arm＝腕の高さ、sw＝振りの幅、lean＝前傾（− で反る）、head＝頭（− で見上げる）、leg＝脚のばたつき、cape＝マントのあおり、jolt＝最初の跳ね上がり（溶岩）
export const SINK = {
  pit: { f: 3.2, arm: 2.5, sw: 0.55, lean: -0.15, head: -0.45, leg: 0.7, cape: 2.2, jolt: 0 },
  lava: { f: 5.5, arm: 2.9, sw: 0.6, lean: -0.38, head: -0.6, leg: 0.9, cape: 1.4, jolt: 0.6 },
  water: { f: 1.6, arm: 2.6, sw: 0.75, lean: 0.12, head: -0.5, leg: 0.35, cape: 0.6, jolt: 0 },
};
function sinkPose(P, k, t) {
  const inK = ease(Math.min(1, t / 0.12)), w = 2 * Math.PI * k.f * t, s = Math.sin(w), c = Math.sin(w + 1.7), j = k.jolt * Math.max(0, 1 - t / 0.25);
  P.dead = Math.max(0.001, Math.min(1, (t - 0.45) / 0.5)); // 魂は沈みきる頃に昇る（0 にしないのは補間を最初の 1 コマだけ飛ばすため）
  P.hipY = H0 - 0.02 + 0.04 * j; P.lean = (k.lean - 0.2 * j) * inK; P.head = (k.head - 0.15 * j) * inK; P.cape = k.cape;
  P.armF = [lerp(0.4, k.arm + k.sw * s + 0.3 * j, inK), lerp(-0.2, -0.25 - 0.35 * (0.5 + 0.5 * s), inK)];
  P.armB = [lerp(-0.3, k.arm - k.sw * c + 0.2 * j, inK), lerp(-0.2, -0.25 - 0.35 * (0.5 + 0.5 * c), inK)];
  P.legF = [lerp(0.1, 0.15 + k.leg * (0.5 + 0.5 * s), inK), lerp(0.1, 0.2 + 1.1 * k.leg * (0.5 + 0.5 * s), inK)];
  P.legB = [lerp(-0.1, -0.15 + k.leg * (0.5 + 0.5 * c) * 0.6, inK), lerp(0.1, 0.2 + 1.1 * k.leg * (0.5 + 0.5 * c), inK)];
  P.sink = 1;
}
// 後ろから打たれたとき: 背中を押されてつんのめり（腕は後ろへ）→ 膝をつき手を前へ → うつ伏せに倒れて小さく弾む
export const DEAD_KEYS_BACK = [
  [0.00, 0.0, 0.00, H0, 0.1, 0.1, -0.1, 0.1, 0.4, -0.3, 0.0],
  [0.10, 0.2, 0.45, H0 - 0.02, -0.3, 0.4, -0.7, 0.9, -1.4, -1.8, 0.4],
  [0.30, 0.5, 0.75, 0.5, 1.0, 1.7, -0.2, 1.2, 1.0, 0.6, 0.2],
  [0.55, 0.95, 1.5, 0.16, -1.4, 0.2, -1.3, 0.4, 2.6, 2.3, -0.6],
  [0.65, 0.98, 1.38, 0.22, -1.5, 0.4, -1.4, 0.5, 2.4, 2.1, -0.5],
  [0.80, 1.0, 1.45, 0.18, -1.4, 0.2, -1.3, 0.3, 2.6, 2.2, -0.55],
];
export const deadKeyBack = (t) => keyed(DEAD_KEYS_BACK, t);

// 走りの接地中の足を床に止める（2 本の骨の逆運動学）。半歩の STEP_U で床に着いた足は、体が進んだぶんだけ後ろへ下がる位置に置き、
// 腰の高さ・沈み込みはキーポーズのまま、腿と膝の角度だけを解き直す。届かないところ（蹴り出しの終わり）は脚を伸ばしたまま離す。
// 接地の始まりの 0.02・終わりの 0.06 はキーポーズと混ぜて、角度が飛ばないようにする
export const PLANT_END = 0.78; // 0.74→0.78（2026-12-12）: 蹴り出しの最後までつま先を残す // 0.62→0.74（2026-12-11）: 蹴り出しでかかとを上げる間もつま先を床に残し、止まっている接地を 1 周期の 17%→23%（0.085→0.117 秒）に
function legEnd(hx, hy, a) { const kx = hx + Math.sin(a[0]) * BONES.thigh, ky = hy - Math.cos(a[0]) * BONES.thigh, b = a[0] - a[1]; return [kx + Math.sin(b) * BONES.shin, ky - Math.cos(b) * BONES.shin]; }
// 腰 (hx, hy) から足首 (tx, ty) へ届く腿と膝の角度（2 本の骨の逆運動学。膝は前へ曲がる。届かなければ伸ばしきる）
function ikLeg(hx, hy, tx, ty) {
  const L1 = BONES.thigh, L2 = BONES.shin, dx = tx - hx, dy = hy - ty, d = Math.min(L1 + L2 - 1e-4, Math.hypot(dx, dy));
  const knee = Math.PI - Math.acos(Math.max(-1, Math.min(1, (L1 * L1 + L2 * L2 - d * d) / (2 * L1 * L2))));
  const thigh = Math.atan2(dx, dy) + Math.acos(Math.max(-1, Math.min(1, (L1 * L1 + d * d - L2 * L2) / (2 * L1 * d))));
  return [thigh, knee];
}
const TOE = 0.2;
// 母指球（足首から前へ BALL）。かかとを上げても足の指は床に平らに残り、足は母指球で折れる（描画だけ。つま先の先端の位置は TOE で決めたまま）
export const BALL = 0.12;
// 足首角 ank（+ でつま先が下）と折れの重み flex（0〜1）から、後ろの板（足首〜母指球）の角度 rear・長さ len と前の板（母指球〜つま先）の角度 fore
export function footFlex(ank, flex) {
  if (!(ank > 0) || !(flex > 0)) return { rear: ank, len: BALL, fore: ank };
  const k = Math.min(1, flex), dx = TOE * Math.cos(ank) - (TOE - BALL), dy = TOE * Math.sin(ank); // つま先の先端は床の同じ所、前の板は平ら → 母指球はつま先から (TOE − BALL) 後ろの床
  return { rear: lerp(ank, Math.atan2(dy, dx), k), len: lerp(BALL, Math.hypot(dx, dy), k), fore: lerp(ank, 0, k) };
}
const IDLE_FX = [legEnd(0.04, BONES.thigh + BONES.shin + BONES.foot, [0.08, 0.05])[0], legEnd(-0.04, BONES.thigh + BONES.shin + BONES.foot, [-0.08, 0.05])[0]]; // 待機の足首の前後位置 // 足首からつま先まで（かかとを上げるときはつま先を支点にする）
// しゃがみの釣り合い: 足首は待機と同じ床の位置（IDLE_FX）に置いたまま、腰を後ろへ引いて（hipX）体の重心（人の部位の重さ）を両足のまん中に載せる。
// 前へかがむぶん腰が後ろへ出る（人のしゃがみと同じ）。脚は腰の位置から足首へ 2 本の骨の逆運動学で解く
export const SEG_MASS = { head: 0.081, trunk: 0.497, thigh: 0.1, shin: 0.0465, foot: 0.0145, upper: 0.028, fore: 0.022 };
export function bodyCom(J) {
  const m2 = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], M = SEG_MASS, S = [[M.head, J.head], [M.trunk, m2(J.hip, J.neck)]];
  for (const L of [J.legF, J.legB]) S.push([M.thigh, m2(J.hip, L[0])], [M.shin, m2(L[0], L[1])], [M.foot, L[1]]);
  for (const [A, sh] of [[J.armF, J.shF || J.sh], [J.armB, J.shB || J.sh]]) S.push([M.upper, m2(sh, A[0])], [M.fore, m2(A[0], A[1])]);
  let m = 0, x = 0, y = 0; for (const [w, q] of S) { m += w; x += w * q[0]; y += w * q[1]; } return [x / m, y / m];
}
function crouchBalance(P, heel = 0) {
  const want = (IDLE_FX[0] + IDLE_FX[1]) / 2, hy = () => P.hipY + P.bob;
  const legs = () => { P.legF = ikLeg(P.hipX + 0.04, hy(), IDLE_FX[0], BONES.foot); P.legB = ikLeg(P.hipX - 0.04, hy(), IDLE_FX[1], BONES.foot); heelUp(P, 'legB', heel); }; // しゃがみは後ろの足のかかとを上げて母指球に乗る
  P.hipX = 0; legs();
  for (let i = 0; i < 4; i++) { const c = bodyCom(knightJoints(P, 1))[0]; P.hipX -= (c - want) / 0.8; legs(); } // 腰を引くと重心は約 0.8 倍動く
}
// 立ち位置の足のかかとを r（rad）だけ上げる: つま先（足首の前 TOE）は床の同じ所に残し、足首を持ち上げて脚を解き直す（体重が前の足へ移ったときの後ろの足）
export const HEEL = { throwK: 7, throwMax: 0.55, brave: 0.4, crouch: 0.55 };
function heelUp(P, key, r) {
  if (!(r > 0)) return;
  const k = key === 'legF' ? 0 : 1, hx = (P.hipX || 0) + (k ? -0.04 : 0.04);
  P[key] = ikLeg(hx, P.hipY + P.bob, IDLE_FX[k] + TOE * (1 - Math.cos(r)), BONES.foot + TOE * Math.sin(r)); P[k ? 'ankB' : 'ankF'] = r; P[k ? 'flexB' : 'flexF'] = 1;
}
function plantRun(P, half, v, ank = 0) {
  if (v < STEP_U || v > PLANT_END) return;
  const key = half ? 'legB' : 'legF', hx = half ? -0.04 : 0.04, hy = P.hipY + P.bob;
  // 床に着いた瞬間の足の前後位置（キーポーズの値）
  const k0 = runKey(STEP_U), a0 = [k0[0], k0[1]], x0 = legEnd(hx, BONES.thigh + BONES.shin + BONES.foot + runBob(STEP_U), a0)[0];
  const lift = Math.max(0, ank); // かかとが上がるぶん足首を持ち上げ、つま先の位置は床に残す
  const tx = x0 - (v - STEP_U) * STRIDE / 2 + TOE * (1 - Math.cos(lift)), ty = BONES.foot + TOE * Math.sin(lift); // 体が進んだぶん後ろへ（半歩 = STRIDE/2）
  const [thigh, knee] = ikLeg(hx, hy, tx, ty);
  const w = ease(Math.min((v - STEP_U) / 0.02, (PLANT_END - v) / 0.06, 1)), a = P[key];
  P[key] = [lerp(a[0], thigh, w), lerp(a[1], knee, w)];
  // 脚が届かず足首が持ち上がりきらないところでは、足首の高さに合わせてかかとの角度を決め、つま先を床から下へ入れない
  if (lift > 0) { const ay = legEnd(hx, hy, P[key])[1], need = Math.asin(Math.max(0, Math.min(1, (ay - BONES.foot) / TOE))), k2 = half ? 'ankB' : 'ankF'; P[k2] = lerp(P[k2], Math.min(P[k2], need), w); P[half ? 'flexB' : 'flexF'] = w; } // 蹴り出しも母指球で折る
}
// 壁を押す（走っている向きの壁に当たって進めない間。core の p.pushK が 0→1 に寄る）: 体を前へ倒し、両手の平を壁（体の中心から 0.31u）に当て、
// 前の足は腰の下で曲げ、後ろの足はかかとを上げて伸ばして踏ん張る。両手・両足は逆運動学で壁と床に置き、力むように小さく揺らす
export const PUSH = { wall: 0.34, lean: 0.3, bob: -0.08, footF: 0.02, footB: -0.34 };
function ikArm(sx, sy, tx, ty) {
  const L1 = BONES.upper, L2 = BONES.fore, dx = tx - sx, dy = sy - ty, d = Math.max(Math.abs(L1 - L2) + 1e-3, Math.min(L1 + L2 - 1e-4, Math.hypot(dx, dy)));
  const bend = Math.PI - Math.acos(Math.max(-1, Math.min(1, (L1 * L1 + L2 * L2 - d * d) / (2 * L1 * L2))));
  const up = Math.atan2(dx, dy) - Math.acos(Math.max(-1, Math.min(1, (L1 * L1 + d * d - L2 * L2) / (2 * L1 * d)))); // 肘は下へ
  return [up, -bend];
}
function pushPose(P, k, time) {
  const strain = Math.sin(time * 8), T = { lean: PUSH.lean + 0.02 * strain, bob: PUSH.bob + 0.006 * strain };
  P.lean = lerp(P.lean, T.lean, k); P.bob = lerp(P.bob, T.bob, k); P.twist = lerp(P.twist || 0, 0, k); P.head = lerp(P.head, -0.1, k); P.cape = lerp(P.cape, 0.35, k); P.squash = lerp(P.squash, 1, k);
  const hy = P.hipY + P.bob, nx = Math.sin(P.lean) * BONES.torso, ny = hy + Math.cos(P.lean) * BONES.torso * P.squash, sx = 0.9 * nx, sy = lerp(hy, ny, 0.9);
  const aF = ikArm(sx + 0.05, sy, PUSH.wall, sy - 0.02), aB = ikArm(sx - 0.05, sy, PUSH.wall, sy + 0.09);
  P.armF = [lerp(P.armF[0], aF[0], k), lerp(P.armF[1], aF[1], k)]; P.armB = [lerp(P.armB[0], aB[0], k), lerp(P.armB[1], aB[1], k)];
  // 足は床を滑らせず、1 歩ずつ（前の足 → 後ろの足）持ち上げて踏ん張る位置へ置き直す
  for (const [key, hx, fx, kk] of [['legF', 0.04, PUSH.footF, ease(Math.min(1, k * 2))], ['legB', -0.04, PUSH.footB, ease(Math.max(0, k * 2 - 1))]]) {
    const a = legEnd(hx, hy, P[key]), far = Math.abs(a[0] - fx) > 0.02 ? 1 : 0;
    P[key] = ikLeg(hx, hy, lerp(a[0], fx, kk), lerp(a[1], BONES.foot, kk) + far * 0.07 * Math.sin(Math.PI * kk));
  }
  P.ankF = lerp(P.ankF, 0, k); P.ankB = lerp(P.ankB, 0.6, k); P.push = k; P.runK = lerp(P.runK, 0.4, k);
}
// 走りながらの切り返し（core の p.revT が REV_T→0）: 慣性で前の向きへ流れる体を、後ろ（＝前の向き）の床に突っ張った脚で受け止めて蹴り返す。
// core が切り返しの瞬間に脚の周期を REV_U（後ろの脚が体の 0.12u 後ろで床に着いている所）へ合わせるので、蹴る足は走りの逆運動学のまま床に止まり、
// 体が進むと伸びきって離れる。ここでは前の膝を高く引き上げ、腰を落として体を新しい向きへ倒し、腕を脚と逆に振る（蹴る足は腰が下がっても床に残す）
export const REV_T = 0.13, REV_U = 0.69;
export const REV = { lean: 0.5, bob: -0.08, knee: [0.17, 0.16], armF: -1.0, armB: 1.1, head: 0.12, cape: 0.15 };
function revPose(P, p) {
  const k = ease(Math.min(1, p.revT / REV_T)), fB = legEnd(-0.04, P.hipY + P.bob, P.legB), onFloor = fB[1] < BONES.foot + 0.01;
  P.lean = lerp(P.lean, REV.lean, k); P.bob = lerp(P.bob, REV.bob, k); P.head = lerp(P.head, REV.head, k); P.cape = lerp(P.cape, REV.cape, k);
  const hy = P.hipY + P.bob;
  if (onFloor) P.legB = ikLeg(-0.04, hy, fB[0], fB[1]);                                  // 腰を落としても蹴る足は床の同じ所
  const lF = ikLeg(0.04, hy, REV.knee[0], BONES.foot + REV.knee[1]);
  P.legF = [lerp(P.legF[0], lF[0], k), lerp(P.legF[1], lF[1], k)]; P.ankF = lerp(P.ankF, -0.2, k);
  P.armF = [lerp(P.armF[0], REV.armF, k), lerp(P.armF[1], -0.5, k)]; P.armB = [lerp(P.armB[0], REV.armB, k), lerp(P.armB[1], -0.9, k)];
  P.rev = k;
}
export const AIR_ANK = { upF: 0.35, upB: 0.5, fallF: [0.3, -0.15], fallB: [0.4, -0.05] };
// 踏み切りの蹴りの強さ（1→0）。地面から跳んだ（前の状態が走り・待機・しゃがみ）ときだけ、跳んでから 0.12 秒は 1、続く 0.15 秒で 0 へ
// 着地の準備: 落ちる間、床に着くまでの時間（床までの高さ ÷ 落ちる速さ）が REACH.t 秒を切ると、膝を抱えた形から脚を床へ伸ばし
// （前の脚は少し前・後ろの脚はほぼ真下）、つま先を上げてかかとから受ける形へ寄せる。床に着く瞬間に伸びきり、そこから着地の沈みを膝で受ける。
// 高さでなく時間で決めるので、普通のジャンプでも高い所からでも同じ 8 コマほど前から準備に入る
export const REACH = { t: 0.13, legF: [0.28, 0.3], legB: [-0.12, 0.2], ankF: -0.2, ankB: -0.1, arm: 0.35 }; // 足首は宙の落ちる形（AIR_ANK.fall の速い側）よりさらにつま先を上げる
export function reachK(p) {
  const vy = p.vy || 0; if (vy >= -1 || !(p.state === 'fall' || p.state === 'jump')) return 0;
  const tc = (p.floorD ?? 9) / -vy; return tc >= REACH.t ? 0 : ease(1 - tc / REACH.t);
}
export const JUMP_KICK = { legB: [-0.32, 0.04], legF: [1.25, 1.6], armF: [2.4, -0.25], armB: [1.7, -0.35], ankB: 0.95, lean: 0.12, cape: 0.7 };
export const KICK_ARM_IN = 0.05;
// 喜怒（兜でも体で見せる）: 拾った瞬間の喜び（JOY_T 秒、前の腕を突き上げて 2 回弾ませる）と、ボス戦の待機の構え（core の p.braveK）
export const JOY_T = 0.9, GRAB = { reach: 0.1, hold: 0.22, back: 0.1, lean: 0.5, dip: 0.2 };
// 哀: 復活の直後（core の sadT）。兜でも体の形で分かるよう、肩を落として前へうなだれ、頭を垂れ、腕をだらりと下げ、腰を少し落とす
export const SAD = { t: 1.8, in: 0.3, out: 0.6, lean: 0.3, head: 0.42, sink: 0.05, armF: [0.12, -0.05], armB: [-0.02, -0.05] };
export function sadK(p) { const s = p.sadT || 0; if (!(s > 0)) return 0; return ease(Math.min(1, (SAD.t - s) / SAD.in, s / SAD.out)); }
export const JOY_ARM = [2.95, -0.75], BRAVE = { lean: 0.12, sink: 0.05, head: 0.1, armF: [0.95, -1.4], armB: [0.6, -1.5] };
// 拾う→掲げる: 最初の 0.1 秒で前の手を拾った物（core の p.joyDx・joyDy、足元から）へ伸ばして 0.22 秒までつかみ、続く 0.12 秒で頭の上へ掲げる
// 拾った物を手に見せる（core の p.joyItem）: 拾った瞬間の場所（足元から前 joyDx・上 joyDy − 0.35）から GRAB.reach 秒で前の手へ寄せながら HELD.scale へ縮め、
// 掲げる間は手に持ち、最後の HELD.out 秒で縮んで消える（受け取った）。返り値 e＝手へ寄った割合、s＝大きさ、ox・oy＝拾った瞬間の場所（体の向きの前が +）
export const HELD = { scale: 0.5, out: 0.18, c: 0.3 };
export function heldItem(p) {
  if (!(p.joyT > 0) || !p.joyItem) return null;
  const u = JOY_T - p.joyT, e = ease(Math.min(1, u / GRAB.reach));
  return { item: p.joyItem, e, s: lerp(1, HELD.scale, e) * Math.min(1, p.joyT / HELD.out), ox: p.joyDx ?? 0.25, oy: (p.joyDy ?? 0.45) - 0.35 };
}
export const grabK = (t) => { const u = JOY_T - t; return u < GRAB.reach ? ease(u / GRAB.reach) : u < GRAB.hold ? 1 : Math.max(0, 1 - ease((u - GRAB.hold) / GRAB.back)); };
export const joyK = (t) => { const u = JOY_T - t; return u < GRAB.hold ? 0 : u < GRAB.hold + 0.12 ? ease((u - GRAB.hold) / 0.12) : t < 0.2 ? ease(t / 0.2) : 1; };
// 素顔の絵の表情（喜び→笑顔、構え→気合の顔）。兜の光の色は MOOD_EYE
export const FACE_MOOD = { joy: 'win', brave: 'effort', sad: 'worried' };
export const MOOD_EYE = { win: '#ffe68c', joy: '#ffe68c', effort: '#ffffff', brave: '#ffa060', hurt: '#3a6a8a', sad: '#5a88b0', calm: '#8cd8ff', worried: '#8cd8ff', panic: '#8cd8ff' };
export function jumpKick(p) {
  if (p.state !== 'jump' || !(p.prev === 'run' || p.prev === 'idle' || p.prev === 'crouch')) return 0;
  const t = p.st ?? 1; return t < 0.12 ? 1 : t < 0.27 ? 1 - ease((t - 0.12) / 0.15) : 0;
}
// まばたき（0 開く〜1 閉じる）。1 秒ごとに 28% の確率で 0.13 秒閉じる（間隔は平均 3.6 秒で不規則。人のまばたきは 2〜10 秒に 1 回）
export function blinkK(time, seed = 0) {
  const n = Math.floor(time), f = time - n, h = ((Math.sin(n * 12.9898 + seed * 78.233) * 43758.5453) % 1 + 1) % 1;
  if (h >= 0.28) return 0;
  const d = f - ((h * 7.13) % 1) * 0.8; return d >= 0 && d < 0.13 ? 1 - Math.abs(d - 0.065) / 0.065 : 0;
}
// 待機の揺らぎ（どれも time だけで決まる＝決定的）。
// br: 呼吸（周期 2.4〜3.4 秒で揺らぐ）、deep: ときどきの深い息（1〜1.7 倍）、
// look: 見回し（4.5 秒の区切りごとに 45% で、区切りの中のばらばらの時刻に 1.1〜1.9 秒、上か下へ 0.25〜0.45）、shift: 重心を前後の脚へ移す（−1〜1、ゆっくり）
const hash01 = (n, s) => ((Math.sin(n * 12.9898 + s * 78.233) * 43758.5453) % 1 + 1) % 1;
export function idleMotion(time) {
  const br = Math.sin(time * 2.2 + 0.9 * Math.sin(time * 0.37) + 0.5 * Math.sin(time * 0.11 + 2));
  const deep = 1 + 0.7 * Math.pow(Math.max(0, Math.sin(time * 0.23 + 1)), 6);
  const n = Math.floor(time / 4.5), f = time - n * 4.5; let look = 0;
  if (hash01(n, 3) < 0.45) {
    const t0 = hash01(n, 5) * 2.2, d = 1.1 + 0.8 * hash01(n, 7), a = (hash01(n, 9) < 0.55 ? -1 : 1) * (0.25 + 0.2 * hash01(n, 11)), u = f - t0;
    if (u > 0 && u < d) look = a * ease(Math.min(1, u / 0.25, (d - u) / 0.3));
  }
  const shift = Math.sin(time * 0.17 + 0.6 * Math.sin(time * 0.05));
  return { br, deep, look, shift };
}
// 手持ち無沙汰の仕草（待機が FIDGET.wait 秒続いた後、FIDGET.every 秒の区切りごとに 1 つ）: 'cape' 後ろの手でマントを払う／'neck' 首を回して肩をほぐす／
// 'gaunt' 前の籠手を胸の前で確かめる。待機に入ってからの秒（p.st）で決まる（決定的）。敵や弾を見ている間（lookK）・鎧なしではしない
export const FIDGET = { wait: 3.5, every: 6, dur: 1.5, kinds: ['cape', 'neck', 'gaunt'] };
// 鎧なし（寒くて心細い）の仕草: 'rub' 抱えた腕をさする／'sneeze' 息を吸って反り、くしゃみで前へ折れる／'peek' 肩越しに後ろをおそるおそる見る。
// 鎧を失った直後のあわて（armorT）の間はしない。鎧ありより早く・多く出る
// 長く放っておくと片膝をつく（REST.after 秒から REST.in 秒かけて）: 前の足を一歩前へ運び（弧）、腰を落として後ろの膝を床につき、
// 前の膝に腕を置いて少しうつむく（鎧なしは腕を抱えたまま）。敵を見ている・ボス戦の構え・投げ・喜び・鎧を失った直後はしない
export const REST = { after: 30, in: 0.9, step: 0.14, lift: 0.06, hip: BONES.foot - 0.01 + BONES.thigh * Math.cos(0.05), knee: [-0.05, 1.67] };
export function restK(p, te = -1) {
  if (p.state !== 'idle' || (p.st ?? 0) < REST.after || (p.lookK || 0) > 0.2 || p.braveK > 0 || te >= 0 || p.joyT > 0 || !p.armor && p.armorT > 0) return 0;
  return Math.min(1, ((p.st ?? 0) - REST.after) / REST.in);
}
function applyRest(P, u, armor) {
  const s1 = ease(Math.min(1, u / 0.4)), s2 = ease(Math.max(0, Math.min(1, (u - 0.3) / 0.7)));
  const hx = P.hipX || 0, hy0 = P.hipY + P.bob, hy = lerp(hy0 - 0.03 * s1, REST.hip, s2);
  P.bob = hy - P.hipY;
  P.legF = ikLeg(hx + 0.04, hy, IDLE_FX[0] + REST.step * s1, BONES.foot + REST.lift * Math.sin(Math.PI * s1) * (1 - s2));
  const st = ikLeg(hx - 0.04, hy, IDLE_FX[1], BONES.foot); P.legB = [lerp(st[0], REST.knee[0], s2), lerp(st[1], REST.knee[1], s2)];
  { const a = legEnd(hx - 0.04, hy, P.legB); if (a[1] < BONES.foot) P.legB = ikLeg(hx - 0.04, hy, a[0], BONES.foot); } // 途中で足首が床に入らない
  P.ankB = lerp(P.ankB, 0.5, s2); P.lean += 0.18 * s2; P.head -= 0.1 * s2; P.cape = lerp(P.cape, 0.05, s2);
  if (armor) { P.armF = [lerp(P.armF[0], 0.05, s2), lerp(P.armF[1], -1.05, s2)]; P.armB = [lerp(P.armB[0], -0.05, s2), lerp(P.armB[1], -0.2, s2)]; }
  P.rest = s2;
}
export const LAND_RUN = { t: 0.16, sink: 0.07, lean: 0.14, head: -0.1, arm: [0.9, -0.7] }; // 着地から走りへの受け（秒・腰の沈み u・前傾・頭・腕の前後）
export const BARE_FIDGET = { wait: 2.5, every: 5, dur: 1.4, kinds: ['rub', 'sneeze', 'peek'] };
export function idleFidget(p) {
  if (p.state !== 'idle' || (p.lookK || 0) > 0.2 || !p.armor && p.armorT > 0 || (p.st ?? 0) > REST.after - 0.3) return null; // 片膝をつく少し前からはしない
  const C = p.armor ? FIDGET : BARE_FIDGET;
  const t = (p.st ?? 0) - C.wait; if (t < 0) return null;
  const n = Math.floor(t / C.every), u = t - n * C.every; if (u > C.dur) return null;
  const kind = C.kinds[Math.floor(hash01(n, 13) * C.kinds.length)], s = u / C.dur;
  return { kind, s, k: ease(Math.min(1, s / 0.2, (1 - s) / 0.25)) };
}
function applyFidget(P, F) {
  const { kind, s, k } = F;
  if (kind === 'cape') { // 後ろの腕を前から後ろへ大きく払う。マントがはね上がり、頭が少し後ろを見る
    const sw = Math.sin(Math.PI * Math.min(1, s / 0.75)); P.armB = [lerp(P.armB[0], lerp(0.6, -1.4, ease(Math.min(1, s / 0.75))), k), lerp(P.armB[1], -0.5, k)];
    P.cape += 0.9 * sw * k; P.head += 0.12 * sw * k; P.lean -= 0.05 * sw * k;
  } else if (kind === 'neck') { // 首を前・後ろへ回し、肩をすくめて落とす
    P.head += 0.3 * Math.sin(2 * Math.PI * s) * k; P.armF[0] += 0.12 * Math.sin(2 * Math.PI * s) * k; P.armB[0] -= 0.1 * Math.sin(2 * Math.PI * s) * k;
    P.bob += 0.004 * Math.sin(Math.PI * s) * k; P.squash *= 1 + 0.02 * Math.sin(Math.PI * s) * k;
  } else if (kind === 'rub') { // 抱えた腕で二の腕を速くさすり、首をすくめて足踏みするように上下する
    const r = Math.sin(s * 2 * Math.PI * 5); P.armF[0] += 0.22 * r * k; P.armB[0] -= 0.2 * r * k; P.armF[1] += 0.12 * r * k;
    P.head -= 0.12 * k; P.bob -= 0.006 * (1 + Math.sin(s * 2 * Math.PI * 2.5)) * k; P.squash *= 1 - 0.03 * k;
  } else if (kind === 'sneeze') { // 0〜0.55 で息を吸って反り（口が開く）、0.6 で前へ折れて、ゆっくり戻る
    const a = ease(Math.min(1, s / 0.55)), b = s < 0.55 ? 0 : Math.exp(-(s - 0.58) * 9) * Math.min(1, (s - 0.55) / 0.05);
    const inh = s < 0.55 ? a : 0; P.head += (0.28 * inh - 0.4 * b) * k; P.lean += (-0.06 * inh + 0.16 * b) * k;
    P.bob -= 0.012 * b * k; P.sneeze = (s < 0.6 ? 0.25 + 0.4 * a : 0.9 * b) * k;
  } else if (kind === 'peek') { // 肩越しに後ろを見る（頭は 0.5 を越えると裏返る）。体は少し縮める
    P.peek = Math.sin(Math.PI * Math.min(1, s / 0.9)) * k; P.squash *= 1 - 0.02 * P.peek;
  } else { // 前の籠手を胸の前に上げ、手首を返して見下ろす
    P.armF = [lerp(P.armF[0], 1.25, k), lerp(P.armF[1], -1.9 + 0.25 * Math.sin(s * 14) * k, k)]; P.head += 0.22 * k; P.lean += 0.04 * k;
  }
  P.fidget = kind;
}
// 口の開き（0〜1）: 投げの気合「ハッ」（0.03 秒で開き 0.15 秒で閉じる）・踏み切りの掛け声・痛みの叫び（0.6 秒で引く）・
// あわての歯の鳴り（14Hz）・勝ちの笑い（9Hz で弾む）。決定的（p と time だけ）
export function mouthK(p, te, time) {
  const st = p.state, s = p.st ?? 1;
  if (p.winT != null && st !== 'dead') return 0.5 + 0.3 * Math.abs(Math.sin(time * 9));
  if (st === 'hurt') return Math.max(0.35, 1 - s / 0.6);
  if (st === 'dead') return 0.45;
  if (te >= 0 && te < 0.18) return 0.85 * (te < 0.03 ? te / 0.03 : Math.max(0, 1 - (te - 0.03) / 0.15));
  if (!p.armor && p.armorT > 0) return 0.35 + 0.35 * Math.abs(Math.sin(time * 14));
  const k = jumpKick(p); if (k > 0) return 0.6 * k;
  return 0;
}
// 兜の気合: 口が見えない鎧のとき、口の開き（P.mouth）を面頬の息穴からの白い息と、のぞき穴の光の強まりで見せる。
// 座標は頭の中（前が +x・上が +y、単位 u）。息穴は (x, y)。k は 0〜1（開ききると 1）、閉じていくほど息は前へ広がって薄れる
export const KIAI = { m0: 0.3, m1: 0.8, x: 0.25, y: -0.09, n: 3, glow: 0.8 };
export function visorBreath(P) {
  const m = P.mouth || 0, k = Math.max(0, Math.min(1, (m - KIAI.m0) / (KIAI.m1 - KIAI.m0)));
  if (k <= 0) return null;
  const puffs = [];
  for (let i = 0; i < KIAI.n; i++) {
    const d = 0.05 + 0.085 * i + 0.08 * (1 - k);
    puffs.push({ x: KIAI.x + d, y: KIAI.y - 0.015 * i - 0.02 * (1 - k), r: 0.04 + 0.02 * i + 0.035 * (1 - k), a: Math.max(0, k * (1 - 0.25 * i) * 0.85) });
  }
  return { k, glow: 1 + KIAI.glow * k, puffs };
}
export function knightPose(p, time) {
  const P = { lean: 0, head: 0, bob: 0, hipY: BONES.thigh + BONES.shin + BONES.foot, armF: [0.1, -0.3], armB: [-0.1, -0.3], legF: [0, 0], legB: [0, 0],
    ankF: 0, ankB: 0, blink: 0, cape: 0.25, crouch: 0, climb: false, back: false, dead: 0, hurt: 0, throwK: 0, plume: 0, squash: 1, mood: 'calm', win: 0, twist: 0, pelvis: 0, hipX: 0, peek: 0, sneeze: 0, rest: 0, landRun: 0, sad: 0, flexF: 0, flexB: 0, sink: 0 };
  const st = p.state;
  const te = p.throwT > 0 ? THROW_T - p.throwT : -1;            // 投げてからの経過秒（-1 は投げていない）
  const throwK = te >= 0 ? Math.max(0, 1 - te / 0.07) : 0;         // 手に武器が見える間（振り抜くまで）
  P.throwK = throwK;
  P.throwE = te; // 投げてからの秒（-1 は投げていない）。振り抜きの残像に使う
  if (st === 'run') {
    // 走りのキーポーズ（接地→沈み込み→すれ違い→蹴り出し、後半は左右を入れ替え）を緩急つきで補間
    const u = ((p.walkPhase / STRIDE) % 1 + 1) % 1, half = u < 0.5 ? 0 : 1, k = runKey((u * 2) % 1);
    const a = [k[0], k[1]], b = [k[2], k[3]];
    P.legF = half ? b : a; P.legB = half ? a : b;
    P.armF = [half ? -k[4] : k[4], -0.7 - 0.15 * Math.abs(k[4])]; P.armB = [half ? k[4] : -k[4], -0.7];
    P.bob = runBob((u * 2) % 1); P.lean = k[6]; P.cape = 0.6 - 0.8 * k[5];
    P.twist = TWIST * (P.armF[0] - P.armB[0]) / 2; // 肩の線のひねり（前へ振る腕の肩が前に出る。腰は脚の着地を崩さないようひねらない）
    P.pelvis = -PELVIS_K * P.twist; // 骨盤は肩と逆へ少し回る（3D の腰の向き。脚は腰の子なので足先は奥行きに数 mm 動くだけ）
    P.runK = (u * 2) % 1; // 半周期の中の位置（0 接地・0.25 沈み込み・0.5 すれ違い・0.75 蹴り出し）。ドット絵の決めコマに使う
    // 足首（+ でつま先が下がる）: 前の脚は着く直前につま先を上げてかかとから着き、接地中は床に平ら、蹴り出しでかかとが上がる。
    // 後ろの脚は離れた直後につま先が残って下を向き、振り出しの間に戻して次の着地に備える
    const v = P.runK, lead = v < 0.45 ? -0.3 * (1 - ease((v - STEP_U) / 0.06)) : 0.75 * ease((v - 0.45) / 0.25); // 半周期の端で前後の脚の値がつながる
    const trail = v < 0.35 ? 0.75 * (1 - ease(v / 0.35)) : -0.3 * ease((v - 0.35) / 0.65);
    P[half ? 'ankB' : 'ankF'] = lead; P[half ? 'ankF' : 'ankB'] = trail;
    // 走り出しの踏み込み（見た目だけ。操作はその場で効く）: 最初の 0.2 秒は体を前へ倒し、腰を落とし、腕を大きく振る
    if ((p.prev === 'idle' || p.prev === 'crouch') && (p.st ?? 1) < 0.2) {
      const kk = 1 - ease(p.st / 0.2); P.lean += 0.28 * kk; P.bob -= 0.03 * kk; P.head += 0.12 * kk;
      P.armF[0] *= 1 + 0.6 * kk; P.armB[0] *= 1 + 0.6 * kk; P.cape += 0.3 * kk;
    }
    // 着地から走りへ（見た目だけ）: 着いてから LAND_RUN.t 秒は膝で受けて腰を落とし、体を前へ倒して頭を上げ、両腕を広げて釣り合いを取ってから蹴り出す（強く落ちたほど深く）
    let swing = null;
    if ((p.prev === 'fall' || p.prev === 'jump') && (p.st ?? 1) < LAND_RUN.t) {
      swing = [['legF', 0.04], ['legB', -0.04]].map(([key, hx]) => [key, hx, legEnd(hx, P.hipY + P.bob, P[key])]); // 腰を落としても宙の足は同じ高さに（早く床に着いて滑らない）
      const kk = (1 - ease(p.st / LAND_RUN.t)) * Math.min(1.3, Math.max(0.5, p.landK || 1)); P.landRun = kk;
      P.bob -= LAND_RUN.sink * kk; P.lean += LAND_RUN.lean * kk; P.head += LAND_RUN.head * kk; P.cape += 0.5 * kk;
      P.armF = [lerp(P.armF[0], LAND_RUN.arm[0], Math.min(1, kk)), lerp(P.armF[1], -0.4, Math.min(1, kk))]; P.armB = [lerp(P.armB[0], LAND_RUN.arm[1], Math.min(1, kk)), lerp(P.armB[1], -0.4, Math.min(1, kk))];
    }
    plantRun(P, half, P.runK, lead);
    if (swing) for (const [key, hx, a] of swing) if (a[1] > BONES.foot + 0.005) P[key] = ikLeg(hx, P.hipY + P.bob, a[0], a[1]);
    if (p.pushK > 0) pushPose(P, ease(Math.min(1, p.pushK)), time);
    if (p.revT > 0) revPose(P, p);
    // どの瞬間もつま先が床より下に入らないように、足首の高さで下向きの角度を抑える
    for (const [key, ak, hx] of [['legF', 'ankF', 0.04], ['legB', 'ankB', -0.04]]) { const ay = legEnd(hx, P.hipY + P.bob, P[key])[1]; if (P[ak] > 0) P[ak] = Math.min(P[ak], Math.asin(Math.max(0, Math.min(1, (ay - BONES.foot) / TOE)))); }
  } else if (st === 'jump' || st === 'fall') {
    const up = st === 'jump';
    P.legF = [up ? 0.9 : 0.4, up ? 1.5 : 0.6]; P.legB = [up ? -0.2 : -0.35, up ? 0.9 : 0.4];
    P.armF = [up ? 1.0 : 0.6, -0.6]; P.armB = [up ? -0.6 : -0.9, -0.4];
    P.lean = up ? 0.15 : -0.05; P.cape = up ? -0.3 : 1.1;
    // 宙の足首（+ でつま先が下）: 上がる間は力を抜いてつま先が下がり（前 0.35・後ろ 0.5）、落ちる間は速くなるほどつま先を上げて
    // かかとから床を受ける用意をする（落ちる速さ 8u/s（頂点からの普通の着地の手前）で前 −0.15・後ろ −0.05）
    { const fallK = up ? 0 : Math.max(0, Math.min(1, -(p.vy || 0) / 8)); P.ankF = up ? AIR_ANK.upF : lerp(AIR_ANK.fallF[0], AIR_ANK.fallF[1], fallK); P.ankB = up ? AIR_ANK.upB : lerp(AIR_ANK.fallB[0], AIR_ANK.fallB[1], fallK); }
    // 踏み切りの蹴り（跳んだ直後 0.12 秒）: 後ろの脚を伸ばしきってつま先で床を押し、前の膝を高く引き上げ、両腕を前上へ振り上げる。
    // その後の 0.15 秒で空中の形（膝を抱える）へ移る＝伸び→縮みの対比（knightStretch の縦の伸びと同じ時間）
    const kick = jumpKick(p);
    if (kick > 0) {
      const K = JUMP_KICK;
      P.legB = [lerp(P.legB[0], K.legB[0], kick), lerp(P.legB[1], K.legB[1], kick)]; P.legF = [lerp(P.legF[0], K.legF[0], kick), lerp(P.legF[1], K.legF[1], kick)];
      const ak = kick * ease(Math.min(1, (p.st ?? 1) / KICK_ARM_IN)); // 腕は走りのどの振りからでも 0.05 秒かけて振り上げに入る（後ろへ振っていた腕が 1 コマで飛ばない）
      P.armF = [lerp(P.armF[0], K.armF[0], ak), lerp(P.armF[1], K.armF[1], ak)]; P.armB = [lerp(P.armB[0], K.armB[0], ak), lerp(P.armB[1], K.armB[1], ak)];
      P.ankB = lerp(P.ankB, K.ankB, kick); P.lean = lerp(P.lean, K.lean, kick); P.cape = lerp(P.cape, K.cape, kick); P.kick = kick;
    }
    const rk = reachK(p);
    if (rk > 0) {
      const R = REACH;
      P.legF = [lerp(P.legF[0], R.legF[0], rk), lerp(P.legF[1], R.legF[1], rk)]; P.legB = [lerp(P.legB[0], R.legB[0], rk), lerp(P.legB[1], R.legB[1], rk)];
      P.ankF = lerp(P.ankF, R.ankF, rk); P.ankB = lerp(P.ankB, R.ankB, rk);
      P.armF[0] += R.arm * rk; P.armB[0] -= R.arm * 0.5 * rk; P.reach = rk; // 腕を少し前へ開いて釣り合いを取る
    }
  } else if (st === 'crouch') {
    // 入る: 0.05 秒で沈み過ぎ、0.11 秒で落ち着く（キーポーズ）
    const k = crouchKey(p.st ?? 1);
    P.crouch = 1; P.hipY = k[0]; P.lean = k[5]; P.squash = k[6]; P.armF = [0.6, -0.9]; P.armB = [0.2, -1.2]; P.cape = 0.9;
    P.crouchK = Math.min(1, (p.st ?? 1) / 0.11);
    crouchBalance(P, HEEL.crouch * ease(P.crouchK)); // 沈むにつれて後ろのかかとが上がる
  } else if (st === 'climb') {
    // 梯子のキーポーズ: 伸ばす → 引き上げる（左右交互）。止まっている間はその時の姿勢のまま
    const k = climbKey((((p.climbPhase || 0) / 2) % 1 + 1) % 1);
    P.climb = true; P.back = true;
    P.armF = [k[0], -0.85 + 0.75 * (k[0] - 2.0)]; P.armB = [k[1], -0.85 + 0.75 * (k[1] - 2.0)]; // 上の段を握る腕ほど肘が伸びる
    P.legF = [k[2], k[3]]; P.legB = [k[4], k[5]]; P.bob = k[6];
    P.climbU = (((p.climbPhase || 0) / 2) % 1 + 1) % 1;
    P.cape = 0.1;
  } else if (st === 'hurt') {
    P.hurt = 1; P.lean = -0.5; P.armF = [1.6, -0.3]; P.armB = [-1.2, -0.3]; P.legF = [0.7, 0.8]; P.legB = [-0.3, 0.3]; P.cape = 1.3; P.head = -0.3;
    if (p.hitBack) { P.lean = 0.45; P.armF = [-0.9, -0.4]; P.armB = [-1.5, -0.3]; P.legF = [0.2, 0.5]; P.legB = [-0.7, 0.9]; P.cape = 1.8; P.head = 0.35; } // 後ろから打たれたら背中を反らして前へつんのめる（腕は後ろへ流れる）
  } else if (st === 'dead') {
    // やられのキーポーズ: 被弾でのけぞる（0.1 秒）→ 膝が折れてよろける（0.3 秒）→ 仰向けに倒れる（0.6 秒・小さく弾む）
    if (SINK[p.cause]) sinkPose(P, SINK[p.cause], p.deadT); else {
    const k = p.hitBack ? deadKeyBack(p.deadT) : deadKey(p.deadT);
    P.dead = k[0]; P.lean = k[1]; P.hipY = k[2]; P.legF = [k[3], k[4]]; P.legB = [k[5], k[6]]; P.armF = [k[7], -0.2]; P.armB = [k[8], -0.2]; P.head = k[9]; P.cape = 1.6; }
  } else {
    // 待機: 呼吸・見回し・重心の移し替えは idleMotion（周期が揺らぎ、間隔もばらつく）。鎧がないときは寒さに震えて腕を抱える
    const I = idleMotion(time), br = I.br;
    P.bob = -0.003 - 0.006 * (1 - br) * I.deep - 0.008 * I.shift * I.shift - (p.armor ? 0 : 0.012 + 0.004 * Math.sin(time * 38)); // 息を吐くと沈む（腰は立った高さより上へは上げない）
    P.head = I.look * (1 - (p.lookK || 0)); // 見る相手がいる間は見回さない
    P.armF = [0.15 + 0.03 * br * I.deep + 0.04 * I.shift, -0.35]; P.armB = [-0.08 - 0.02 * I.shift, -0.25];
    P.lean = 0.025 * I.shift; P.cape = 0.25 + 0.05 * br * I.deep; P.twist = IDLE_TWIST * I.shift; // 重心を前へ移すと前の肩が少し前へ
    if (!p.armor) { P.armF = [0.5, -1.6]; P.armB = [0.4, -1.5]; }
    { const F = idleFidget(p); if (F) applyFidget(P, F); }
    // ボス戦の構え: 腰を落として前へ構え、両腕を前に上げ、顎を引く（脚は下の ikLeg で床の同じ所のまま膝を曲げる）
    if (p.braveK > 0 && p.armor) { const b = ease(Math.min(1, p.braveK)); P.brave = b; P.lean += BRAVE.lean * b; P.bob -= BRAVE.sink * b; P.head += BRAVE.head * b;
      P.armF = [lerp(P.armF[0], BRAVE.armF[0], b), lerp(P.armF[1], BRAVE.armF[1], b)]; P.armB = [lerp(P.armB[0], BRAVE.armB[0], b), lerp(P.armB[1], BRAVE.armB[1], b)]; P.cape += 0.1 * b; }
    // 急停止の踏ん張り（見た目だけ）: 走りから止まった最初の 0.25 秒は、勢いを受けて体を後ろへ反らし、腰を落として膝で受け、腕を前へ出して釣り合いを取る
    if (p.prev === 'run' && (p.st ?? 1) < 0.25) {
      const kk = 1 - ease(p.st / 0.25); P.lean -= 0.3 * kk; P.bob -= 0.04 * kk; P.head += 0.2 * kk; P.cape += 0.5 * kk;
      P.armF = [lerp(P.armF[0], 1.0, kk), lerp(P.armF[1], -0.5, kk)]; P.armB = [lerp(P.armB[0], 0.6, kk), lerp(P.armB[1], -0.6, kk)];
    }
    // 足は床の決まった場所（立ち姿の位置）に置いたまま、腰の上下は膝で受ける。重心を移す向きに体を傾ける
    const hy = P.hipY + P.bob;
    P.legF = ikLeg(0.04, hy, IDLE_FX[0], BONES.foot); P.legB = ikLeg(-0.04, hy, IDLE_FX[1], BONES.foot);
    if (P.brave > 0) heelUp(P, 'legB', HEEL.brave * P.brave); // 構えは後ろの足のかかとを上げて母指球に乗る
    const R = restK(p, te); if (R > 0) applyRest(P, R, p.armor);
  }
  if (st === 'idle' && p.prev === 'crouch' && (p.st ?? 1) < 0.1) {
    // 立ち上がり: しゃがみから 0.1 秒で伸び上がり、少しだけ伸び過ぎて戻る
    const u = p.st / 0.1, e = ease(u), C = CROUCH_KEYS[2];
    P.hipY = lerp(C[1], P.hipY, e); P.lean = lerp(C[6], P.lean, e); P.hipX = lerp(CROUCH_HIPX, 0, e);
    { const hy = P.hipY + P.bob; P.legF = ikLeg(P.hipX + 0.04, hy, IDLE_FX[0], BONES.foot); P.legB = ikLeg(P.hipX - 0.04, hy, IDLE_FX[1], BONES.foot); heelUp(P, 'legB', HEEL.crouch * (1 - e)); } // 足は床の同じ所のまま膝を伸ばす（上げていたかかとを下ろす）
    P.squash = 1 + 0.04 * Math.sin(u * Math.PI); P.cape = lerp(0.9, P.cape, e);
  }
  if (p.winT != null && st !== 'dead') {
    // 決めポーズ: 一度かがんでから、前の腕で武器を高く掲げ、後ろの腕は腰に。足を開いて胸を張る
    const w = ease(Math.min(1, Math.max(0, (p.winT - 0.15) / 0.35))), dip = Math.max(0, 1 - Math.abs(p.winT - 0.1) / 0.1);
    P.win = w; P.armF = [lerp(P.armF[0], 2.35, w), lerp(P.armF[1], -0.5, w)]; P.armB = [lerp(P.armB[0], -0.7, w), lerp(P.armB[1], -2.2, w)];
    P.legF = [lerp(P.legF[0], 0.32, w), 0.05]; P.legB = [lerp(P.legB[0], -0.3, w), 0.05]; P.lean = lerp(P.lean, -0.12, w); P.head = lerp(P.head, -0.15, w);
    P.hipY -= 0.1 * dip; P.cape = 0.9 + 0.15 * Math.sin(time * 3); P.bob = 0.01 * Math.sin(time * 4) * w;
  }
  // 拾った喜び: 前の腕を突き上げて 2 回弾ませ、頭を上げる（腕・頭・マントだけ。足は動かさない。走りの間は 8 割）
  const joy = p.joyT > 0 && st !== 'hurt' && st !== 'dead' && st !== 'climb' && p.winT == null ? joyK(p.joyT) * (st === 'run' ? 0.8 : 1) : 0;
  const grab = joy || (p.joyT > 0 && st !== 'hurt' && st !== 'dead' && st !== 'climb' && p.winT == null) ? grabK(p.joyT) * (st === 'run' ? 0.8 : 1) : 0;
  if (grab > 0) { // 前の手を物へ伸ばしてつかむ（前へかがみ、物を見る。手は逆運動学で物の中心へ、届かなければ伸ばしきる）
    P.lean += GRAB.lean * grab; P.head += 0.25 * grab; P.grab = grab;
    if (st === 'idle') { // その場では膝を曲げて腰を落とす（足は床の同じ所に残す）
      const hy0 = P.hipY + P.bob, feet = [['legF', 0.04], ['legB', -0.04]].map(([k, hx]) => [k, hx, legEnd(hx, hy0, P[k])]);
      P.hipY -= GRAB.dip * grab; for (const [k, hx, f] of feet) P[k] = ikLeg(hx, P.hipY + P.bob, f[0], f[1]);
    }
    const hy = P.hipY + P.bob, nx = Math.sin(P.lean) * BONES.torso, ny = hy + Math.cos(P.lean) * BONES.torso * P.squash, sx = 0.9 * nx + 0.05, sy = lerp(hy, ny, 0.9);
    const a = ikArm(sx, sy, Math.max(0.12, Math.min(0.6, p.joyDx ?? 0.25)), Math.max(0.2, Math.min(sy + 0.2, p.joyDy ?? 0.45)));
    P.armF = [lerp(P.armF[0], a[0], grab), lerp(P.armF[1], a[1], grab)];
  }
  if (joy > 0) { const pump = 0.18 * Math.sin(Math.PI * 4 * Math.max(0, (JOY_T - p.joyT - GRAB.hold) / (JOY_T - GRAB.hold))) * joy; P.joy = joy;
    P.armF = [lerp(P.armF[0], JOY_ARM[0] + pump, joy), lerp(P.armF[1], JOY_ARM[1] - pump, joy)]; P.head -= 0.18 * joy; P.lean -= 0.05 * joy; P.cape += 0.25 * joy; }
  const sad = (st === 'idle' || st === 'run') && !P.crouch && te < 0 && !(P.brave > 0.3) && joy <= 0 && !(P.grab > 0) && p.winT == null ? sadK(p) * (st === 'run' ? 0.5 : 1) : 0;
  if (sad > 0) { P.sad = sad; // 走りの間は半分（脚は走りのまま。上半身だけ）
    P.lean += SAD.lean * sad; P.head += SAD.head * sad; P.cape -= 0.15 * sad;
    P.armF = [lerp(P.armF[0], SAD.armF[0], sad), lerp(P.armF[1], SAD.armF[1], sad)]; P.armB = [lerp(P.armB[0], SAD.armB[0], sad), lerp(P.armB[1], SAD.armB[1], sad)];
    if (st === 'idle' && !(p.landT > 0)) { const hy0 = P.hipY + P.bob, feet = [['legF', 0.04], ['legB', -0.04]].map(([k, hx]) => [k, hx, legEnd(hx, hy0, P[k])]);
      P.hipY -= SAD.sink * sad; for (const [k, hx, f] of feet) P[k] = ikLeg(hx, P.hipY + P.bob, f[0], f[1]); }
  }
  // 表情（素顔のときに見える。兜のときはのぞき穴の光の色・強さと体の形に出る）
  P.mood = p.winT != null && st !== 'dead' ? 'win' : st === 'hurt' || st === 'dead' ? 'hurt' : !p.armor && p.armorT > 0 ? 'panic' : joy > 0.3 || P.grab > 0.3 ? 'joy' : sad > 0.3 ? 'sad' : st === 'jump' || te >= 0 ? 'effort' : P.brave > 0.5 ? 'brave' : !p.armor ? 'worried' : 'calm';
  // 視線: 近くの敵・弾へ首を上下に向ける（core の lookAt。上が + なので首は後ろへ反らす＝ −）。やられ・死・梯子では向けない
  if (st !== 'hurt' && st !== 'dead' && st !== 'climb' && p.lookK) P.head -= (p.look || 0) * 0.9 * p.lookK;
  P.lookBack = st === 'idle' || st === 'run' || st === 'crouch' ? Math.max(p.lookBack || 0, P.peek || 0) : 0; // 肩越しの振り向き（0〜1。2D は 0.5 で頭を裏返し、3D は首を回す）
  if (P.lookBack > 0) { P.head -= 0.1 * Math.sin(Math.PI * P.lookBack); P.lean -= 0.04 * P.lookBack; }
  P.blink = P.mood === 'hurt' || P.mood === 'win' || P.mood === 'joy' || st === 'dead' ? 0 : blinkK(time);
  P.mouth = Math.max(mouthK(p, te, time), P.sneeze || 0); // 叫び・気合・笑いの口の開き（0 閉じ〜1 大きく）。素顔の絵が使う // 痛み・勝ちの顔は目の形が決まっているのでまばたきしない
  // 着地: 落ちてきた速さ（landK 0.3〜1.5、頂点からの普通の着地で 1）に比例して深く・長く沈む
  // 床に着いている足（着地の前のポーズで足首が床の高さ＋1cm 以内）は、腰が沈んでも同じ場所に残し、膝を曲げて受け止める（めり込み・浮きを作らない）
  if (p.landT > 0 && st !== 'crouch') {
    const e = landEnv(p), k = Math.max(0, e) * (p.landK ?? 1), hy0 = P.hipY + P.bob;
    const feet = [['legF', 0.04], ['legB', -0.04]].map(([key, hx]) => [key, hx, legEnd(hx, hy0, P[key])]);
    P.hipY -= 0.08 * k; P.squash = 1 - 0.05 * e * (p.landK ?? 1);
    // 揺り戻し（e < 0）: 腰は脚が伸びきるので上げず、胴が少し伸び、頭が遅れて上を向き、腕が遅れて跳ね上がる（行き過ぎて戻る）
    if (e < 0) { const o = -e * Math.min(1.3, p.landK ?? 1); P.head -= 0.35 * o; P.armF[1] -= 0.5 * o; P.armB[1] -= 0.5 * o; P.armF[0] += 0.25 * o; P.armB[0] -= 0.2 * o; P.cape += 0.4 * o; }
    else { P.head += 0.12 * k; }                                                                                          // 沈む間は頭が遅れて前へ垂れる
    for (const [key, hx, f] of feet) {
      if (f[1] < BONES.foot + 0.01) P[key] = ikLeg(hx, P.hipY + P.bob, f[0], BONES.foot);
      else { // 宙にある足（走りの振り出し）は従来どおり膝をたたみ、それでも腰の沈みで床より下へ入るなら床の高さで止める
        P[key][1] += 0.5 * k; const e = legEnd(hx, P.hipY + P.bob, P[key]);
        if (e[1] < BONES.foot) P[key] = ikLeg(hx, P.hipY + P.bob, e[0], BONES.foot);
      }
    }
  }
  if (te >= 0 && !P.climb) {
    // 投げのキーポーズ: 溜め（0.03 秒で深く振りかぶる）→ 振り抜き（0.04 秒で一気に・少し行き過ぎる）→ 余韻（ゆっくり戻る）
    const k = throwPose(te), w = te < 0.12 ? 1 : ease(1 - (te - 0.12) / (THROW_T - 0.12)); // 余韻の後半は元のポーズへ溶かす
    P.armF = [lerp(P.armF[0], k[0], w), lerp(P.armF[1], k[1], w)];
    P.armB = [lerp(P.armB[0], k[2], w), P.armB[1]];
    P.lean += k[3] * w; P.squash *= 1 + k[4] * w;
    P.twist = lerp(P.twist || 0, keyed(THROW_TWIST, te)[0], st === 'climb' ? 0 : w); // 投げは肩から回す（溜めで引き、振り抜きで前へ）
    // 立ち投げは腰を前後に運んで体重を移す（足は待機の立ち位置のまま、脚を解き直す）。走り・宙・しゃがみ・着地の沈みの間は足の置き場が別なので動かさない
    if (st === 'idle' && !P.crouch && !(p.landT > 0) && !(p.joyT > 0)) {
      P.hipX += keyed(THROW_COM, te)[0]; const hy = P.hipY + P.bob;
      P.legF = ikLeg(P.hipX + 0.04, hy, IDLE_FX[0], BONES.foot); P.legB = ikLeg(P.hipX - 0.04, hy, IDLE_FX[1], BONES.foot);
      heelUp(P, 'legB', Math.min(HEEL.throwMax, HEEL.throwK * Math.max(0, keyed(THROW_COM, te)[0] - 0.02))); // 振り抜きで前へ乗ると後ろのかかとが浮く
    }
  }
  if (p.turnT > 0 && !(p.revT > 0)) P.lean -= 0.15 * (p.turnT / 0.08); // 走りながらの切り返しは前へ倒す（revPose）
  P.plume = Math.sin(time * 5) * 0.08 + (st === 'run' ? 0.3 : 0) + (st === 'jump' ? -0.3 : 0);
  return P;
}

// 2 関節の連鎖を計算: 付け根 (x,y)、角度（真下 0・前 +）、向き face → [[x,y] 関節, [x,y] 先端]
// 描く前のポーズの補間（2D・3D 共通）。状態の切り替わりで関節が 1 フレームで飛ばないよう、目標のポーズへ指数で寄せる（fps によらない）
// prev が無い・死に始めは目標をそのまま使う。投げの間は速く（キーポーズの緩急を残す）、やられ・死は少し速く
// 合わせ直しで足首を動かす量の上限（1 コマ・u）。補間の足が目標の接地の位置から遠いとき（宙から走りへ着いた直後など）は、この速さで寄せる（いきなり合わせると 1 コマで 24〜51cm 飛んだ）
export const FIX_STEP = 0.09;
export const DRAG = { armF: 0.62, armB: 0.62, head: 0.7 }; // 補間のばねの速さの倍率（腕・頭は胴より遅れて付いてくる＝動きの重なり）
export const LAND_CARRY = 0.35; // 着地の瞬間に腰へ引き継ぐ落ちる速さの割合
export const LAND_FIX = 0.3, LAND_NEAR = 0.06, LAND_STEP = 0.14, LAND_LIFT = 0.04; // その場に着地した後、足首を床に合わせる秒
export const STOP = { a: 0.12, b: 0.27, lift: 0.07 }; // 止まるときの置き直し（秒・足の上がり）
export const START = { a: 0.1, lift: 0.05 }; // 走り出しの足の運び（秒・足の上がり）
export function smoothPose(prev, target, dt, p) {
  if (!prev || p.state === 'dead' && prev.dead === 0 && target.dead === 0) { const c = JSON.parse(JSON.stringify(target)); c._v = {}; return c; }
  // 臨界減衰のばね（速さを引き継ぐ）で目標へ寄せる。指数の補間は切り替わりの最初のコマがいちばん速い（緩急がない）が、
  // ばねは今の動きの速さから滑らかに加速し、行き過ぎずに止まる（ゆっくり入って・ゆっくり収まる）。解析解なので dt が大きくても暴れない
  const h = Math.min(0.05, dt), w = 1.8 * (p.throwT > 0 ? 60 : p.state === 'hurt' || p.state === 'dead' ? 24 : 15), e = Math.exp(-w * h); // 踏み切りの蹴りも普通の速さ（0.12 秒で 83% まで届く。速くすると腕の振り上げが最初のコマで 18cm 飛んだ）
  // 走りが続いている間は補間を外していく（腰の高さと脚を同じ時刻の値にしないと、床に止めた足がずれる）（切り替わりから 0.1〜0.3 秒でなめらかに。遅い補間は床に止めた足を引きずって滑らせるため）
  const fade = p.state === 'run' ? ease(((p.st ?? 1) - 0.1) / 0.2) : 0;
  const V = prev._v || (prev._v = {});
  if (prev._raw) for (const k of Object.keys(prev._raw)) prev[k] = prev._raw[k]; // 前のコマで合わせ直した脚は、合わせる前の角度から続ける
  // その場に着地した最初のコマ: 落ちてきた勢いの一部を腰の上下のばねの速さに入れる（体が空中で急に止まらず、沈みながら脚で受ける。走りへの着地は①②の FIX_STEP で受ける）
  if (p.state === 'idle' && (p.prev === 'fall' || p.prev === 'jump') && p.landT > 0 && !prev._landed) { prev._landed = 1; V.bob = Math.min(V.bob || 0, -9 * (p.landK || 0) * LAND_CARRY); }
  if (!(p.landT > 0)) prev._landed = 0;
  const spring = (x, t, v, k = 1) => { const ww = w * k, ee = k === 1 ? e : Math.exp(-ww * h), d = x - t, j = v + ww * d; return [t + (d + j * h) * ee, (v - ww * j * h) * ee]; };
  const drag = p.throwT > 0 || !(p.state === 'idle' || p.state === 'crouch' || p.state === 'run' && (p.prev === 'idle' || p.prev === 'crouch')) ? null : DRAG; // 重なり: 立つ・しゃがむ・走り出し・止まりでは腕と頭が胴より少し遅れて付いてくる（投げ・跳躍・やられは形の切れを残すので同じ速さ）
  for (const key of Object.keys(target)) {
    const v = target[key];
    if (Array.isArray(v)) {
      const vv = V[key] || (V[key] = v.map(() => 0));
      const dk = (drag && drag[key]) || 1; for (let i = 0; i < v.length; i++) { const [x, nv] = spring(prev[key][i], v[i], vv[i], dk); prev[key][i] = lerp(x, v[i], fade); vv[i] = nv * (1 - fade); }
    } else if (typeof v === 'number' && key !== 'throwK' && key !== 'dead' && key !== 'blink') {
      const [x, nv] = spring(prev[key], v, V[key] || 0, (drag && drag[key]) || 1); prev[key] = lerp(x, v, fade); V[key] = nv * (1 - fade);
    } else prev[key] = v;
  }
  // 接地の合わせ直し:
  // ①走りで、目標のポーズで床に着いている足は、補間で腰と脚の時刻がずれても目標と同じ場所に置く（床から 0.5cm 以内は完全に、3cm までは少しずつ）。
  // ②目標で床を離れたばかりの足は、着いていた場所（世界の x）から 0.1 秒かけて離す（補間の脚との差で足が瞬間移動しない）。
  // 走り以外では合わせない（止まるときは足を一歩ずつ置きに行かないので、待機の立ち位置へ合わせると足が瞬間移動する）。
  // 補間の続き（ばねの状態）は合わせ直す前の脚の角度で持つ（prev._raw）
  const raw = prev._raw || (prev._raw = {}), lock = prev._lock || (prev._lock = {}), f = p.face || 1, px = p.x || 0;
  const hy = prev.hipY + prev.bob, ty = target.hipY + target.bob;
  const feetNow = () => ['legF', 'legB'].map((key, k) => { const q = legEnd((k ? -0.04 : 0.04) + (prev.hipX || 0), hy, prev[key]); return [px + q[0] * f, q[1]]; });
  // ③しゃがむ・立ち上がる間は両足とも待機と同じ床の位置なので、補間で腰の高さ・前後と脚の角度がずれても足首を目標の位置（床）に置く
  if (p.state === 'crouch' || (p.state === 'idle' && p.prev === 'crouch' && (p.st ?? 1) < 0.4)) {
    for (const [key, hx] of [['legF', 0.04], ['legB', -0.04]]) { const a = legEnd(hx + (target.hipX || 0), ty, target[key]);
      const ak = key === 'legF' ? 'ankF' : 'ankB';
      if (a[1] < BONES.foot + 0.005) { prev[key] = ikLeg(hx + (prev.hipX || 0), hy, a[0], BONES.foot); prev[ak] = target[ak] || 0; }
      else if (target[ak] > 0) { prev[key] = ikLeg(hx + (prev.hipX || 0), hy, a[0], a[1]); prev[ak] = target[ak]; prev[key === 'legF' ? 'flexF' : 'flexB'] = target[key === 'legF' ? 'flexF' : 'flexB'] || 0; } } // かかとを上げた足もつま先が床の同じ所に残るよう、目標の足首の位置と角度に合わせる
    prev._rest = feetNow(); prev._restF = f; return prev;
  }
  // ⑤その場に着地した直後（待機・前が宙・LAND_FIX 秒）: 目標で床にある足首を床の位置へ合わせる。宙で前へ出していた足（LAND_NEAR 以内）はそのまま床に、
  // 後ろへたたんでいた遠い足は着いた瞬間の位置から LAND_STEP 秒かけて弧を描いて立ち位置へ運び、置く瞬間に床へ（補間に任せると 5 コマ 3cm 浮き、床を滑った）
  if (p.state === 'idle' && (p.prev === 'fall' || p.prev === 'jump') && (p.st ?? 1) < LAND_FIX) {
    const L0 = prev._land || (prev._land = {});
    for (const [key, hx] of [['legF', 0.04], ['legB', -0.04]]) { const a = legEnd(hx + (target.hipX || 0), ty, target[key]);
      if (a[1] >= BONES.foot + 0.005) continue;
      const hxx = hx + (prev.hipX || 0), r = legEnd(hxx, hy, prev[key]), s0 = L0[key] || (L0[key] = { x: r[0], y: r[1], far: Math.hypot(a[0] - r[0], a[1] - r[1]) >= LAND_NEAR });
      if (!s0.far) prev[key] = ikLeg(hxx, hy, a[0], a[1]);
      else { const u = ease(Math.min(1, (p.st ?? 1) / LAND_STEP));
        prev[key] = ikLeg(hxx, hy, lerp(s0.x, a[0], u), BONES.foot + Math.max(0, s0.y - BONES.foot) * (1 - u) + LAND_LIFT * Math.sin(Math.PI * u)); }
      delete raw[key]; lock[key] = null; }
    prev._rest = feetNow(); prev._restF = f; return prev;
  }
  prev._land = null;
  // ④止まる: 走りから止まった瞬間に床に着いていた足はその場所に残し、宙の足を先に立ち位置へ置き（STOP.a 秒、弧を描いて）、
  // 続けて残した足を持ち上げて立ち位置へ置き直す（STOP.a〜STOP.b 秒）。補間に任せると床の足が 18cm 引きずられ、宙の足は着いてから 6cm 滑っていた
  const sp = prev._stop;
  if (p.state === 'idle' && p.prev === 'run' && (p.st ?? 1) < STOP.b && prev._feet) {
    if (!sp || sp.t > p.st) prev._stop = { t: p.st, x0: prev._feet.map((q) => q[0]), y0: prev._feet.map((q) => q[1]), on: prev._feet.map((q) => q[1] < BONES.foot + 0.01) };
    const S = prev._stop; S.t = p.st;
    const order = S.on[0] && !S.on[1] ? [1, 0] : [0, 1]; // 宙の足（どちらも床なら前の足）から
    ['legF', 'legB'].forEach((key, k) => {
      const hx = (k ? -0.04 : 0.04) + (prev.hipX || 0), gx = px + legEnd((k ? -0.04 : 0.04) + (target.hipX || 0), ty, target[key])[0] * f;
      const first = order[0] === k, stay = S.on[k] && !(first && S.on[order[1]] === false);
      const t0 = first ? 0 : STOP.a, t1 = first ? STOP.a : STOP.b, u = Math.max(0, Math.min(1, (p.st - t0) / (t1 - t0)));
      const moveIt = !(stay && Math.abs(S.x0[k] - gx) < 0.02);
      const wx = moveIt ? lerp(S.x0[k], gx, ease(u)) : S.x0[k];
      const lift = moveIt ? STOP.lift * Math.sin(Math.PI * u) : 0;
      const wy = BONES.foot + lift + (S.on[k] ? 0 : Math.max(0, S.y0[k] - BONES.foot) * (1 - ease(u))); // 宙の足は止まった瞬間の高さから、置く場所に着く瞬間に床へ降ろす
      prev[key] = ikLeg(hx, hy, (wx - px) * f, wy); delete raw[key]; lock[key] = null;
    });
    prev._rest = feetNow(); prev._restF = f; return prev;
  }
  if (p.state !== 'idle') prev._stop = null;
  // ⑥走り出し: 立っていた足首の場所（prev._rest、待機・しゃがみの間に毎コマ覚える）から、目標の足首へ START.a 秒かけて弧を描いて運ぶ。
  // 目標でも同じ床の場所（2cm 未満）にある足はそのまま。補間に任せると床に着いたまま足が 1 コマ 10〜18cm 床を滑った
  if (p.state === 'run' && (p.prev === 'idle' || p.prev === 'crouch') && (p.st ?? 1) < START.a && prev._rest && (prev._start || prev._restF === f)) { // 向きを変えて走り出すときは体ごと裏返すので合わせない
    if (!prev._start || prev._start.t > p.st) prev._start = { t: p.st, x0: prev._rest.map((q) => q[0]), y0: prev._rest.map((q) => q[1]) };
    const S = prev._start, u = Math.max(0, Math.min(1, p.st / START.a)); S.t = p.st;
    ['legF', 'legB'].forEach((key, k) => {
      const h0 = k ? -0.04 : 0.04, a = legEnd(h0 + (target.hipX || 0), ty, target[key]), gx = px + a[0] * f, gy = Math.max(BONES.foot, a[1]);
      const moveIt = Math.abs(S.x0[k] - gx) >= 0.02 || gy > BONES.foot + 0.01;
      const wx = moveIt ? lerp(S.x0[k], gx, ease(u)) : S.x0[k];
      const wy = moveIt ? lerp(Math.max(BONES.foot, S.y0[k]), gy, ease(u)) + START.lift * Math.sin(Math.PI * u) : BONES.foot;
      prev[key] = ikLeg(h0 + (prev.hipX || 0), hy, (wx - px) * f, wy); delete raw[key]; lock[key] = a[1] < BONES.foot + 0.005 ? { x: gx, w: 1 } : null; if (V[key]) V[key] = V[key].map(() => 0);
    });
    prev._feet = feetNow(); return prev;
  }
  prev._start = null;
  for (const [key, hx] of [['legF', 0.04], ['legB', -0.04]]) {
    const L = prev[key];
    if (p.state !== 'run') { delete raw[key]; lock[key] = null; continue; }
    raw[key] = [L[0], L[1]];
    const a = legEnd(hx, ty, target[key]), c = 1 - Math.max(0, Math.min(1, (a[1] - BONES.foot - 0.005) / 0.025)), r = legEnd(hx, hy, L);
    let gx = null, gy = 0, w = 0, lk = lock[key];
    if (c > 0) { gx = a[0]; gy = Math.max(BONES.foot, a[1]); w = c; }
    if (lk && c < 1) { lk.w -= h / 0.1; if (lk.w > 0) { const lw = ease(lk.w) * (1 - c); gx = gx == null ? (lk.x - px) * f : lerp(gx, (lk.x - px) * f, lw / (lw + c)); gy = Math.max(BONES.foot, gy || Math.max(r[1], a[1])); w = Math.max(w, lw); } else lock[key] = null; } // 離す間の高さは目標の足に合わせて上げていく
    if (gx != null) { // 補間の足（r）から合わせ直す先へ、1 コマ FIX_STEP まで
      let tx = lerp(r[0], gx, w), tyy = lerp(r[1], gy, w); const dd = Math.hypot(tx - r[0], tyy - r[1]);
      if (dd > FIX_STEP && (r[1] - BONES.foot > 0.03 || p.prev === 'fall' || p.prev === 'jump')) { tx = r[0] + (tx - r[0]) * FIX_STEP / dd; tyy = r[1] + (tyy - r[1]) * FIX_STEP / dd; }
      const q = ikLeg(hx, hy, tx, Math.max(BONES.foot, tyy)); L[0] = q[0]; L[1] = q[1]; }
    if (c >= 1) lock[key] = { x: px + a[0] * f, w: 1 }; // 目標で床に着いている間は、その場所を覚え直す
  }
  if (p.state === 'run') prev._feet = ['legF', 'legB'].map((key, k) => { const q = legEnd(k ? -0.04 : 0.04, hy, prev[key]); return [px + q[0] * f, q[1]]; }); // 止まるときに使う（④）
  else prev._feet = null;
  // ⑦待機でかかとを上げている足（目標の足首角 > 0）: 補間で脚と足首の角度の進み方がずれても、つま先が床に入らない・浮かないよう、足首の角度を描く足首の高さから決め直す
  if (p.state === 'idle') for (const [key, ak, hx] of [['legF', 'ankF', 0.04], ['legB', 'ankB', -0.04]]) if (target[ak] > 0) {
    const ay = legEnd(hx + (prev.hipX || 0), hy, prev[key])[1]; prev[ak] = Math.asin(Math.max(0, Math.min(1, (ay - BONES.foot) / TOE))); }
  prev._rest = p.state === 'idle' || p.state === 'crouch' ? feetNow() : null; prev._restF = f; // 走り出すときに使う（⑥）
  return prev;
}
// 描く前の補間をゲームの 1 歩（60Hz）ごとに進める（低い fps でも 60fps と同じ動き）。
// 画面のフレームごとに smoothPose を回すと、30fps 以下では切り替わりの目標を 1 コマぶん早く・まとめて追い（20fps で関節が最大 45cm ずれた）、
// 0.05 秒より長いフレームは補間が遅れた。app.js が step の直後に tick(p) を呼び、描く側は pose(alpha) で前の歩と今の歩の間を取る（位置の補間と同じ alpha）
export class PoseTrack {
  constructor(dt) { this.dt = dt; this.t = 0; this.kp = null; this.prev = null; this.out = null; }
  reset() { this.kp = this.prev = this.out = null; }
  tick(p) {
    this.t += this.dt;
    if (this.kp) { const q = this.prev || (this.prev = {}); for (const k in this.kp) { const v = this.kp[k]; if (k[0] === '_') continue; if (Array.isArray(v)) { const a = q[k] || (q[k] = []); a.length = v.length; for (let i = 0; i < v.length; i++) a[i] = v[i]; } else q[k] = v; } }
    this.kp = smoothPose(this.kp, knightPose(p, this.t), this.dt, p);
  }
  pose(alpha) {
    const K = this.kp, Q = this.prev; if (!K) return null; if (!Q) return K;
    const o = this.out || (this.out = {}), a = Math.max(0, Math.min(1, alpha));
    for (const k in K) { if (k[0] === '_') continue; const v = K[k], w = Q[k];
      if (Array.isArray(v)) { const r = o[k] || (o[k] = []); r.length = v.length; for (let i = 0; i < v.length; i++) r[i] = Array.isArray(w) ? w[i] + (v[i] - w[i]) * a : v[i]; }
      else o[k] = typeof v === 'number' && typeof w === 'number' && k !== 'blink' && k !== 'dead' ? w + (v - w) * a : v; }
    return o;
  }
}
export function limb(x, y, a1, a2, l1, l2, face) {
  const kx = x + Math.sin(a1) * l1 * face, ky = y - Math.cos(a1) * l1;
  const b = a1 + a2;
  return [[kx, ky], [kx + Math.sin(b) * l2 * face, ky - Math.cos(b) * l2]];
}
// 骨格の各点（足元を原点、y 上）
export function knightJoints(P, face) {
  const hip = [(P.hipX || 0) * face, P.hipY + P.bob]; // hipX: しゃがみで腰を後ろへ引く（足は床の同じ所）
  const neck = [hip[0] + Math.sin(P.lean) * BONES.torso * face, hip[1] + Math.cos(P.lean) * BONES.torso * P.squash];
  const sh = [lerp(hip[0], neck[0], 0.9), lerp(hip[1], neck[1], 0.9)];
  const legF = limb(hip[0] + 0.04 * face, hip[1], P.legF[0], -P.legF[1], BONES.thigh, BONES.shin, face);
  const legB = limb(hip[0] - 0.04 * face, hip[1], P.legB[0], -P.legB[1], BONES.thigh, BONES.shin, face);
  const tw = (0.05 + SH_X * Math.sin(P.twist || 0)) * face; // 肩のひねりで前の肩が前へ、後ろの肩が後ろへ
  const shF = [sh[0] + tw, sh[1]], shB = [sh[0] - tw, sh[1]];
  const armF = limb(shF[0], shF[1], P.armF[0], -P.armF[1], BONES.upper, BONES.fore, face);
  const armB = limb(shB[0], shB[1], P.armB[0], -P.armB[1], BONES.upper, BONES.fore, face);
  const head = [neck[0] + Math.sin(P.lean + P.head) * 0.2 * face, neck[1] + Math.cos(P.lean + P.head) * 0.2];
  return { hip, neck, sh, shF, shB, legF, legB, armF, armB, head };
}

// 敵の共通の動きの値（予備動作の強さ・攻撃の瞬間・被弾の揺れ・歩調）
// 敵の予備動作の誇張（1.3 倍）と、攻撃の出だしの「スミア」（体が進む向きへ伸びた形・残像）
export const ANTIC = 1.3;
export const STRIKE = { skeleton: 'recover', imp: 'dive', beast: 'charge', caster: 'after', hopper: 'leap', brute: 'smash' }; // 攻撃が出る瞬間の状態
// 二本足の雑魚の歩き（亡者・骸骨兵・鉄塊鬼）。脚は進んだ距離で回し、接地の半周期は足が体の進む速さちょうどで後ろへ下がり（床で止まって見える）、
// 振り出しの半周期は足を上げて前へ戻す。u は足の前後の位置（−1〜1。描く側の振れ幅を掛ける）、h は足の上がり（u 単位）。返すのは [奥の脚, 手前の脚]
// 雑魚の歩幅を体の大きさと速さに合わせる（動物の歩き方の相似則: 1 周期の歩幅 λ = 2.3·L·(v²/gL)^0.3、L は腰の高さ、g は実際の重力 9.8m/s² = 9.42u/s²）。
// 大きい鉄塊鬼はゆっくり大股、小さく速い者は小刻みになる。amp は足の前後の振れ幅（λ/4。描く側は足の前後 amp×u・膝 knee×u、3D の脚の回転 rot×u）
export const REAL_G = 9.42;
export const natStride = (v, L) => 2.3 * L * Math.pow(v * v / (REAL_G * L), 0.3);
const bip = (type, L, lift, kneeK, rot0) => { const amp = natStride(ENEMIES[type].speed, L) / 4; return { L, amp, lift, knee: amp * kneeK, rot: rot0 * amp / L }; };
export const BIPED = { ghoul: bip('ghoul', 0.74, 0.08, 0.9, 1.48), skeleton: bip('skeleton', 0.8, 0.08, 0.91, 1.8), brute: bip('brute', 0.88, 0.07, 0.8, 1.76) };
// 3D の二本足の雑魚の脚（腿・すね・足先、膝は前へ曲がる）: D＝腰の付け根から足首までの高さ、a・b＝腿・すねの元の長さ、heel＝かかとを上げるときの足首の上がり。
// 足首は 2D と同じ前後 amp·u・上がり h へ 2 本の骨の逆運動学で置く（以前は脚 1 本の回転で、接地の端で足首が 15〜27cm 浮き床を滑った）。
// 振れの端でも届くよう、骨の長さは √(D²+amp²) の 1.01 倍になるまで伸ばす（接地のまん中で膝が少し曲がる）。
const bip3 = (type, D, a, b, heel) => { const amp = BIPED[type].amp, k = Math.max(1, 1.01 * Math.hypot(D, amp) / (a + b)); return { D, a: a * k, b: b * k, heel, amp }; };
export const BIPED3 = { ghoul: bip3('ghoul', 0.73, 0.38, 0.35, 0.12), skeleton: bip3('skeleton', 0.78, 0.4, 0.38, 0.11), brute: bip3('brute', 0.82, 0.43, 0.39, 0.2) };
// 腰の付け根から見た足首 (x, y)（y は上向き・負）へ、腿の回転 th とすねの曲げ kn（負で膝が前）を返す。届かないときは足首の向きへまっすぐ伸ばす
export function legIK2(x, y, a, b) {
  const d = Math.min(Math.hypot(x, y), (a + b) * 0.99999), phi = Math.atan2(x, -y);
  const al = Math.acos(Math.max(-1, Math.min(1, (a * a + d * d - b * b) / (2 * a * d)))), ga = Math.acos(Math.max(-1, Math.min(1, (a * a + b * b - d * d) / (2 * a * b))));
  return { th: phi + al, kn: -(Math.PI - ga) };
}
// bipedLegs の 1 本（u・h・heel・roll）から 3D の脚の角度: th（腿）・kn（すね）・ft（足先、すねに対して）
export function bipedLeg3(type, L) { const B = BIPED3[type], J = legIK2(B.amp * L.u, -B.D + L.h + B.heel * L.heel, B.a, B.b); return { ...J, ft: -L.roll - J.th - J.kn }; }
export function bipedLegs(e, A, footAmp, lift, walking = true) {
  if (!walking) return [{ u: 0, h: 0, roll: 0, heel: 0 }, { u: 0, h: 0, roll: 0, heel: 0 }];
  const stride = 4 * footAmp * (A.size ?? 1), d = A.walk * (e.face || 1) / 2.2; // 大きい個体は歩幅も大きい（絵の倍率と同じ。足は床で止まる）
  return [0, 0.5].map((o) => { const u = ((d / stride + o) % 1 + 1) % 1;
    if (u < 0.5) { const s = u * 2, roll = footRoll(s, true); return { u: 1 - 4 * u, h: 0, roll, heel: Math.max(0, Math.sin(roll)) }; }
    const v = (u - 0.5) * 2; return { u: -1 + 2 * ease(v), h: lift * (A.liftK ?? 1) * Math.sin(Math.PI * v), roll: footRoll(v, false), heel: 0 }; });
}
// 足の転がり（+ でつま先が下・かかとが上）。接地: かかとから着いて（つま先が上 −0.4）→ 0.2 で平ら → 0.7 からかかとを上げ、つま先を軸に蹴り出す（+0.6）。
// 振り出し: 蹴った足を戻し（0.3 までに平ら）、0.7 からつま先を上げて次のかかと着きに備える。heel は接地中にかかとを上げるぶん（足の長さ×heel だけ足首を上げると、つま先が床に残る）
export function footRoll(s, stance) {
  if (stance) return s < 0.2 ? -0.4 * (1 - ease(s / 0.2)) : s > 0.7 ? 0.6 * ease((s - 0.7) / 0.3) : 0;
  return s < 0.3 ? 0.6 * (1 - ease(s / 0.3)) : s > 0.7 ? -0.4 * ease((s - 0.7) / 0.3) : 0;
}
// 足先を描く点: 足首 [x, y]（y は上向き、heel のぶん持ち上げる前）から、つま先を前へ F だけ伸ばす。返すのは [足首, つま先]
export function footPts(ax, ay, L, F) { const ay2 = ay + F * L.heel; return [[ax, ay2], [ax + F * Math.cos(L.roll), ay2 - F * Math.sin(L.roll)]]; }
// 牙獣の脚の順（[後・手前, 後・奥, 前・手前, 前・奥] の 1 周期の中の遅れ）。歩きは実物の四足の歩き（後左→前左→後右→前右、1/4 ずつ）、
// 突進は駆け足（後ろの 2 本がほぼ同時に蹴り、半周期後に前の 2 本）。脚は進んだ距離で回す（向きに進むと進み、後ずさりでは逆に回る）
export const BEAST_GAIT = { walk: [0, 0.5, 0.25, 0.75], gallop: [0, 0.1, 0.5, 0.6] };
// 脚は接地（duty の割合）の間は床に止まり（体の進む速さで後ろへ下がる）、残りで持ち上げて前へ戻す。歩幅は二本足と同じ相似則（腰の高さ BEAST.L）。
// 返すのは 4 本の { dx: 足先の前後（u）, h: 足先の上がり, load: 接地中の体重のかかり 0〜1 } と、胴の上下 bob・前後の傾き pitch（+ で頭が上がる）。
// 駆け足は後ろ足で蹴る間は頭が上がり（背が伸び）、前足で受ける間は頭が下がる（背が縮む）。全部の脚が宙にある瞬間に胴がいちばん高い
export const BEAST = { L: 0.55, walk: { duty: 0.65, v: 0.8, lift: 0.07, bob: 0.015, pitch: 0.03, flex: 0.006 }, gallop: { duty: 0.3, lift: 0.16, bob: 0.07, pitch: 0.16, flex: 0.06 } }; // flex: 背骨のしなり（u、+ で背が丸まる）
BEAST.walk.stride = natStride(BEAST.walk.v, BEAST.L); BEAST.gallop.stride = natStride(ENEMIES.beast.speed, BEAST.L);
// 歩くボス（墓守・炎騎士）の脚: 二本足の雑魚と同じ相似則の歩幅で、進んだ距離で回す（以前は時刻で回していて、立ち止まっても脚が動き・歩くと足が床を滑った）。
// core が b.gait（周期の位置）と b.gaitAmp（足の前後の振れ幅、速さが変わると 0.08 秒ほどで寄る）を持つ。L は腰の高さ。突進の歩幅は脚の長さの 1.8 倍で頭打ち（宙に浮く走り）
export const BOSS_GAIT = { gravekeeper: { L: 1.2, lift: 0.2 }, flameknight: { L: 1.1, lift: 0.15 } };
export const bossStride = (type, v) => { const G = BOSS_GAIT[type]; return Math.min(natStride(v, G.L), 1.8 * G.L); };
export function bossLegs(b) {
  const G = BOSS_GAIT[b.type], amp = b.gaitAmp || 0, ph = b.gait || 0, k = Math.min(1, amp / (bossStride(b.type, 1) / 4)); // k: 歩きの振れ幅に対する割合（止まると 0）
  return [0, 0.5].map((o) => { const u = ((ph + o) % 1 + 1) % 1;
    if (u < 0.5) return { x: amp * (1 - 4 * u), h: 0 };                          // 接地: 足は床に止まり、体が進むぶん後ろへ
    const v = (u - 0.5) * 2; return { x: amp * (-1 + 2 * ease(v)), h: G.lift * Math.min(1, k) * Math.sin(Math.PI * v) }; }); // 振り出し: 持ち上げて前へ
}
// 足音を鳴らす脚（core.js の beastStep）: 歩きは全部、駆け足は後ろ・前の対の先に着く脚
export const BEAST_STEP = { walk: [0, 1, 2, 3], gallop: [0, 2] };
// 胴の背骨のしなりの形: x（体の前後 u）での持ち上がり。胴のまん中（x −0.05）で flex、肩・腰（±0.75）で 0
export const beastArch = (flex, x) => (flex || 0) * Math.max(0, 1 - ((x + 0.05) / 0.75) ** 2);
export function beastLegs(e, A) {
  const ch = e.st === 'charge', G = ch ? BEAST.gallop : BEAST.walk, d = A.walk * (e.face || 1) / 2.2, E = G.duty * G.stride;
  const legs = (ch ? BEAST_GAIT.gallop : BEAST_GAIT.walk).map((o) => {
    const c = ((d / G.stride - o) % 1 + 1) % 1;
    if (c < G.duty) { const s = c / G.duty; return { dx: E / 2 - s * E, h: 0, load: Math.sin(Math.PI * s), sw: 0 }; }
    const v = (c - G.duty) / (1 - G.duty); return { dx: -E / 2 + E * ease(v), h: G.lift * Math.sin(Math.PI * v), load: 0, sw: Math.sin(Math.PI * v) * (ch ? 1 : 0.7) };
  });
  const hind = legs[0].load + legs[1].load, front = legs[2].load + legs[3].load;
  legs.bob = G.bob * (0.5 - (hind + front) / 2); legs.pitch = G.pitch * (hind - front) / 2;
  // 背骨のしなり（2026-12-12）: 後ろ足が前・前足が後ろ（脚を体の下へ集める）ほど背が丸まり（+）、後ろ足が後ろ・前足が前（伸びる）ほど反る（−）
  legs.flex = G.flex * Math.max(-1, Math.min(1, (legs[0].dx + legs[1].dx - legs[2].dx - legs[3].dx) / (2 * E)));
  return legs;
}
// 牙獣の脚の関節（2D・3D 共通）: 付け根 hip → 肘／膝 j1 → 手首／飛節 j2 → 足先 paw の 3 節。いちばん下の節（中手・中足）は
// 接地中は前足が真っすぐ立ち・後ろ足は飛節が後ろへ傾き、振り出し（sw 0〜1）で前足は手首を前へ折って足先を後ろへ巻き込み、後ろ足は飛節を深く曲げる。
// 上の 2 節は 2 本の骨の逆運動学で解き、前足の肘は後ろ・後ろ足の膝は前へ出す（犬・猫の形）。足先は呼ぶ側の位置のまま動かさない
export const BEAST_LEG = { a: 0.3, b: 0.27, c: 0.18, hock: 0.32, curl: 1.25, fold: 0.7, follow: 0.6 };
// 肩甲骨と骨盤の回転（2026-12-12）: 四足の脚の付け根は胴に固定の点ではなく、前足は肩甲骨ごと、後ろ足は骨盤の傾きで、
// 足先が前へ出ると付け根も前・下へ、後ろへ蹴ると後ろ・上へ動く（前足のほうが大きい）。swing＝足先の前後 / reach で −1〜1
export const SCAP = { front: [0.07, 0.035], back: [0.035, 0.02], reach: 0.35 };
export function scapShift(hip, paw, front) {
  const g = front ? SCAP.front : SCAP.back, s = Math.max(-1, Math.min(1, (paw[0] - hip[0]) / SCAP.reach));
  return [hip[0] + g[0] * s, hip[1] - g[1] * s];
}
export function beastLegJoints(hip0, paw, front, sw = 0) {
  const hip = scapShift(hip0, paw, front);
  const B = BEAST_LEG, line = B.follow * Math.atan2(hip[0] - paw[0], hip[1] - paw[1]) * (1 - sw); // 足先が付け根から遠い間は下の節も脚の線の方へ傾ける
  const th = line + (front ? B.curl * sw : -B.hock - B.fold * sw);
  const j2 = [paw[0] + B.c * Math.sin(th), paw[1] + B.c * Math.cos(th)];
  const dx = j2[0] - hip[0], dy = j2[1] - hip[1], d0 = Math.hypot(dx, dy) || 1e-6, d = Math.min(B.a + B.b - 1e-4, Math.max(Math.abs(B.a - B.b) + 1e-4, d0));
  const al = Math.acos((B.a * B.a + d * d - B.b * B.b) / (2 * B.a * d)), base = Math.atan2(dy, dx), an = base + (front ? -al : al);
  // 付け根から j2 へ下向きの線に対して、前足は肘を後ろ（−x 側）・後ろ足は膝を前（+x 側）へ
  const j1 = [hip[0] + B.a * Math.cos(an), hip[1] + B.a * Math.sin(an)];
  if (d0 > d) { // 届かないとき（駆け足の大股）は脚を付け根から足先への 1 本の線に伸ばし切る（足先は動かさない）
    const px = paw[0] - hip[0], py = paw[1] - hip[1], L = Math.hypot(px, py) || 1e-6, ux = px / L, uy = py / L, s1 = Math.min(B.a, L * B.a / (B.a + B.b + B.c)), s2 = Math.min(B.a + B.b, L * (B.a + B.b) / (B.a + B.b + B.c));
    j1[0] = hip[0] + ux * s1; j1[1] = hip[1] + uy * s1; j2[0] = hip[0] + ux * s2; j2[1] = hip[1] + uy * s2;
  }
  return [hip, j1, j2, paw];
}
export const SMEAR_T = 0.06;
// 個体差（同じ種類でも 1 体ずつ違う）: core が出現時に乱数で決める e.phase から、猫背の深さ（足元を支点に前へ傾ける・二本足の 4 種だけ）・
// 足の上げ方（すり足〜高く上げる）・待機の揺れの拍を決める（見た目だけ・決定的。歩幅は相似則のままなので足は滑らない）
export const QUIRK_TYPES = { ghoul: 1, skeleton: 1, brute: 1, caster: 1 };
export const QUIRK = { size: [0.9, 1.1], tone: [0.86, 1.1], warm: 0.08 };
export function enemyQuirk(e) {
  const ph = e.phase || 0, h = (k) => { const x = Math.sin(ph * 12.9898 + k * 78.233) * 43758.5453; return x - Math.floor(x); };
  const q = QUIRK_TYPES[e.type], b = q ? QUIRK.tone[0] + (QUIRK.tone[1] - QUIRK.tone[0]) * h(5) : 1, w = q ? QUIRK.warm * (2 * h(6) - 1) : 0;
  return { lean: q ? -0.05 + 0.17 * h(1) : 0, lift: 0.7 + 0.6 * h(2), tempo: 0.8 + 0.45 * h(3),
    size: q ? QUIRK.size[0] + (QUIRK.size[1] - QUIRK.size[0]) * h(4) : 1, // 背の高さ（絵ごと拡大。歩幅も同じ倍率にして足は滑らない）
    tint: [b * (1 + w), b, b * (1 - w)] }; // 色の明るさと暖かさ（赤と青を逆へ）
}
export const HIT_KNOCK = 0.14, HIT_JIT = 0.035;
// 倒しきれない当たりの本当の押し戻し（core.js が e.x を動かす）: d u を t 秒で、重さの係数 w を掛ける（飛ぶ・浮く・据え置きの敵は 0）。
// 壁・足場の端の手前で止まる。描く側は残りの距離 e.kbLeft を先に足すので、当たった瞬間に押された所へ跳んで見える
export const KNOCK = { d: 0.22, t: 0.1, w: { ghoul: 1, skeleton: 1, brute: 0.35, beast: 0.6 } };
// 雑魚の視線（見た目だけ）: 二本足の 3 種は、前にいる騎士へ首を上下に向ける（core の enemyGaze が e.gaze を寄せる。+ で上）
export const GAZE = { types: { ghoul: 1.5, skeleton: 1.6, brute: 2.0 }, range: 9, max: [-0.6, 0.7], rate: 5, eye: 1.2 };
export function gazeTarget(e, px, py) {
  const H = GAZE.types[e.type]; if (H == null || e.dead) return 0;
  const dx = (px - e.x) * (e.face || 1); if (dx < 0.2 || dx > GAZE.range) return 0; // 背中側・遠すぎる騎士は見ない
  return Math.max(GAZE.max[0], Math.min(GAZE.max[1], Math.atan2(py + GAZE.eye - (e.y + H * (enemyQuirk(e).size ?? 1)), dx)));
}
export function enemyAnim(e, time) {
  const Q = enemyQuirk(e);
  const wind = e.st === 'windup' || e.st === 'warn' || e.st === 'cast' || e.st === 'bubble' || e.st === 'chargeWind' || e.st === 'slamWind';
  const w = wind ? Math.min(1, e.t / 0.5) : 0;
  return {
    antic: wind && !e.dead ? ANTIC * w * w * (3 - 2 * w) : 0,                              // 溜めの沈み込み（0〜1.3）
    smear: !e.dead && STRIKE[e.type] === e.st && e.t < SMEAR_T ? 1 - e.t / SMEAR_T : 0,  // 攻撃の出だし（1→0）
    wind: wind ? Math.min(1, e.t / 0.5) : 0,
    shake: wind ? Math.sin(time * 60) * 0.03 * Math.min(1, e.t / 0.3) : 0,
    flash: e.hitT > 0 ? e.hitT / 0.12 : 0,
    // 当たりの押し戻しと震え（見た目だけ）: 当たった瞬間に打たれた向きへ HIT_KNOCK だけずれて 0.12 秒で戻り、その間（ヒットストップ中も実時間で）細かく震える。
    // 値は向きに対して前が + の体の座標（描画側は足元を原点にそのまま足す）
    knock: e.dead || !(e.hitT > 0 || e.kbLeft > 0) ? 0 : (e.kick || 0) * (e.face || 1) * ((e.hitT > 0 ? HIT_KNOCK * ease(e.hitT / 0.12) : 0) + (e.kbLeft || 0)),
    jit: e.hitT > 0 && !e.dead ? HIT_JIT * Math.sin(time * 95) * (e.hitT / 0.12) : 0,
    walk: (e.x * 2.2) + (e.phase || 0),
    bob: Math.sin(time * 3 * Q.tempo + (e.phase || 0)),
    lean: e.dead ? 0 : Q.lean, liftK: Q.lift, size: Q.size, tint: Q.tint, // 個体差
    dead: e.dead ? Math.min(1, e.deadT / 0.6) : 0,
    gaze: e.dead ? 0 : e.gaze || 0, // 騎士を目で追う首の上下（rad、+ で上）
  };
}

// ボスの予兆の光（2D・3D 共通）。溜めの状態ごとに色を決め、溜めるほど強く速く脈打つ。攻撃が出た瞬間は閃光（描画側が状態の切り替わりで出す）
// 色は予兆の音（sfx.js の BOSS_CUE）と同じ組み分け: 突進・叩きつけ＝橙、術＝紫、急降下・羽根＝白青、水面＝水色、斬撃・薙ぎ払い＝赤、召喚＝緑、瞬間移動＝青紫
// 色は色覚の違い（1 型・2 型・3 型の模擬、tools/cvd.js）でも互いに見分けられる組（CIELAB の差 ΔE 25 以上）。
// 以前の色は 1 型で術の紫と瞬間移動の青紫が ΔE 4.4、2 型で突進の橙と斬撃の赤が 12 しか離れていなかった
export const TELL_COL = { orange: [255, 140, 0], purple: [210, 110, 255], white: [250, 245, 255], water: [120, 180, 200], red: [255, 20, 60], green: [60, 255, 140], warp: [40, 80, 255] };
export const BOSS_TELL = {
  chargeWind: TELL_COL.orange, slamWind: TELL_COL.orange,
  fanWind: TELL_COL.purple, ringWind: TELL_COL.purple, ballWind: TELL_COL.purple, waveWind: TELL_COL.purple, boltWind: TELL_COL.purple,
  diveWind: TELL_COL.white, featherWind: TELL_COL.white, rainWind: TELL_COL.white, ripple: TELL_COL.water, geyserWind: TELL_COL.water,
  slashWind: TELL_COL.red, eruptWind: TELL_COL.orange, sweepWind: TELL_COL.red, boneWind: TELL_COL.purple, quakeWind: TELL_COL.orange, hellWind: TELL_COL.red, summon: TELL_COL.green, lanternWind: TELL_COL.green, warpOut: TELL_COL.warp,
};
export function bossTell(b, time) {
  const col = b && !b.dead && BOSS_TELL[b.st];
  if (!col) return null;
  const k = Math.min(1, b.t / 0.8), rate = 6 + 18 * k;
  return { col, k, pulse: 0.55 + 0.45 * Math.sin(time * rate), r: 1.2 + 1.3 * k };
}

// 着地の沈みの形（1→0→少し負→0）。core の landD の前 LAND_MAIN の間で沈みから戻り、残りで行き過ぎて（LAND_OVER）戻る
export const LAND_MAIN = 0.62, LAND_OVER = 0.22;
export function landEnv(p) {
  if (!(p.landT > 0)) return 0;
  const s = 1 - p.landT / (p.landD || 0.12);
  return s < LAND_MAIN ? 1 - s / LAND_MAIN : -LAND_OVER * Math.sin(Math.PI * (s - LAND_MAIN) / (1 - LAND_MAIN));
}
// 踏み切り・着地の伸び縮み（足元を支点にした縦の倍率）。踏み切りの 0.12 秒は大きく伸ばし、着地はつぶす
export function knightStretch(p) {
  const kick = p.state === 'jump' && p.st < 0.12 && p.vy > 0 ? 1 - p.st / 0.12 : 0;
  const up = p.state === 'jump' ? Math.max(0, Math.min(1, p.vy / 9)) : 0;
  const land = landEnv(p) * Math.min(1.3, p.landK ?? 1); // 揺り戻しの間は負（少し伸びる）
  return 1 + kick * 0.16 + up * 0.05 - land * 0.15;
}

// ボスごとのやられ方（2D・3D 共通）。d=0→1（2.4 秒）。足元を支点にした変形を返す
// 顔の向きで左右反転した手元の座標で返す（dx は前が正、rot は y 上向きの数学の向きで正＝後ろへ倒れる。y を反転した 2D の canvas では -rot で回す）。sx, sy: 倍率、alpha: 不透明度
export function bossDeath(type, deadT, time = 0) {
  const d = Math.min(1, deadT / 2.4), e = (k) => k * k * (3 - 2 * k), sh = Math.sin(time * 50) * 0.08 * (1 - d) * Math.min(1, deadT * 4);
  const X = { dx: sh, dy: 0, rot: 0, sx: 1, sy: 1, alpha: 1 };
  if (type === 'gravekeeper') { // 膝から崩れて仰向けに倒れ、墓穴へ沈む
    const fall = e(Math.min(1, Math.max(0, (deadT - 0.4) / 0.9)));
    X.rot = fall * 1.35; X.sy = 1 - 0.15 * Math.min(1, deadT / 0.4); X.dy = -Math.max(0, deadT - 1.5) * 0.9; X.alpha = 1 - Math.max(0, deadT - 1.8) / 0.6;
  } else if (type === 'witch') { // くるくる回りながら落ちる
    X.rot = deadT * deadT * 4; X.dy = -4.5 * d * d; X.dx = Math.sin(deadT * 6) * 0.5 * d; X.alpha = 1 - d * 0.8;
  } else if (type === 'riverbeast') { // 揺れながら水へ沈む
    X.dy = -3.2 * e(d); X.rot = Math.sin(deadT * 7) * 0.12; X.alpha = 1 - Math.max(0, d - 0.6) / 0.4;
  } else if (type === 'warden') { // 羽ばたきが止まり、きりもみで落ちる
    X.dy = -5 * Math.max(0, deadT - 0.3) ** 2 * 0.5; X.rot = Math.max(0, deadT - 0.3) * 1.6; X.alpha = 1 - Math.max(0, d - 0.55) / 0.45;
  } else if (type === 'flameknight') { // 片膝をつき、前へうなだれて燃え尽きる
    const k = e(Math.min(1, deadT / 0.6)); X.sy = 1 - 0.32 * k; X.rot = -0.3 * k; X.alpha = 1 - Math.max(0, deadT - 1.4) / 1.0;
  } else if (type === 'lord') { // 浮き上がって震え、渦に吸い込まれて縮む
    X.dy = 0.8 * e(Math.min(1, deadT / 1.2)); X.dx = Math.sin(time * 70) * 0.12 * Math.min(1, deadT); const s = 1 - e(Math.max(0, (deadT - 1.2) / 1.2)); X.sx = s * (1 + 0.15 * Math.sin(time * 30)); X.sy = s; X.rot = Math.max(0, deadT - 1.2) * 3;
  } else { X.alpha = 1 - d * 0.85; X.dy = -d * 0.6; X.rot = d * 0.25; }
  X.alpha = Math.max(0, Math.min(1, X.alpha));
  return X;
}
// ボスの登場の見せ場（t = 登場からの秒、0〜INTRO_T。2D・3D 共通。clip は足元より下を隠す＝地面・水面から出てくる）
export const INTRO_T = 1.8;
export function bossIntro(type, t) {
  const e = (k) => { k = Math.max(0, Math.min(1, k)); return k * k * (3 - 2 * k); }, X = { dx: 0, dy: 0, rot: 0, sx: 1, sy: 1, alpha: 1, clip: false, fx: null, fk: 0, fy: 0 };
  if (!(t >= 0) || t >= INTRO_T) return X;
  t = Math.max(0, t - 0.4) * INTRO_T / (INTRO_T - 0.4); // 最初の 0.4 秒はカメラがボスの間へ寄る間なので「出る前」の姿で待つ
  if (type === 'gravekeeper') { // 墓土を割って這い上がり、肩を震わせる
    const k = e(t / 1.1); X.dy = -2.3 * (1 - k); X.clip = true; X.rot = Math.sin(t * 22) * 0.06 * (1 - k); X.sy = 1 + 0.08 * Math.sin(Math.max(0, t - 1.1) * 14) * Math.max(0, 1 - (t - 1.1) * 2.5) * (t > 1.1);
    X.fx = 'dirt'; X.fk = Math.max(0, 1 - Math.abs(t - 0.5) / 0.7);
  } else if (type === 'witch') { // 夜空から弧を描いて急降下し、くるりと止まる
    const k = e(t / 1.2), r = 1 - k; X.dx = -7 * r; X.dy = 5 * r * r; X.rot = -0.5 * r + Math.sin(t * 9) * 0.05 * r; X.alpha = Math.min(1, t / 0.3);
    X.fx = 'trail'; X.fk = r;
  } else if (type === 'riverbeast') { // 水面を割って高く跳ね、しぶきを上げて水へ戻る（ふだんは水の中にいるので跳ねて姿を見せる）
    const k = Math.min(1, t / 1.6); X.dy = 6.8 * Math.sin(Math.PI * k) ** 0.8; X.fy = 3; X.rot = (k - 0.5) * 0.9; X.sy = 1 + 0.15 * Math.cos(Math.PI * k); X.sx = 1 / X.sy;
    X.fx = 'splash'; X.fk = Math.max(0, 1 - Math.min(t, Math.abs(t - 1.6)) / 0.45);
  } else if (type === 'warden') { // 天井から落ちてきて着地でつぶれ、羽根を広げる
    const k = Math.min(1, t / 0.75); X.dy = 7 * (1 - k * k);
    if (t > 0.75) { const a = t - 0.75, sq = Math.exp(-a * 6) * Math.cos(a * 18); X.sy = 1 - 0.3 * sq; X.sx = 1 + 0.2 * sq; }
    X.fx = 'dust'; X.fk = t > 0.75 ? Math.max(0, 1 - (t - 0.75) / 0.7) : 0;
  } else if (type === 'flameknight') { // 片膝から立ち上がり、剣に火が走る
    const k = e((t - 0.3) / 0.9); X.sy = 0.7 + 0.3 * k; X.rot = -0.3 * (1 - k); X.alpha = Math.min(1, 0.4 + t);
    X.fx = 'ignite'; X.fk = e((t - 0.6) / 0.6) * (1 - Math.max(0, (t - 1.5) / 0.3));
  } else if (type === 'lord') { // 闇の渦から細い影が広がって実体になる
    const k = e(t / 1.3); X.sx = 0.08 + 0.92 * k; X.sy = 1 + 0.35 * (1 - k); X.dy = 0.6 * (1 - k); X.alpha = Math.min(1, t / 0.9) * (0.75 + 0.25 * Math.sin(t * 40) * (1 - k) + 0.25 * k);
    X.fx = 'vortex'; X.fk = 1 - e((t - 1.0) / 0.8);
  }
  X.alpha = Math.max(0, Math.min(1, X.alpha));
  return X;
}
// ボスのやられで落とす持ち物（2D の破片）: [形, 数, 色]
// 雑魚のやられ方の残骸 [形, 数, 色]（2D・3D 共通）: 骨がばらばらに崩れる・兜が転がる・仮面が落ちる・石が割れる・鎧の板が飛ぶ・沼の飛沫・毛の房・翼の切れ端
export const ENEMY_DROPS = {
  skeleton: [['skull', 1, '#ece4cc'], ['bone', 5, '#e2d8bc'], ['helm', 1, '#8a949e']],
  ghoul: [['rag', 4, '#3d2f3a'], ['clod', 6, '#5a4632'], ['bone', 1, '#cfc6a8']],
  imp: [['wing', 2, '#4a1a3e'], ['horn', 2, '#f0dcb0']],
  beast: [['tuft', 6, '#3a2c34'], ['horn', 2, '#f4ecd6']],
  caster: [['mask', 1, '#e8dcc0'], ['rag', 5, '#5a3590'], ['gem', 1, '#d8a0ff']],
  hopper: [['drop', 10, '#8ad06a'], ['drop', 6, '#d8f0a0']],
  brute: [['plate', 4, '#8a949e'], ['helm', 1, '#6c7680'], ['clod', 4, '#5a4a4a']],
  turret: [['rock', 9, '#8d8a96'], ['rock', 5, '#4c4a56'], ['gem', 2, '#ffb040']],
};
export const BOSS_DROPS = {
  gravekeeper: [['shovel', 1, '#8a7a66'], ['clod', 8, '#5a4632'], ['skull', 1, '#ece4cc']],
  witch: [['hat', 1, '#3a2456'], ['rag', 5, '#5a3590'], ['gem', 2, '#d8a0ff']],
  riverbeast: [['drop', 14, '#7ac8ff'], ['scale', 8, '#3c7a6a']],
  warden: [['feather', 14, '#d8d0e0'], ['feather', 6, '#6a6080']],
  flameknight: [['sword', 1, '#c8ccd8'], ['plate', 5, '#5a4a4a'], ['gem', 2, '#ff9040']],
  lord: [['crown', 1, '#e8c060'], ['gem', 6, '#b060ff'], ['rag', 4, '#2a1040']],
};
{ const k = CROUCH_KEYS[2], P = { hipY: k[1], bob: 0, lean: k[6], squash: k[7], head: 0, armF: [0.6, -0.9], armB: [0.2, -1.2], twist: 0 }; crouchBalance(P, HEEL.crouch); CROUCH_HIPX = P.hipX; }
