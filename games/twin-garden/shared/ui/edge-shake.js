// つまみの端の揺れ（改善 204・205）。VR の板で使う
// 2D の @keyframes edge-shake（0→−5→4→−2→0px、0.28 秒）を板の px で（板は 2D の約 2 倍の字の大きさ）
export const EDGE_SHAKE = { sec: 0.28, keys: [[0, 0], [0.2, -10], [0.45, 8], [0.7, -4], [1, 0]] };
export function edgeShake(el) {
  const u = el / EDGE_SHAKE.sec, k = EDGE_SHAKE.keys;
  if (!(u > 0) || u >= 1) return 0;
  for (let j = 1; j < k.length; j++) if (u <= k[j][0]) { const [u0, a] = k[j - 1], [u1, b] = k[j]; return Math.round(a + (b - a) * (u - u0) / (u1 - u0)); }
  return 0;
}
