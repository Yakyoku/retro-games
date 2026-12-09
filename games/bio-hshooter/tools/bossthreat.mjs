// 自走 140: ボス戦の手強さを、よけ方に左右されない形で測る。node tools/bossthreat.mjs [seeds=3]（作品フォルダで）
// 無敵で道中を通してボスまで進め、ボスの体力を 100%（第 1 形態）と 40%（第 2 形態）に固定して 30 秒ずつ、
// 自機は決まった動き（x 6〜8 で弱点の高さを追い、よけずに連射。体力は毎 tick 戻すので撃破されない）を続ける。数えるもの（1 秒あたり、弾は 1 発 1 回）:
//   当たり … 自機の当たり判定（0.22＋弾の半径）に入った弾（よけなければ当たっていた弾）
//   すれすれ … それに 0.6u を足した範囲に入った弾
// 自動操作のミス（小さな変更で大きく揺れる）の代わりに、1 面 < 2 面 < 3 面 < 4 面になっているかを見る。
import { createGame, step } from '../shared/game-core.js';
import { STAGES } from '../shared/stages.js';
const N = +(process.argv.find((a) => a.startsWith('seeds=')) || 'seeds=3').slice(6);
const T = 30 * 60, PR = 0.22;
const rows = [], BRK = {}; // BREAK=1 で当たりの内訳（面-体力-弾の種類）
for (let i = 0; i < STAGES.length; i++) {
  const sum = { 1: [0, 0], 2: [0, 0] };
  for (let seed = 1; seed <= N; seed++) {
    for (const hpk of [1, 0.4]) {
      const s = createGame({ stage: i, seed, invincible: true }); s.lives = 99;
      let g = 0;
      while (!s.boss && g++ < 60 * 400) { step(s, { x: 0, y: 0, fire: g % 8 < 4, rapid: true }); s.events.length = 0; }
      const e = s.boss; if (!e) continue;
      // 登場の動きが終わるまで進める
      let w = 0; while (e.inv > 0 && w++ < 60 * 20) { step(s, { x: 0, y: 0, fire: false, rapid: false }); s.events.length = 0; }
      if (process.env.NOGEAR) { s.pod = null; s.bits = []; } // NOGEAR=1: SEED と僚機を外す（小さい弾を防がない＝ミスした直後の装備なしの自機）
      const hit = new Set(), near = new Set();
      for (let t = 0; t < T; t++) {
        e.hp = Math.max(1, Math.round(e.maxHp * hpk));
        const c = e.parts && e.parts.find((q) => q.core && !q.gone), p = s.player; const ty = Math.max(2, Math.min(16, c ? e.y + c.oy : e.y)); // 実際の遊び方のように、弱点の高さの正面に留まって撃つ
        step(s, { x: p.x < 6 ? 1 : p.x > 8 ? -1 : 0, y: p.y < ty - 0.5 ? 1 : p.y > ty + 0.5 ? -1 : 0, fire: t % 8 < 4, rapid: true }); s.events.length = 0; // 撃つ（ハートは花弁を割らないと攻撃が進まない）。ボスの体力は毎 tick 固定
        for (const b of s.ebullets) { if (b.dead) continue; const d = Math.hypot(b.x - p.x, b.y - p.y) - (b.r || 0.2) - PR; if (d < 0) { if (!hit.has(b) && process.env.BREAK) { const key = `${i + 1}-${hpk}-${b.kind}${b.beam ? '(光線)' : ''}${b.turnAt ? '(曲がる)' : ''}`; BRK[key] = (BRK[key] || 0) + (b.beam ? 1 / 20 : 1); } hit.add(b); } if (d < 0.6) near.add(b); }
      }
      const wt = (set) => [...set].reduce((a, b) => a + (b.beam ? 1 / 20 : 1), 0); // 光線は 1 回で約 20 発の列なので 1/20 に数える
      const k = hpk === 1 ? 1 : 2; sum[k][0] += wt(hit) / (T / 60); sum[k][1] += wt(near) / (T / 60);
    }
  }
  const f = (k, j) => (sum[k][j] / N).toFixed(2);
  rows.push([i + 1, +f(1, 0), +f(2, 0)]);
  console.log(`ボス ${i + 1}: 第 1 形態 当たり ${f(1, 0)}/秒・すれすれ ${f(1, 1)}/秒 ／ 第 2 形態 当たり ${f(2, 0)}/秒・すれすれ ${f(2, 1)}/秒 ／ 平均の当たり ${((sum[1][0] + sum[2][0]) / 2 / N).toFixed(2)}/秒`);
}
if (process.env.BREAK) console.log('内訳（当たりの弾の数、種の合計）:', Object.entries(BRK).sort().map(([k, v]) => `${k} ${+v.toFixed(1)}`).join(' / '));
