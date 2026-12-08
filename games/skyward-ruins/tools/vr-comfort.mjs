// VR の卓上盤面が「首を大きく振らずに見渡せるか」「敵弾が見える大きさか」を角度で計算する（Quest 3 の実機確認の前の机上検証）。
// 使い方: node tools/vr-comfort.mjs [k] [z0] [y0] [tiltDeg]   （引数なしで現在値と探索結果を表示）
const W = 224, H = 288, AirH = 18, playerY = 40, bulletD = 2.2 * 2, eye = [0, 1.15, 0];   // 座った目の高さ 1.15m（WebXR local-floor）
const PPD = 25;   // Quest 3 の中心付近の解像度（約 25 ピクセル/度）
const deg = r => r * 180 / Math.PI;
function measure(k, z0, y0, tilt) {
  // 盤面: 手前の端（論理 y=0）を (0, y0, z0) に置き、奥へ向かって tilt 度だけ起こす
  const t = tilt * Math.PI / 180;
  const P = (lx, ly, h = AirH) => { const zz = ly * k, hh = h * k; return [lx * k, y0 + zz * Math.sin(t) + hh * Math.cos(t), z0 + zz * Math.cos(t) - hh * Math.sin(t)]; };
  const rel = p => [p[0] - eye[0], p[1] - eye[1], p[2] - eye[2]];
  const yaw = p => { const r = rel(p); return deg(Math.atan2(r[0], r[2])); };
  const pitch = p => { const r = rel(p); return deg(Math.atan2(r[1], Math.hypot(r[0], r[2]))); };
  const dist = p => Math.hypot(...rel(p));
  const sideYaw = Math.max(Math.abs(yaw(P(-W / 2, playerY))), Math.abs(yaw(P(-W / 2, H))));
  const pitchLow = pitch(P(0, 0)), pitchHigh = pitch(P(0, H));
  const farBullet = deg(2 * Math.atan(bulletD * k / 2 / dist(P(-W / 2, H))));
  const nearDist = dist(P(0, playerY));
  return { k, z0, y0, tilt, sideYaw: +sideYaw.toFixed(1), pitchLow: +pitchLow.toFixed(1), pitchHigh: +pitchHigh.toFixed(1), farBulletDeg: +farBullet.toFixed(2), farBulletPx: Math.round(farBullet * PPD), playerDist: +nearDist.toFixed(2) };
}
// 盤面の手前の端はひざ（座って約 0.55m）より上に置く（y0 は 0.6m 以上で探索）
// 合格条件: 左右は ±35° 以内（首を振らずに見渡せる範囲）、上下は -45°〜+20°（見上げ・見下ろしの楽な範囲の目安）、いちばん遠い敵弾が 16 ピクセル以上、自機が手の届く 0.45m より遠い
const ok = m => m.sideYaw <= 35 && m.pitchLow >= -45 && m.pitchHigh <= 20 && m.farBulletPx >= 16 && m.playerDist >= 0.45;
const args = process.argv.slice(2).map(Number);
if (args.length === 4) { const m = measure(...args); console.log(JSON.stringify(m), ok(m) ? '合格' : '不合格'); process.exit(ok(m) ? 0 : 1); }
const cur = measure(0.0105, 0.42, 0.55, 0); console.log('現在 ', JSON.stringify(cur), ok(cur) ? '合格' : '不合格');
let best = null;
for (let k = 0.003; k <= 0.0105; k += 0.0005) for (let z0 = 0.3; z0 <= 1.2; z0 += 0.05) for (let y0 = 0.6; y0 <= 0.95; y0 += 0.05) for (let tilt = 0; tilt <= 50; tilt += 5) {
  const m = measure(+k.toFixed(4), +z0.toFixed(2), +y0.toFixed(2), tilt); if (!ok(m)) continue;
  // いちばん遠い敵弾が大きく見える（＝盤面が大きい）ものを選ぶ。同じなら首の振りが小さい方
  if (!best || m.farBulletPx > best.farBulletPx || (m.farBulletPx === best.farBulletPx && m.sideYaw < best.sideYaw)) best = m;
}
console.log('候補 ', JSON.stringify(best));
