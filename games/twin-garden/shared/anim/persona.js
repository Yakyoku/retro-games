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
