// 色覚の違いの模擬（Machado ほか 2009 の重さ 1.0 の行列、線形 RGB で掛ける）と CIELAB の色の差 ΔE（1976）。
// 画面の色の組が 1 型（protan）・2 型（deutan）・3 型（tritan）の見え方でも見分けられるかを数で確かめる（node tools/cvd.js で合図の色の表を出す）
export const CVD = {
  normal: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
  protan: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  deutan: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.011820, 0.042940, 0.968881]],
  tritan: [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.303900]],
};
const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
export function simulate(rgb, kind) { const l = rgb.map(lin), m = CVD[kind]; return m.map((r) => Math.max(0, Math.min(1, r[0] * l[0] + r[1] * l[1] + r[2] * l[2]))); }
export function toLab([r, g, b]) {
  const X = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047, Y = 0.2126 * r + 0.7152 * g + 0.0722 * b, Z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883;
  const f = (t) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116);
  return [116 * f(Y) - 16, 500 * (f(X) - f(Y)), 200 * (f(Y) - f(Z))];
}
export function deltaE(a, b, kind = 'normal') { const A = toLab(simulate(a, kind)), B = toLab(simulate(b, kind)); return Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2]); }
// 色の組（名前 → [r, g, b]）のうち、どの見え方でもいちばん近い 2 色とその差
export function closest(colors) {
  const ks = Object.keys(colors), out = {};
  for (const kind of Object.keys(CVD)) { let m = Infinity, pair = null;
    for (let i = 0; i < ks.length; i++) for (let j = i + 1; j < ks.length; j++) { const d = deltaE(colors[ks[i]], colors[ks[j]], kind); if (d < m) { m = d; pair = [ks[i], ks[j]]; } }
    out[kind] = { dE: m, pair }; }
  return out;
}
if (typeof process !== 'undefined' && process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop())) {
  const { TELL_COL } = await import('../shared/anim.js');
  for (const [k, v] of Object.entries(closest(TELL_COL))) console.log(`${k.padEnd(7)} ΔE ${v.dE.toFixed(1)}  ${v.pair.join(' / ')}`);
}
