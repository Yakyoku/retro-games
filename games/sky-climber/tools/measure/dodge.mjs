// 落下物をよけきれるかの計測: 「予告を見たら、反応時間のあと横へ逃げる」自動操作で各棟を登らせ、命中を数える。
// 使い方: node tools/measure/dodge.mjs（DETAIL=1 で、逃げている途中に当たった場面を 1 件ずつ出す）
import { Game } from '../../src/core/game.js';
import { classicBot } from '../../src/core/bot.js';
const BODY = 0.51, HAND = 0.43;   // 当たり判定（落下物 0.16 ＋ 体 0.30／手 0.22）に少し余裕を足した幅
const threatBy = (c, x) => Math.abs(c.body.x - x) < BODY || ['L', 'R'].some((s) => Math.abs(c.hands[s].x - x) < HAND);
const DIRS = (dir) => [[dir, 0], [dir, 0.5], [dir, -0.5], [dir, 1], [dir, -1]];
for (const react of [0.3, 0.6]) for (const diff of ['beginner', 'standard', 'challenge']) {
  let T = 0, hitT = 0, safe = 0; const cls = {}, tt = [];
  for (const id of ['b1', 'b2', 'b3', 'b4']) for (let seed = 1; seed <= 6; seed++) {
    const g = new Game({ stageId: id, difficulty: diff, seed: seed * 7919 }), bot = classicBot(g), c = g.climber; g.run.lives = 9999;
    let n = 0, dir = 0, neutral = false, t0 = 0; const seen = new Map();   // seen: 落下物 id → { threat, n（予告の時刻）}
    while (g.state !== 'clear' && n++ < 60 * 900) {
      // 反応時間を過ぎた、まだ落ちきっていない落下物
      const live = g.hz.items.filter((it) => (it.phase === 'warn' || it.phase === 'fall') && it.y > c.body.y - 0.8 && seen.has(it.id) && n - seen.get(it.id).n >= react * 60);
      const danger = live.filter((it) => threatBy(c, it.x));
      let inp;
      if (g.state !== 'play') { inp = { L: null, R: null }; dir = 0; }
      else if (danger.length) {
        inp = { L: null, R: null };
        if (!dir) { // 逃げる向き: 近い落下物から離れる側。ビルの端や、別の落下物がある側は避ける
          const x = danger[0].x, away = c.body.x - x >= 0 ? 1 : -1;
          const bad = (d) => Math.abs(c.body.x + d * 1.0) > g.b.halfW - 0.3 || live.some((it) => !danger.includes(it) && (it.x - c.body.x) * d > 0 && Math.abs(it.x - c.body.x) < 1.6) || !['L', 'R'].some((s) => DIRS(d).some((v) => c.findTarget(s, v[0], v[1])));
          dir = bad(away) && !bad(-away) ? -away : away; t0 = n;
        }
        if (!c.hands.L.reach && !c.hands.R.reach) {
          if (neutral) neutral = false;   // 1 回ごとに中立へ戻す（倒しっぱなしでは次の手が出ない）
          else { const free = ['L', 'R'].find((s) => c.hands[s].hold == null), lead = dir < 0 ? 'L' : 'R', trail = dir < 0 ? 'R' : 'L';
            const order = free ? [free] : (dir * (c.hands[lead].x - c.hands[trail].x) > 0.5 ? [trail, lead] : [lead, trail]);
            out: for (const s of order) for (const v of DIRS(dir)) if (c.findTarget(s, v[0], v[1])) { inp[s] = { x: v[0], y: v[1] }; break out; }
            neutral = true; }
        }
      } else if (live.length) { inp = { L: null, R: null }; if (dir) { tt.push((n - t0) / 60); dir = 0; } }   // 逃げ終わり。落ちきるまで待つ
      else { inp = bot(); dir = 0; }
      g.step({ classic: inp });
      for (const e of g.takeEvents()) {
        if (e.type === 'dropWarn') { const th = g.state === 'play' && threatBy(c, e.x); seen.set(e.id, { th, n, b0: c.body.x }); if (th) T++; else safe++; }
        if (e.type === 'dropBreak') { const s = seen.get(e.id); if (s && e.onHit) { const k = s.th ? (n - s.n < react * 60 ? 'beforeReact' : 'threatAtWarn') : 'movedInto'; cls[k] = (cls[k] || 0) + 1; if (s.th) hitT++;
            if (process.env.DETAIL && diff === 'standard' && react === 0.3) console.log(k, id, seed, 'drop x', e.x.toFixed(2), 'body', s.b0.toFixed(2), '→', c.body.x.toFixed(2), 'L', c.hands.L.x.toFixed(2), c.hands.L.hold == null ? 'free' : '', 'R', c.hands.R.x.toFixed(2), c.hands.R.hold == null ? 'free' : '', 'dir', dir, 'halfW', g.b.halfW, 't', ((n - s.n) / 60).toFixed(2)); }
          seen.delete(e.id); }
      }
    }
  }
  tt.sort((a, b) => a - b);
  console.log(`反応 ${react}s ${diff}: 予告の時点で当たる位置 ${T}（安全な位置 ${safe}）→ そのうち命中 ${hitT}（${Math.round(hitT / Math.max(1, T) * 100)}%）、内訳 ${JSON.stringify(cls)}、逃げ終わるまで 中央 ${tt[Math.floor(tt.length / 2)]?.toFixed(2)}s・最長 ${tt.at(-1)?.toFixed(2)}s`);
}
