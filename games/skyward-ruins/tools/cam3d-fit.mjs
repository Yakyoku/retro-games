// 通常の 3D（斜め見下ろし）で、戦場（幅 224・奥行き 288、地上と空中の高さ）が画面の縦横比ごとに収まるかを計算する。
// Unity と同じく fov は縦の視野角。使い方: node tools/cam3d-fit.mjs [new]
const NEW = process.argv[2] === 'new';
const W = 224, H = 288, AirH = 18;
const sub = (a, b) => a.map((v, i) => v - b[i]), dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = a => { const l = Math.hypot(...a); return a.map(v => v / l); };
export function camFor(aspect) {
  if (!NEW) return { eye: [0, 205, -78], look: [0, 0, 150], fov: aspect < 0.8 ? 62 : 42 };
  // 視野角は 50° に固定し（広角のゆがみを避ける）、戦場の横幅と奥行きが両方収まる距離までカメラを同じ向きのまま下げる（余白 4%）
  // 見下ろしの向き：縦横比 1 以上は約 42°、縦長では 60°（縦横比 0.5 以下）まで立てる（View3D.CamDirFor と同じ式）
  const base = Math.atan2(205, 228) * 180 / Math.PI, deg = aspect >= 1 ? base : base + (60 - base) * Math.min(1, Math.max(0, (1 - aspect) / 0.5));
  const look = [0, 0, 130], dir = aspect >= 1 ? norm(sub([0, 205, -78], [0, 0, 150])) : [0, Math.sin(deg * Math.PI / 180), -Math.cos(deg * Math.PI / 180)], fov = 50;
  for (let dist = 150; dist <= 1200; dist += 2) { const eye = look.map((v, i) => v + dir[i] * dist); const m = measure(aspect, { eye, look, fov }); if (m.fits) return { eye, look, fov, dist }; }
  return { eye: look.map((v, i) => v + dir[i] * 1200), look, fov, dist: 1200 };
}
function measure(aspect, c) {
  const f = norm(sub(c.look, c.eye)), r = norm(cross([0, 1, 0], f)), u = cross(f, r);
  const ty = Math.tan(c.fov * Math.PI / 360), tx = ty * aspect;
  let minX = 9, maxX = -9, minY = 9, maxY = -9;
  for (const x of [-W / 2, W / 2]) for (const y of [0, H]) for (const h of [0, AirH]) {
    const d = sub([x, h, y], c.eye), z = dot(d, f); const sx = dot(d, r) / z / tx, sy = dot(d, u) / z / ty;
    minX = Math.min(minX, sx); maxX = Math.max(maxX, sx); minY = Math.min(minY, sy); maxY = Math.max(maxY, sy);
  }
  const fits = minX >= -0.96 && maxX <= 0.96 && minY >= -0.96 && maxY <= 0.96;
  const fill = ((maxX - minX) / 2) * ((maxY - minY) / 2);
  return { fits, minX, maxX, minY, maxY, fill };
}
if (import.meta.url === `file://${process.argv[1]}`) {
  let bad = 0;
  for (const [n, a] of [['スマホ縦 (9:19.5)', 0.46], ['スマホ縦 (9:16)', 0.5625], ['iPad 縦 (3:4)', 0.75], ['正方形', 1], ['PC (4:3)', 1.333], ['PC (16:9)', 1.778], ['スマホ横 (19.5:9)', 2.17]]) {
    const c = camFor(a), m = measure(a, c); if (!m.fits) bad++;
    console.log(`${m.fits ? 'OK' : 'NG'} ${n.padEnd(14)} 縦視野 ${c.fov.toFixed(1)}°${c.dist ? '  距離 ' + c.dist : ''}  左右 ${m.minX.toFixed(2)}〜${m.maxX.toFixed(2)}  上下 ${m.minY.toFixed(2)}〜${m.maxY.toFixed(2)}  画面に占める ${(m.fill * 100).toFixed(0)}%`);
  }
  console.log(bad ? `NG ${bad} 件（±1 を超えると画面外）` : 'すべて OK'); process.exit(bad ? 1 : 0);
}
