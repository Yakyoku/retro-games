// 3D（斜め見下ろし）で、敵弾（球の半径 3.0＝直径 6、gen-models.mjs。2026-12-12 に 2.4 から変更）が画面で何 CSS px に見えるかを計算する。
// 奥（盤面の上端＝遠い）と手前（自機の近く）で測る。カメラは tools/cam3d-fit.mjs の new（View3D と同じ式）。
// 目安：小さい物を見分ける下限を 6 CSS px とし、奥でも 6 未満なら NG。2D の敵弾は 7 ドット×画面の倍率。
// 2026-12-12「3 回上がらなければ視点を変える」決まりで、3D を VR の偽装確認から「画面の 3D の読みやすさ」の測定に切り替えて作った。
// 使い方: node tools/bullet3d-size.mjs
process.argv[2] = 'new';
const { camFor } = await import('./cam3d-fit.mjs');
const W = 224, H = 288, AirH = 18, D = 6, MIN = 6;
const sub = (a, b) => a.map((v, i) => v - b[i]), dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = a => { const l = Math.hypot(...a); return a.map(v => v / l); };
const screens = [['PC 16:9', 1280, 720], ['PC 16:10', 960, 600], ['iPad 横', 1180, 820], ['iPad 縦', 820, 1180], ['スマホ横', 844, 390], ['スマホ縦', 390, 844], ['iPhone SE 縦', 375, 667]];
let bad = 0;
for (const [n, w, h] of screens) {
  const c = camFor(w / h), f = norm(sub(c.look, c.eye));
  const px = p => { const z = dot(sub(p, c.eye), f); return D / (2 * z * Math.tan(c.fov * Math.PI / 360)) * h; };   // 縦の視野で CSS px
  const far = Math.min(px([-W / 2, AirH, H]), px([W / 2, AirH, H])), near = px([0, AirH, 40]);
  if (far < MIN) bad++;
  console.log(`${far < MIN ? 'NG' : 'OK'} ${n.padEnd(12)} ${w}×${h}  奥 ${far.toFixed(1)} px  手前 ${near.toFixed(1)} px  （比 ${(near / far).toFixed(2)}）`);
}
console.log(bad ? `NG ${bad} 件（奥の敵弾が ${MIN} CSS px 未満）` : `すべて OK（奥でも ${MIN} CSS px 以上）`); process.exit(bad ? 1 : 0);
