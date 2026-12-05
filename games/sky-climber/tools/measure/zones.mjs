// ゴンドラ・ネオン・鉄骨をよけられるかの計測: 2 通りの登り方で各棟を登らせ、帯状の障害に当たった回数と、屋上までの時間を比べる。
// 使い方: node tools/measure/zones.mjs
//   keep  = 気にせず登り続ける
//   smart = 障害の帯のすぐ下まで来たら、通り抜けるあいだに自分の列へ来ないと読めるまで待ってから入る
import { Game } from '../../src/core/game.js';
import { classicBot } from '../../src/core/bot.js';
const DIFFW = { beginner: 2.0, standard: 1.5, challenge: 1.0 };
// t 秒後に、障害 z が x の列（幅の余裕 m）をふさいでいるか
function covers(g, z, x, t, m, warn) {
  if (z.kind === 'gondola') { let zx = z.x, dir = z.dir, wait = z.wait, lim = g.b.halfW - z.w / 2; for (let s = 0; s < t; s += 0.05) { if (wait > 0) wait -= 0.05; else { zx += dir * z.speed * 0.05; if (Math.abs(zx) > lim) { zx = Math.sign(zx) * lim; dir *= -1; wait = 2.0; } } } return Math.abs(x - zx) < z.w / 2 + m; }
  if (z.kind === 'crane') { const zx = z.amp * Math.sin((g.hz.t + t) * 2 * Math.PI / z.period + z.phase); return Math.abs(x - zx) < z.w / 2 + m; }
  if (Math.abs(x - z.x) >= z.w / 2 + m) return false;   // ネオン: 列が外れていれば関係ない
  const tOn = z.state === 'on' ? 0 : z.state === 'warn' ? z.t : z.t + warn, tOff = z.state === 'on' ? z.t : tOn + 1.4; return t >= tOn - 0.05 && t <= tOff + 0.05;
}
for (const diff of ['beginner', 'standard', 'challenge']) for (const strat of ['keep', 'smart', 'side']) {
  const hit = {}, time = {}; let other = 0, waits = 0, sideN = 0; const n6 = (process.env.ONLY || 'b2,b3,b4').split(',').length * (+process.env.SEEDS || 6);
  for (const id of (process.env.ONLY || 'b2,b3,b4').split(',')) for (let seed = 1; seed <= (+process.env.SEEDS || 6); seed++) {
    const g = new Game({ stageId: id, difficulty: diff, seed: seed * 7919 }), bot = classicBot(g), c = g.climber; g.run.lives = 9999; let n = 0; const st = { neutral: false };
    while (g.state !== 'clear' && n++ < 60 * 900) {
      let inp = g.state === 'play' ? bot() : { L: null, R: null };
      if (strat === 'smart' && g.state === 'play') { const top = Math.max(c.hands.L.y, c.hands.R.y);
        for (const z of g.hz.zones) { if (!(top < z.y0 - 0.05 && top > z.y0 - 1.5)) continue;   // 帯のすぐ下にいるときだけ判断する
          const need = (z.y1 - z.y0 + 1.9) / 0.7; let blocked = false; for (let t = 0; t <= need; t += 0.1) if (covers(g, z, c.body.x, t, 0.5, DIFFW[diff])) { blocked = true; break; }
          if (blocked) { inp = { L: null, R: null }; waits++; } } }
      /* side = ネオンの列（とその両隣）にいて帯の下〜中にいるとき、横の列へ出てから登る。ほかの帯は smart と同じ */
      if (strat === 'side' && g.state === 'play') { const top = Math.max(c.hands.L.y, c.hands.R.y);
        for (const z of g.hz.zones) { if (z.kind !== 'neon') { if (!(top < z.y0 - 0.05 && top > z.y0 - 1.5)) continue; const need = (z.y1 - z.y0 + 1.9) / 0.7; for (let t = 0; t <= need; t += 0.1) if (covers(g, z, c.body.x, t, 0.5, DIFFW[diff])) { inp = { L: null, R: null }; waits++; break; } continue; }
          if (!(top > z.y0 - 1.6 && c.body.y - 0.7 < z.y1) || Math.abs(c.body.x - z.x) > z.w / 2 + 0.3 && ['L', 'R'].every((q) => Math.abs(c.hands[q].x - z.x) > z.w / 2 + 0.1)) continue;
          inp = { L: null, R: null }; sideN++; if (c.hands.L.reach || c.hands.R.reach) continue; if (st.neutral) { st.neutral = false; continue; }
          const dir = c.body.x >= z.x ? 1 : -1, lead = dir < 0 ? 'L' : 'R', trail = dir < 0 ? 'R' : 'L', free = ['L', 'R'].find((q) => c.hands[q].hold == null);
          out: for (const q of free ? [free] : (dir * (c.hands[lead].x - c.hands[trail].x) > 0.5 ? [trail, lead] : [lead, trail])) for (const v of [[dir, 0], [dir, 0.5], [dir, -0.5], [dir, 1], [dir, -1]]) if (c.findTarget(q, v[0], v[1])) { inp[q] = { x: v[0], y: v[1] }; st.neutral = true; break out; } } }
      g.step({ classic: inp });
      for (const e of g.takeEvents()) if (e.type === 'hit') { if (['gondola', 'crane', 'neon'].includes(e.kind)) hit[e.kind] = (hit[e.kind] || 0) + 1; else other++; }
    }
    time[id] = (time[id] || 0) + g.time / (+process.env.SEEDS || 6);
  }
  console.log(`${diff} ${strat}: 帯の障害の命中 ${JSON.stringify(hit)}（${n6} 回の登攀の合計）、屋上まで平均 ${Object.entries(time).map(([k, v]) => k + ' ' + Math.round(v) + '秒').join('・')}、待った時間 ${Math.round(waits / 60)}秒、ほかの命中 ${other}`);
}
