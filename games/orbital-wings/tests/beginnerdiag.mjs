// 初心者モデル（反応の遅れ 0.13 秒）が Normal のどこで・何でミスするかを面ごとに集計する
// 使い方: node tests/beginnerdiag.mjs [面の番号をカンマ区切り]
import { Game } from '../shared/game.js';
import { makeBeginnerBot } from './skillbot.mjs';
for (const st of (process.argv[2] || '1,2,3,4,5,6,7').split(',').map(Number)) {
  const g = new Game({ stage: st, difficulty: 'normal', lives: 99, mode: 'practice', seed: 11 }); const bot = makeBeginnerBot(8); let n = 0; const hist = {}, why = {};
  while (!g.bossDone && n < 3600 * 9) { g.tick(bot(g)); n++; for (const e of g.drainEvents()) if (e.t === 'die') { const k = Math.floor(g.camX / 20) * 20; hist[k] = (hist[k] || 0) + 1; why[k + ':' + e.why] = (why[k + ':' + e.why] || 0) + 1; } }
  console.log('stage', st, 'done', !!g.bossDone, 'sec', Math.round(n / 60), 'deaths', g.stats.deaths, 'len', g.stage.length, 'cps', g.stage.checkpoints.join('/'), '\n ', JSON.stringify(why));
}
