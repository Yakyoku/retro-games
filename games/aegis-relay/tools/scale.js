// AEGIS RELAY — 大きさと速さのつり合いを測る（ブラウザもサーバーも使わない。ルールの shared/sim.js をそのまま回す）
// 使い方: node tools/scale.js
// 8 エリアを無敵・撃たない自機で流し、空の敵の種類ごとの大きさ（当たりの半径）と速さ（中央値・急降下などの最大）、敵弾の速さを集めて、
// 縦スクロールシューティングの読みやすさの目安と比べる:
//   ①流れていく敵は画面の縦（320u）を 2〜8 秒で横切る（速すぎて見えない・遅すぎて退屈を避ける）。
//     その場に止まって撃つ敵（遅い時間が 4 割以上）は横切らないので外す。予告つきの突進（急降下）は 1.5 秒まで、
//     大型（半径 11u 以上。硬くて何発も撃ち込む中ボス格）は 12 秒まで認める
//   ②大きい敵ほど遅い（大きさと速さの順位の相関が負）
//   ③敵弾の速さの中央値は自機の速さ（108u/秒）の 0.6〜1.4 倍（よけられて、気を抜けない）
//   ④自機の弾は、ふだんの速さ（中央値）がいちばん速い敵の 2.5 倍以上（撃った弾が追いつく）
import { createGame, step } from '../shared/sim.js';
import { AREAS, TUNING } from '../shared/rules.js';

const sp = {}, size = {}, bul = [], slow = {}, all = {};
for (let a = 0; a < AREAS.length; a++) {
  const g = createGame({ startArea: a, invincible: true }), inp = { mx: 0, my: 0, fire: false };
  for (let t = 0; t < 60 * 150 && g.area === a && g.mode === 'play'; t++) {
    step(g, inp); g.events.length = 0;
    for (const e of g.enemies) { if (e.ground || e.t < 10) continue; const k = /^twin/.test(e.type) ? 'twin' : e.type; const v = Math.hypot(e.x - e.px, e.y - e.py) * 60; all[k] = (all[k] || 0) + 1; if (v < 25) slow[k] = (slow[k] || 0) + 1; if (v > 1) (sp[k] = sp[k] || []).push(v); size[k] = e.r; }
    if (t % 6 === 0) for (const b of g.bullets) { const v = Math.hypot(b.vx ?? (b.x - b.px) * 60, b.vy ?? (b.y - b.py) * 60); if (v > 1) bul.push(v); }
  }
}
const q = (a, p) => { const s = a.slice().sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(s.length * p))]; };
const rows = Object.keys(sp).map((k) => ({ k, r: size[k], med: q(sp[k], 0.5), max: q(sp[k], 0.98), cross: 320 / q(sp[k], 0.5), hover: (slow[k] || 0) / all[k] }));
rows.sort((a, b) => a.r - b.r);
let ok = true;
for (const r of rows) { const hov = r.hover >= 0.4, lo = r.k === 'diver' ? 1.5 : 2, hi = r.r >= 11 ? 12 : 8, good = hov || (r.cross >= lo && r.cross <= hi); if (!good) ok = false; console.log(`  ${r.k.padEnd(8)} 半径 ${r.r.toFixed(1)}u・速さ 中央 ${r.med.toFixed(0)}u/秒（最大 ${r.max.toFixed(0)}）・遅い時間 ${Math.round(r.hover * 100)}%・${hov ? 'その場で撃つ敵' : `画面を横切る ${r.cross.toFixed(1)} 秒`} ${good ? '' : '← 目安の外'}`); }
const rank = (arr) => { const s = arr.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0]); const out = Array(arr.length); s.forEach(([, i], j) => { out[i] = j; }); return out; };
const ra = rank(rows.map((r) => r.r)), rb = rank(rows.map((r) => r.med)), n = rows.length;
const rho = 1 - (6 * ra.reduce((s, x, i) => s + (x - rb[i]) ** 2, 0)) / (n * (n * n - 1));
const bm = q(bul, 0.5), ratio = bm / TUNING.player.speed, fastest = Math.max(...rows.map((r) => r.med)), shotK = TUNING.shot.speed / fastest;
console.log(`[scale] 大きさと速さの順位相関 ${rho.toFixed(2)}（負なら大きいほど遅い）`);
console.log(`[scale] 敵弾の速さ 中央 ${bm.toFixed(0)}u/秒 = 自機の ${ratio.toFixed(2)} 倍・自機の弾は、ふだんの速さがいちばん速い敵（${fastest.toFixed(0)}u/秒）の ${shotK.toFixed(1)} 倍`);
if (!(rho < 0)) ok = false; if (ratio < 0.6 || ratio > 1.4) ok = false; if (shotK < 2.5) ok = false;
console.log(ok ? '[scale] OK' : '[scale] NG'); process.exit(ok ? 0 : 1);
