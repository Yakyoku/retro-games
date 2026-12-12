// 3D（斜め見下ろし）で、敵弾（球の半径 3.0＝直径 6、gen-models.mjs。2026-12-12 に 2.4 から変更）が画面で何 CSS px に見えるかを計算する。
// 奥（盤面の上端＝遠い）と手前（自機の近く）で測る。カメラは tools/cam3d-fit.mjs の new（View3D と同じ式）。
// 目安：小さい物を見分ける下限を 6 CSS px とし、奥でも 6 未満なら NG。2D の敵弾は 7 ドット×画面の倍率。
// 2026-12-12「3 回上がらなければ視点を変える」決まりで、3D を VR の偽装確認から「画面の 3D の読みやすさ」の測定に切り替えて作った。
// 敵（空の守り手・地上の目標）も、models.json の全頂点を奥の位置に置いて画面に写し、外接枠の長い方の辺で奥での大きさを出す（背の高い石柱・旗も公平に。レーダーは皿を含む）（目安 12 CSS px 以上＝形が分かる）。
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
import { readFileSync } from 'node:fs';
const models = JSON.parse(readFileSync(new URL('../unity/SkywardRuins/Assets/SkywardRuins/Data/models.json', import.meta.url)));
const air = ['dart', 'arc', 'seeker', 'crosser', 'sniper', 'heavy', 'shard'], ground = ['turret', 'tank', 'bunker', 'radar', 'obelisk', 'banner', 'fortturret'], MINE = 12;
const parts = n => n === 'radar' ? [['radar', 0], ['radar_dish', 5.2]] : [[n, 0]];
for (const [n, w, h] of screens.filter(s => /スマホ|SE/.test(s[0]))) {
  const c = camFor(w / h), f = norm(sub(c.look, c.eye)), r = norm(cross([0, 1, 0], f)), u = cross(f, r), ty = Math.tan(c.fov * Math.PI / 360);
  const size = (m, base) => Math.min(...[-W / 2, W / 2].map(x0 => {
    let x1 = 1e9, x2 = -1e9, y1 = 1e9, y2 = -1e9;
    for (const [pn, dh] of parts(m)) for (const t of models[pn].tris) for (let i = 0; i < 9; i += 3) {
      const d = sub([x0 + t[i], base + dh + t[i + 1], H + t[i + 2]], c.eye), z = dot(d, f), sx = dot(d, r) / z, sy = dot(d, u) / z;
      x1 = Math.min(x1, sx); x2 = Math.max(x2, sx); y1 = Math.min(y1, sy); y2 = Math.max(y2, sy);
    }
    return Math.max(x2 - x1, y2 - y1) / (2 * ty) * h;
  }));
  const row = (list, hh) => list.map(m => { const v = size(m, hh); if (v < MINE) bad++; return `${m} ${v.toFixed(0)}${v < MINE ? '(NG)' : ''}`; }).join('・');
  console.log(`${n} の奥：空 ${row(air, AirH)}`); console.log(`${''.padEnd(n.length)}      地上 ${row(ground, 0)}`);
}
console.log(bad ? `NG ${bad} 件（奥の敵弾が ${MIN}・敵が ${MINE} CSS px 未満）` : `すべて OK（奥でも敵弾 ${MIN}・敵 ${MINE} CSS px 以上）`); process.exit(bad ? 1 : 0);
