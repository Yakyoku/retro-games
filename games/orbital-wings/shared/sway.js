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
export const HEFT = { tiltF: 2.6, tiltZ: 0.6, base: 0.8, perSpeed: 0.12, pitchK: 0.09, slowRate: 6 };
export function shipHeft(st, vx, vy, speedMul, dt) {
  if (st.ht === undefined) { st.ht = 0; st.htv = 0; }   // 最初は水平から
  const k = Math.min(1, HEFT.base + HEFT.perSpeed * Math.max(0, speedMul - 1));
  const tilt = Math.max(-1, Math.min(1, spring(st, 'ht', -vy * k, dt, HEFT.tiltF, HEFT.tiltZ)));
  st.vs = st.vs === undefined ? vx : st.vs + (vx - st.vs) * (1 - Math.exp(-HEFT.slowRate * Math.min(dt, 0.1)));
  return { tilt, pitch: HEFT.pitchK * (vx - st.vs), k };
}
