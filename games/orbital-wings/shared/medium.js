// 面ごとの「空気」: 破片・煙・残り火の流れ方（見た目専用。ルール・乱数・当たり判定には関わらない）
// g: 落ちる物（重力が正）の重力の倍率 / up: 上がる物（重力が負＝浮く煙）の浮力の倍率
// dk: 抵抗の強さ（1 秒で残る速度の割合 dr を dr^dk に。0 に近いほど減速しない＝慣性でまっすぐ）
// rise: 煙に足す上向きの初速 / wind: 横に流す速さ（単位/秒）
export const MEDIUM = {
  1: { name: '熱い上昇気流', g: 0.85, up: 3.2, dk: 1.15, rise: 0.9, wind: 0 },
  2: { name: '湿った大気', g: 1, up: 1, dk: 1.2, rise: 0, wind: -0.25 },
  3: { name: '薄い大気', g: 1, up: 1, dk: 1, rise: 0, wind: 0 },
  4: { name: '乾いた強風', g: 1, up: 0.7, dk: 1, rise: 0, wind: -1.4 },
  5: { name: '粘い体液', g: 0.3, up: 1.6, dk: 3.2, rise: 0.2, wind: 0 },
  6: { name: '細胞液', g: 0.18, up: 2.2, dk: 2.8, rise: 0.3, wind: 0 },
  7: { name: '真空（軌道上）', g: 0, up: 0, dk: 0.08, rise: -1, wind: 0 },
};
const AIR = MEDIUM[3];
export const mediumOf = (id) => MEDIUM[id] || AIR;
// 粒子の重力 g・抵抗 dr・初速を面の空気に合わせる。rise=-1 は「煙の初めの上向きの速さも消す」
export function inMedium(M, vx, vy, g, dr, smoke = false) {
  const g2 = g > 0 ? g * M.g : g * M.up;
  // 煙は軽いので抵抗は強めすぎない（液体の面では浮力で泡のように上がる）
  const dr2 = dr >= 1 ? 1 : Math.pow(dr, smoke ? Math.min(M.dk, 1.3) : M.dk);
  let vy2 = vy;
  if (smoke) vy2 = M.rise < 0 ? vy * 0.15 : vy + M.rise;
  return [vx + (smoke ? M.wind : M.wind * 0.3), vy2, g2, dr2];
}
// 1 粒の軌跡（fx の更新と同じ式）。テスト用
export function trace(M, vx, vy, g, dr, t, smoke = false) {
  let [x, y, G, D] = [0, 0, 0, 0];
  [vx, vy, G, D] = inMedium(M, vx, vy, g, dr, smoke);
  const dt = 1 / 60;
  for (let s = 0; s < Math.round(t * 60); s++) { const d = Math.pow(D, dt); vy -= G * dt; vx *= d; vy *= d; x += vx * dt; y += vy * dt; }
  return { x, y, vx, vy };
}
