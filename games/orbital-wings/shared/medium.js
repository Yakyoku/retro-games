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
// 見え方の差（2026-12-09 追加）: 粒の寿命・大きさ・回転の速さの倍率。真空は煙が広がって長く残る（押し返す空気がない）、
// 体液・細胞液は破片が大きくゆっくり回りながら長く漂う、強風は煙がちぎれて早く消える
export const LOOK = {
  1: { smokeLife: 1.1, smokeSize: 1, debrisLife: 1, debrisSize: 1, spin: 1 },
  4: { smokeLife: 0.75, smokeSize: 1.15, debrisLife: 1, debrisSize: 1, spin: 1 },
  5: { smokeLife: 1.25, smokeSize: 1, debrisLife: 1.6, debrisSize: 1.3, spin: 0.35 },
  6: { smokeLife: 1.3, smokeSize: 1, debrisLife: 1.7, debrisSize: 1.35, spin: 0.3 },
  7: { smokeLife: 1.8, smokeSize: 1.6, debrisLife: 1.4, debrisSize: 1, spin: 1, smokeLit: 0.5 },
};
const LOOK0 = { smokeLife: 1, smokeSize: 1, debrisLife: 1, debrisSize: 1, spin: 1, smokeLit: 0 };
// smokeLit: 煙の色を明るい灰青（LIT）へ寄せる割合。真空の面は背景が暗く、暗い煙が残っても見えないため（3D で使う。12/9 23:20）
export const LIT = 0xa8b4d0;
export function litColor(c, k) {
  if (!(k > 0)) return c;
  const m = (sh) => Math.round(((c >> sh) & 255) * (1 - k) + ((LIT >> sh) & 255) * k);
  return (m(16) << 16) | (m(8) << 8) | m(0);
}
for (const [id, M] of Object.entries(MEDIUM)) M.look = LOOK[id] || LOOK0;
// 粒の寿命・大きさ（始め・終わり）・回転の倍率
export function mediumLook(M, smoke) {
  const L = M.look || LOOK0;
  return smoke ? { life: L.smokeLife, s0: 1, s1: L.smokeSize, spin: 1, lit: L.smokeLit || 0 } : { life: L.debrisLife, s0: L.debrisSize, s1: L.debrisSize, spin: L.spin, lit: 0 };
}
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
