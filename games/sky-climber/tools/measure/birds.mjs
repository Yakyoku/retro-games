// 鳥をよけられるかの計測: 予告（birdWarn）を見たあとの動き方を 4 通り試し、鳥が通りすぎるまでに当たった割合を数える。
// 使い方: node tools/measure/birds.mjs
//   keep = 気にせず登り続ける / stop = 予告が出たら止まって待つ / down = 予告が出たら下へ下がる / smart = 鳥の高さを見て、上か下の遠い側へ逃げる（届かなければ待つ）
import { Game } from '../../src/core/game.js';
import { classicBot } from '../../src/core/bot.js';
const DOWN = [[0, -1], [0.5, -1], [-0.5, -1]], UP = [[0, 1], [0.5, 1], [-0.5, 1]];
const move = (c, dirs, st) => { const inp = { L: null, R: null }; if (c.hands.L.reach || c.hands.R.reach) return inp; if (st.neutral) { st.neutral = false; return inp; }
  const order = c.hands.L.hold == null ? ['L'] : c.hands.R.hold == null ? ['R'] : (dirs === DOWN ? (c.hands.L.y >= c.hands.R.y ? ['L', 'R'] : ['R', 'L']) : (c.hands.L.y <= c.hands.R.y ? ['L', 'R'] : ['R', 'L']));
  for (const s of order) for (const v of dirs) if (c.findTarget(s, v[0], v[1])) { inp[s] = { x: v[0], y: v[1] }; st.neutral = true; return inp; } return inp; };
for (const diff of ['beginner', 'standard', 'challenge']) for (const strat of ['keep', 'stop', 'down', 'smart']) {
  let birds = 0, hits = 0, other = 0; const gap = [];
  for (const id of ['b3', 'b4']) for (let seed = 1; seed <= 6; seed++) {
    const g = new Game({ stageId: id, difficulty: diff, seed: seed * 7919 }), bot = classicBot(g), c = g.climber, st = { neutral: false }; g.run.lives = 9999; let n = 0;
    while (g.state !== 'clear' && n++ < 60 * 900) {
      const bd = g.hz.birds[0]; let inp;
      if (g.state !== 'play') inp = { L: null, R: null };
      else if (!bd || strat === 'keep') inp = bot();
      else if (strat === 'stop') inp = { L: null, R: null };
      else if (strat === 'down') inp = move(c, DOWN, st);
      else { const top = Math.max(c.hands.L.y, c.hands.R.y), safeBelow = bd.y - top > 0.62 && bd.y - (c.body.y + 0.15) > 0.7, safeAbove = (c.body.y - 0.7) - bd.y > 0.7;
        inp = safeBelow || safeAbove ? { L: null, R: null } : move(c, bd.y - c.body.y > 0.45 ? DOWN : UP, st); }
      g.step({ classic: inp });
      for (const e of g.takeEvents()) { if (e.type === 'birdWarn') { birds++; gap.push(+(e.y - c.body.y).toFixed(2)); } if (e.type === 'hit') { if (e.kind === 'bird') hits++; else other++; } }
    }
  }
  console.log(`${diff} ${strat}: 鳥 ${birds} 羽 → 命中 ${hits}（${Math.round(hits / Math.max(1, birds) * 100)}%）、ほかの障害の命中 ${other}`);
}
