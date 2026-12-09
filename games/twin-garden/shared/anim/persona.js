// キャラごとの歩き方（見た目だけ）。位相は進んだ距離から（gait.js の advanceGait に 1 周の長さを渡す）なので、fps に依らず止まると止まる。
// アカネ（丸）: ぴょこぴょこ跳ねる。0.55 単位で 1 跳ね、弧の高さ h、着地の前後 0.35 の幅でつぶれる。
// ソラ（四角）: 地面すれすれをすべる。1.3 単位で 1 周、上下はほとんどなく（0.012×h/0.12）、左右にゆったり傾く。
export const PERSONA = {
  round: { cycle: 0.55, h: 1, squash: 0.13, contact: 0.24, roll: 0 }, // contact: 着地の前後の位相の幅（周）。前は高さ sin の 0.35 未満で ±0.11 周しかなく、60fps・5 単位/秒（1 フレーム 0.15 周）では 1 フレームだけつぶれて見えた
  square: { cycle: 1.3, h: 0.1, squash: 0, contact: 0, roll: 0.07 },
};
/** kind: 'round'|'square'、ph: 0〜1 の位相、h: 跳ねの高さ（2D 0.14・3D 0.12）。{ y, sx, sy, roll } */
export function personaPose(kind, ph, h, fade = 1) {
  const o = PERSONA[kind] || PERSONA.round, f = ((ph % 1) + 1) % 1;
  // fade（gait.js の strobeFade）: 遅い fps で 1 フレームに大きく位相が進むときは、平均の形へ寄せる（跳ねは平均の高さ 2/π、つぶれ・傾きは 0）
  if (kind === 'square') return { y: o.h * h * (1 + fade * Math.sin(f * 2 * Math.PI)) / 2, sx: 1, sy: 1, roll: o.roll * fade * Math.sin(f * 2 * Math.PI) };
  const s = Math.sin(f * Math.PI), dist = Math.min(f, 1 - f), q = (dist < o.contact ? o.squash * 0.5 * (1 + Math.cos(Math.PI * dist / o.contact)) : 0) * fade, m = 2 / Math.PI;
  return { y: o.h * h * (m + (s - m) * fade), sx: 1 + q * 0.6, sy: 1 - q, roll: 0 };
}

// 止まり方と振り向き方の性格（見た目だけ）。
// アカネ（丸）: 勢いがあるので、止まった後にもう 1 回小さく跳ねる（0.26 秒・高さ 0.07）。振り向きは速い（3D の向きの k 12）。
// ソラ（四角）: すっと止まる。止まった後 0.3 秒、進んでいた向きへ 0.09 だけすべり出して戻る（判定の位置は変えない）。振り向きはゆっくり（k 6.5）。
export const STOP_STYLE = { round: { sec: 0.26, hop: 0.07, slide: 0 }, square: { sec: 0.3, hop: 0, slide: 0.09 } };
export const TURN_STYLE = { round: 12, square: 6.5 };
export function makeStop() { return { el: Infinity, mv: false, dx: 0, dy: 0 }; }
/** vx, vy はそのフレームの動き。{ y（上へ）, ox, oy（盤の単位） } */
export function stepStop(st, kind, vx, vy, dt) {
  const o = STOP_STYLE[kind] || STOP_STYLE.round, d = Math.max(0, Math.min(Number.isFinite(dt) ? dt : 0, 0.25)), l = Math.hypot(vx, vy);
  if (Number.isFinite(l) && l > 1e-4) {
    if (!(st.el < o.sec)) { st.dx = vx / l; st.dy = vy / l; } // 止まり方の途中で動き出したときは、その動きを最後まで続ける（途中で消すと飛ぶ）
    st.mv = true;
  } else if (st.mv) { st.mv = false; st.el = 0; }
  if (st.el < o.sec) st.el += d; else return { y: 0, ox: 0, oy: 0 };
  const u = Math.min(1, st.el / o.sec), s = Math.sin(Math.PI * u), off = o.slide * 1.7 * s * (1 - u);
  return { y: o.hop * s, ox: st.dx * off, oy: st.dy * off };
}
