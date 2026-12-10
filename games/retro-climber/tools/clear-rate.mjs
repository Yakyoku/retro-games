// 鉄骨レスキュー — 難易度の数値の目安: 危険をよける自動プレイ（入力だけ）で各面を 20 回ずつ遊び、
// 「ミス 2 回以内でクリア」の割合と、ミスの原因を progress/clear-rate.json に書く。
// 自動プレイは人より下手（先読みが短い）なので、絶対値ではなく難易度・面どうしの比較と、調整前後の比較に使う。
// 使い方: node games/retro-climber/tools/clear-rate.mjs [回数=20]
import { writeFileSync } from 'node:fs';
import { createGame, step, startLoop, startStage } from '../shared/core.js';
import { STAGES } from '../shared/stages.js';
import { Bot, ROUTES } from '../shared/bot.js';

if (process.env.LEAP === '0') Bot.leap = false;   // はしごから跳び降りる技を使わない自動プレイと比べる
const N = +process.argv[2] || 100;
const LOOPN = +(process.env.LOOP || 1);   // 2 なら 2 周目の強さで測る（startLoop を当てて面を選び直す）   // 20 回では誤差が大きかった（第2面 標準が 20 回で 65%、100 回で 45%）ので 100 回に
const out = { at: new Date().toISOString(), runs: N, rule: 'ミス 2 回以内でクリアした割合（やり直しでは出だしの間合いを変える）', result: {} };
for (const diff of ['easy', 'normal', 'hard']) {
  out.result[diff] = {};
  for (const st of STAGES) {
    let ok = 0, leaps = 0; const causes = {};
    for (let seed = 1; seed <= N; seed++) {
      const g = createGame({ stage: st.index, difficulty: diff, seed: seed * 7919 }); for (let k = 1; k < LOOPN; k++) startLoop(g); if (LOOPN > 1) startStage(g, st.index); g.lives = 99;
      let misses = 0, bot = new Bot(ROUTES[st.id], { dodge: true });
      for (let i = 0; i < 60 * 260 && misses < 12; i++) {
        step(g, bot.input(g));
        for (const e of g.events) if (e.type === 'ladderJump') leaps++; else if (e.type === 'miss') { misses++; causes[e.cause] = (causes[e.cause] || 0) + 1; }
        if (g.events.some((e) => e.type === 'respawn')) bot = Bot.resume(bot, ROUTES[st.id], g, { dodge: true, retry: misses });
        if (['clear', 'rescue'].includes(g.phase)) break;
      }
      if (['clear', 'rescue'].includes(g.phase) && misses <= 2) ok++;
    }
    out.result[diff][st.id] = { rate: ok / N, causes, ladderJumps: leaps };
    console.log(diff.padEnd(6), st.id.padEnd(10), `${Math.round(ok / N * 100)}%`, JSON.stringify(causes), `跳び降り ${leaps}`);
  }
}
if (LOOPN > 1) { writeFileSync(new URL(`../progress/clear-rate-loop${LOOPN}.json`, import.meta.url), JSON.stringify(out, null, 1) + '\n'); process.exit(0); }
writeFileSync(new URL('../progress/clear-rate.json', import.meta.url), JSON.stringify(out, null, 1) + '\n');
