// 目の向き（見た目専用）: 注目先へ一瞬で向かず、0.08 秒の反応の遅れ＋回る速さの上限（毎秒 5 rad ≒ 290 度）で追う。
// 大きくずれた時（0.6 rad 超）は速い目の動き（毎秒 14 rad）で一気に寄せる。2D・3D・計測（tests/motion.mjs）が同じ式を使う
export const GAZE = { lag: 0.08, rate: 5, jump: 0.6, jumpRate: 14 };
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
export function gazeAngle(st, ex, ey, tx, ty, dt) {
  const want = Math.atan2(ty - ey, tx - ex);
  dt = Math.min(dt, 0.1);
  if (st.t === undefined) { st.t = want; st.a = want; }
  st.t += wrap(want - st.t) * (1 - Math.exp(-dt / GAZE.lag));            // 反応の遅れ
  const err = wrap(st.t - st.a), r = (Math.abs(err) > GAZE.jump ? GAZE.jumpRate : GAZE.rate) * dt;
  st.a = wrap(st.a + Math.max(-r, Math.min(r, err)));
  return st.a;
}
// 相棒ピコの注目先: 近くのカプセル（7 単位以内）を最優先、なければ前方の近い敵（8 単位以内）、なければ進む向き
export function picoTarget(g, x, y) {
  let best = null, bd = 49;
  for (const c of g.capsules) { const d = (c.x - x) ** 2 + (c.y - y) ** 2; if (d < bd) { bd = d; best = c; } }
  if (best) return { x: best.x, y: best.y, kind: 'capsule' };
  bd = 64;
  for (const e of g.enemies) { if (e.dead || e.boss || e.delay > 0 || e.x < x - 1) continue; const d = (e.x - x) ** 2 + (e.y - y) ** 2; if (d < bd) { bd = d; best = e; } }
  return best ? { x: best.x, y: best.y, kind: 'enemy' } : { x: x + 6, y, kind: 'front' };
}
// ピコの目のずれ（見た目の単位）: 注目先の向きへ、遅れと速さの上限つきで目を寄せる
// 目の向きの動きの大きさ（12/10 0.022・0.03 → 1.5 倍。小さすぎて近づかないと分からなかった。体の縁からははみ出さない）
export const PICO_LOOK = { rx: 0.033, ry: 0.045 };
export const FOUND = { amp: 0.25, rise: 0.06, fall: 0.4 };
export function picoEyes(st, g, x, y, dt) {
  const t = picoTarget(g, x, y), a = gazeAngle(st, x, y, t.x, t.y, dt);
  // 見つけた: カプセルに目が移った瞬間、目を 0.06 秒で 25% 大きく見開き、0.4 秒かけて戻す（12/10）
  if (t.kind === 'capsule' && st.kind !== undefined && st.kind !== 'capsule') st.fs = 0;
  if (st.fs !== undefined) st.fs += Math.min(Math.max(dt, 0), 0.1);
  const s = st.fs, big = s === undefined ? 0 : s < FOUND.rise ? FOUND.amp * s / FOUND.rise : Math.max(0, FOUND.amp * (1 - (s - FOUND.rise) / FOUND.fall));
  if (s !== undefined && s > FOUND.rise + FOUND.fall) st.fs = undefined;
  st.kind = t.kind;
  return { dx: Math.cos(a) * PICO_LOOK.rx, dy: Math.sin(a) * PICO_LOOK.ry, a, kind: t.kind, big };
}
// ウォーカーのバイザーの光（見た目専用）: 自機の向きへ、ボスの目と同じ遅れ・速さの上限で光の点を寄せる。
// 光が動けるのはバイザーの中だけ（横 ±0.15・縦 ±0.06）。自機が後ろにいる時は後ろ寄りの端で止まる
export const VISOR = { rx: 0.15, ry: 0.06 };
export function visorLook(st, ex, ey, tx, ty, dt) {
  const a = gazeAngle(st, ex, ey, tx, ty, dt);
  return { a, ox: Math.cos(a) * VISOR.rx, oy: Math.sin(a) * VISOR.ry };
}
