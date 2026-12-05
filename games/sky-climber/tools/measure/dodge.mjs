// 落下物: 「予告を見たら横へ逃げる」操作で、当たる位置にいた場合に実際によけきれるかを、種を変えて数える
import { Game } from '../../src/core/game.js';
import { classicBot } from '../../src/core/bot.js';
const threat = (c, x) => Math.abs(c.body.x - x) < 0.51 || ['L', 'R'].some((s) => Math.abs(c.hands[s].x - x) < 0.43);
for (const react of [0.3, 0.6]) for (const diff of ['beginner', 'standard', 'challenge']) {
  let T = 0, hitT = 0, safe = 0, stuck = 0; const tt = [], cls = {};
  for (const id of ['b1', 'b2', 'b3', 'b4']) for (let seed = 1; seed <= 6; seed++) {
    const g = new Game({ stageId: id, difficulty: diff, seed: seed * 7919 }), bot = classicBot(g), c = g.climber; g.run.lives = 9999;
    let n = 0, mode = null; const watch = new Map();
    while (g.state !== 'clear' && n++ < 60 * 900) {
      let inp = bot();
      if (mode && n >= mode.nGo) { inp = { L: null, R: null };
        if (!threat(c, mode.x)) { if (!mode.done) { mode.done = true; tt.push((n - mode.n0) / 60); } }
        else if (!c.hands.L.reach && !c.hands.R.reach) { const can = (dir) => ['L', 'R'].some((s) => [[dir, 0], [dir, 0.5], [dir, -0.5], [dir, 1], [dir, -1]].some((d) => c.findTarget(s, d[0], d[1]))); if (!can(mode.dir) && can(-mode.dir) && !mode.flipped) { mode.dir = -mode.dir; mode.flipped = true; } const dir = mode.dir, lead = dir < 0 ? 'L' : 'R', trail = dir < 0 ? 'R' : 'L';
          const s0 = (dir * (c.hands[lead].x - c.hands[trail].x) > 0.5) ? trail : lead;
          out: for (const s of [s0, s0 === 'L' ? 'R' : 'L']) for (const d of [{ x: dir, y: 0 }, { x: dir, y: 0.5 }, { x: dir, y: -0.5 }, { x: dir, y: 1 }, { x: dir, y: -1 }]) if (c.findTarget(s, d.x, d.y)) { inp[s] = d; mode.moves++; break out; } if (!inp.L && !inp.R) mode.idle++; } else if (mode && !mode.done) mode.rt++; }
      else if (mode) inp = { L: null, R: null };
      g.step({ classic: inp });
      for (const e of g.takeEvents()) {
        if (e.type === 'dropWarn' && g.state === 'play') { const th = threat(c, e.x); watch.set(e.id, th); if (th) { T++; if (!mode) mode = { b0: c.body.x, l0: c.hands.L.x, r0: c.hands.R.x, moves: 0, idle: 0, rt: 0, dir: c.body.x - e.x >= 0 ? 1 : -1, x: e.x, n0: n, nGo: n + Math.round(react * 60), id: e.id }; } else safe++; }
        if (e.type === 'dropBreak') { if (watch.get(e.id)) { if (e.onHit) { hitT++; const k = !mode || mode.id !== e.id ? 'unhandled' : mode.done ? 'afterDone' : n < mode.nGo ? 'beforeReact' : 'moving'; if (k === 'moving' && process.env.DETAIL && diff === 'standard' && react === 0.3) console.log(id, seed, 'drop x', mode.x.toFixed(2), 'body', mode.b0.toFixed(2), '→', c.body.x.toFixed(2), 'L', mode.l0.toFixed(2), '→', c.hands.L.x.toFixed(2), 'R', mode.r0.toFixed(2), '→', c.hands.R.x.toFixed(2), 'dir', mode.dir, 'flip', !!mode.flipped, 'moves', mode.moves, 'idleTicks', mode.idle, 'reachTicks', mode.rt, 'bodyLag', (c.bodyTarget()?.x - c.body.x).toFixed(2), 't', ((n - mode.n0) / 60).toFixed(2)); cls[k] = (cls[k] || 0) + 1; } } watch.delete(e.id); if (mode && mode.id === e.id) { if (threat(c, mode.x)) stuck++; mode = null; } }
      }
    }
  }
  tt.sort((a, b) => a - b);
  console.log(JSON.stringify(cls)); console.log(`反応 ${react}s ${diff}: 当たる位置の落下物 ${T}（安全な位置 ${safe}）→ 命中 ${hitT}（${Math.round(hitT / Math.max(1, T) * 100)}%）、逃げきれないまま ${stuck}、逃げ終わるまで 中央 ${tt[Math.floor(tt.length / 2)]?.toFixed(2)}s・最長 ${tt.at(-1)?.toFixed(2)}s`);
}
