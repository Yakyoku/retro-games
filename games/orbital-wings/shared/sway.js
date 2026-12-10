// 揺れ物のばね（見た目だけ）。目標の値へ遅れて追いつき、少し行き過ぎてから収まる。2D・3D・計測（tests/motion.mjs）が同じ式を使う。
// f: 揺れの速さ（1 秒あたりの往復）、z: 減衰（1 で行き過ぎなし。0.45 で 1 回少し行き過ぎて約 0.5 秒で収まる）
export const SWAY = { flameF: 2.2, flameZ: 0.45, bendPerVy: 0.35, lenF: 3, lenZ: 0.5 };
export function spring(st, key, target, dt, f, z) {
  const w = 2 * Math.PI * f;
  if (st[key] === undefined) { st[key] = target; st[key + 'v'] = 0; }
  let x = st[key], v = st[key + 'v'];
  const n = Math.max(1, Math.ceil(Math.min(dt, 0.1) / (1 / 240))), h = Math.min(dt, 0.1) / n;
  for (let i = 0; i < n; i++) { v += (-w * w * (x - target) - 2 * z * w * v) * h; x += v * h; }
  st[key] = x; st[key + 'v'] = v;
  return x;
}
// 自機の推進炎: 上下に動くと炎が動きと逆へなびき（曲がり）、止まると揺れて収まる。長さも加減速に遅れて伸び縮みする
export function flameSway(st, vy, lenTarget, dt) {
  return {
    bend: spring(st, 'fb', vy * SWAY.bendPerVy, dt, SWAY.flameF, SWAY.flameZ),
    len: spring(st, 'fl', lenTarget, dt, SWAY.lenF, SWAY.lenZ),
  };
}
// 自機の見た目の重さ（位置は慣性なしのまま。操作の正確さを優先）:
// 傾きはばねで遅れて寄り、止まると小さく戻る。前後の加減速の瞬間に機首がわずかに上下する。速さの段階で傾きが深くなる
export const HEFT = { tiltF: 2.6, tiltZ: 0.6, base: 0.8, perSpeed: 0.12, pitchK: 0.16, slowRate: 6 };
export function shipHeft(st, vx, vy, speedMul, dt) {
  if (st.ht === undefined) { st.ht = 0; st.htv = 0; }   // 最初は水平から
  const k = Math.min(1, HEFT.base + HEFT.perSpeed * Math.max(0, speedMul - 1));
  const tilt = Math.max(-1, Math.min(1, spring(st, 'ht', -vy * k, dt, HEFT.tiltF, HEFT.tiltZ)));
  st.vs = st.vs === undefined ? vx : st.vs + (vx - st.vs) * (1 - Math.exp(-HEFT.slowRate * Math.min(dt, 0.1)));
  return { tilt, pitch: HEFT.pitchK * (vx - st.vs), k };
}
// 二脚の敵（ウォーカー）の胴とアンテナ（見た目だけ）: 胴は進む向きへ少し前のめりで、止まる・向きを変える時に遅れて揺れて戻る。
// 跳ぶ・着地の上下は胴が腰より少し遅れて追う。アンテナは胴の動きと逆へしなって、細かく揺れて収まる
export const WALKER_SWAY = { leanPerSpeed: 0.035, leanMax: 0.14, leanF: 2.2, leanZ: 0.32, bodyF: 3.2, bodyZ: 0.45, antF: 3.6, antZ: 0.14, antK: 0.5, antMax: 0.35 };
export function walkerSway(st, vxs, by, dt) {
  const W = WALKER_SWAY, lt = Math.max(-W.leanMax, Math.min(W.leanMax, -vxs * W.leanPerSpeed));
  const lean = spring(st, 'wl', lt, dt, W.leanF, W.leanZ);
  const prevB = st.wb === undefined ? by : st.wb, b = spring(st, 'wb', by, dt, W.bodyF, W.bodyZ);
  const vb = (b - prevB) / Math.max(dt, 1e-3), lv = st.wlv || 0;
  // アンテナの目標: 胴の傾きの速さ・上下の速さの逆向き（慣性で後ろへ残る）
  const at = Math.max(-W.antMax, Math.min(W.antMax, -lv * W.antK * 0.3 - lean * 1.2 - vb * 0.04));
  const ant = spring(st, 'wa', at, dt, W.antF, W.antZ);
  return { lean, by: b, ant };
}
// 着地の沈み込み（見た目だけ）: 落ちる速さに比例して深く・長く沈む。平らな所への跳び（着地 9 単位/秒）で深さ 1・長さ 0.2 秒
export const LANDING = { ref: 9, min: 0.5, max: 1.8, dur: 0.2 };
export function landSquash(st, air, vyAbs, dt) {
  if (air) { st.lv = vyAbs; st.was = true; }
  else if (st.was) { st.was = false; st.k = Math.max(LANDING.min, Math.min(LANDING.max, (st.lv || LANDING.ref) / LANDING.ref)); st.t = 0; }
  if (st.k === undefined) return { k: 0, sq: 0 };
  st.t = (st.t || 0) + Math.min(dt, 0.1);
  const T = LANDING.dur * st.k, u = st.t / T;
  return { k: st.k, sq: u >= 1 ? 0 : st.k * Math.sin(Math.PI * Math.min(1, u * 1.6)) * (1 - u) * 1.6 };   // 早く沈んでゆっくり戻る
}
// 面クリアの回転の「ため・本動作・余韻」（見た目だけ。clearTimer は tick）:
// 28〜40 ため（少し沈んで機首を上げる）→ 40〜100 回転（本動作）→ 100〜114 余韻（少し浮いて揺れて戻る）
export const ROLL = { pre: 28, start: 40, end: 100, post: 114, dip: 0.18, nose: 0.1, lift: 0.1 };
export function rollPhases(ct) {
  const R = ROLL;
  if (ct >= R.pre && ct < R.start) { const u = (ct - R.pre) / (R.start - R.pre), s = Math.sin(u * Math.PI * 0.5); return { phase: 'ため', dy: -R.dip * s, pitch: R.nose * s }; }
  if (ct >= R.start && ct < R.end) { const u = (ct - R.start) / (R.end - R.start), back = 1 - Math.min(1, u * 4); return { phase: '回転', dy: -R.dip * back, pitch: R.nose * back }; }
  if (ct >= R.end && ct < R.post) { const u = (ct - R.end) / (R.post - R.end); return { phase: '余韻', dy: R.lift * Math.sin(u * Math.PI * 1.5) * (1 - u), pitch: -0.05 * Math.sin(u * Math.PI * 2) * (1 - u) }; }
  return { phase: '', dy: 0, pitch: 0 };
}
// 動く先端の揺れ（見た目だけ）: 先端の速さと逆へ遅れてしなり、止まると 1 回少し行き過ぎて約 0.5 秒で収まる。
// 触手の先の目玉（花弁ごと動きの後ろへ伸びる）・ピコ（オプション）の光の尾が使う。位置と当たり判定は変えない
export const TIP_SWAY = { k: 0.09, max: 0.55, f: 2.4, z: 0.3, jump: 0.5 };   // jump: 1 フレームでこれ以上動いたら瞬間移動（出現・画面の端）として速さに数えない
// gain: 伸びの倍率（触手の先はゆっくり動くので 2.2 倍にして画で分かるようにする。12/10）
export const TIP_GAIN = { tentacle: 2.2 };
export function tipSway(st, x, y, dt, gain = 1) {
  const W = TIP_SWAY, d = Math.max(dt, 1e-3);
  const far = st.tx === undefined || Math.hypot(x - st.tx, y - st.ty) > W.jump;
  const vx = far ? 0 : (x - st.tx) / d, vy = far ? 0 : (y - st.ty) / d;
  st.tx = x; st.ty = y;
  let gx = -vx * W.k * gain, gy = -vy * W.k * gain; const m = Math.hypot(gx, gy);
  if (m > W.max) { gx *= W.max / m; gy *= W.max / m; }
  const lx = spring(st, 'tl', gx, dt, W.f, W.z), ly = spring(st, 'tm', gy, dt, W.f, W.z);
  return { lx, ly, m: Math.hypot(lx, ly), a: Math.atan2(ly, lx) };
}
// 強い出来事で機体が押される見た目の重さ（位置・当たり判定は変えない）: ばねに速さを与えて、押されて行き過ぎてから戻る。
// スピードアップを取ると一瞬沈んでから前へ伸びる（機首も下がって上がる）。シールドで弾を受けると後ろへ押される
export const KICK = { f: 3.0, z: 0.42, speedDip: 0.16, speedSurge: 0.2, shield: 0.2, pitchPerVy: 0.03, pitchMax: 0.16 };
const KICK_V = 2 * Math.PI * KICK.f / 0.59;   // 速さ → 行き過ぎの山の高さが A になる係数（減衰 0.42）
export function kickEvent(st, ev) {
  const add = (ax, ay) => { st.kxv = (st.kxv || 0) + ax * KICK_V; st.kyv = (st.kyv || 0) + ay * KICK_V; if (st.kx === undefined) { st.kx = 0; st.ky = 0; } };
  if (ev.t === 'powerup' && ev.item === 'SPEED') add(KICK.speedSurge * 0.6, -KICK.speedDip);
  else if (ev.t === 'shieldhit') add(-KICK.shield, 0);
}
export function shipKick(st, dt) {
  if (st.kx === undefined) return { dx: 0, dy: 0, pitch: 0 };
  const dx = spring(st, 'kx', 0, dt, KICK.f, KICK.z), dy = spring(st, 'ky', 0, dt, KICK.f, KICK.z);
  return { dx, dy, pitch: Math.max(-KICK.pitchMax, Math.min(KICK.pitchMax, st.kyv * KICK.pitchPerVy)) };
}
// 落ちた岩が床に戻った時（撃たれずに消える時）の見た目（2026-12-10）: 岩の重力はルールで軽い（7 単位/秒²、ウォーカーは 22）。
// 重さの違いは「着いた時」に見せる: 大きい岩ほど砂ぼこりが多く高く上がり、画面が揺れる。爆発はしない（床に沈む）
export const ROCK_IMPACT = { s: { dust: 4, up: 1.2, size: 0.7, shake: 0.015, embers: 2 }, m: { dust: 12, up: 2.4, size: 1.3, shake: 0.12, embers: 8 } };
export const rockImpact = (ev) => (ev.kind === 'rock' && !ev.by ? ROCK_IMPACT[ev.size === 'm' ? 'm' : 's'] : null);
// 粘体（ブロブ）の伸び縮み（2026-12-10、見た目だけ）: 動く向きへ速さに比例して伸び、向きや速さが変わると遅れて追い、
// 止まる・曲がる時はゆっくり 2〜3 回揺れて収まる（低い周波数・弱い減衰）。硬い小石（回るだけで形は変わらない）と分ける
export const JELLY = { k: 0.06, max: 0.28, f: 1.3, z: 0.2, idle: 0.03 };
export function blobJelly(st, vxs, vys, dt) {
  const jx = spring(st, 'jx', Math.max(-JELLY.max, Math.min(JELLY.max, vxs * JELLY.k)), dt, JELLY.f, JELLY.z);
  const jy = spring(st, 'jy', Math.max(-JELLY.max, Math.min(JELLY.max, vys * JELLY.k)), dt, JELLY.f, JELLY.z);
  const w = Math.min(JELLY.max * 1.3, Math.hypot(jx, jy));
  return { ang: w > 1e-4 ? Math.atan2(jy, jx) : 0, w };   // ang の向きへ 1+w 倍伸び、直角の向きへ 1-0.8w 倍縮む
}
