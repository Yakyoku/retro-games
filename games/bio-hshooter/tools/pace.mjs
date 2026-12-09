// 自走 132: 緊張の曲線（ペース）を測る。node tools/pace.mjs（作品フォルダで）
// 各面を無敵で通し（自機は画面の左寄りで上下にゆっくり動きながら連射）、5 秒ごとに「画面の敵弾の数」「画面の敵の数」「自機から 6u 以内の敵弾」を平均して曲線にする。
// 見るもの: ①面の後半ほど高まるか（後ろ 1/3 ÷ 前 1/3）②一息（敵弾がほぼ無い 5 秒）がどこにあるか ③山と谷の差（単調すぎないか）
import { createGame, step } from '../shared/game-core.js';
import { STAGES } from '../shared/stages.js';
const W = 5 * 60, SEEDS = [1, 2, 3];
for (let i = 0; i < STAGES.length; i++) {
  const curves = [];
  for (const seed of SEEDS) {
    const s = createGame({ stage: i, seed, invincible: true }); s.lives = 99;
    let g = 0, acc = [0, 0, 0], n = 0; const cur = [];
    while (!s.boss && g++ < 60 * 400) {
      const ty = 9 + 6 * Math.sin(g / 140), p = s.player;
      step(s, { x: p.x < 6 ? 1 : p.x > 8 ? -1 : 0, y: p.y < ty - 0.5 ? 1 : p.y > ty + 0.5 ? -1 : 0, fire: g % 8 < 4, rapid: true }); s.events.length = 0;
      const eb = s.ebullets.filter((b) => !b.dead && b.kind !== 'flame') /* 艦尾の噴射の炎は 3 tick ごとの粒の列（壁の仕掛け）なので弾の数から除く */, en = s.enemies.filter((e) => !e.dead && e.x > 0 && e.x < 32);
      acc[0] += eb.length; acc[1] += en.length; acc[2] += eb.filter((b) => Math.hypot(b.x - p.x, b.y - p.y) < 6).length; n++;
      if (n === W) { cur.push(acc.map((v) => v / n)); acc = [0, 0, 0]; n = 0; }
    }
    curves.push(cur);
  }
  const L = Math.min(...curves.map((c) => c.length)), avg = Array.from({ length: L }, (_, k) => [0, 1, 2].map((j) => curves.reduce((a, c) => a + c[k][j], 0) / curves.length));
  const th = avg.map((v) => v[0] + 0.5 * v[1]); // 緊張 = 敵弾 + 敵×0.5
  const t3 = Math.max(1, Math.floor(L / 3)), mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
  const first = mean(th.slice(0, t3)), last = mean(th.slice(L - t3)), calm = th.map((v, k) => v < 0.25 * mean(th) ? k * 5 : null).filter((v) => v !== null);
  console.log(`面 ${i + 1}（${L * 5} 秒）緊張 平均 ${mean(th).toFixed(1)}・前 1/3 ${first.toFixed(1)}・後 1/3 ${last.toFixed(1)}（${(last / first).toFixed(2)} 倍）・最大 ${Math.max(...th).toFixed(1)}・一息 ${calm.length ? calm.join(',') + ' 秒' : 'なし'}`);
  console.log('  ' + th.map((v) => '▁▂▃▄▅▆▇█'[Math.min(7, Math.floor(v / Math.max(...th) * 7.99))]).join(''));
}
