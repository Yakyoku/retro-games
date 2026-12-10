// 目標時間（星 3 つの条件）の公平さ: どの面もボットの中央値の 1.9 倍以上の余裕がある（面によって 3 つ目の星が無理にならない）。
// 式（50＋2×数）より長くしたい面だけ def.par を置き、式より短くはしない（易しい面を急に難しくしない）
import test from 'node:test';
import assert from 'node:assert/strict';
import { STAGES } from '../shared/core/stages.js';
import { parSec } from '../shared/core/game.js';
import { runStage } from '../tools/par-bot.mjs';

test('目標時間: 式より短い def.par はない', () => {
  for (const d of STAGES) if (d.par) assert.ok(d.par > 50 + d.mush.length * 2, `${d.number} 面`);
});

test('目標時間: 全 12 面でボットの中央値の 1.9 倍以上', () => {
  STAGES.forEach((d, i) => {
    const secs = [0, 1, 2].map((s) => runStage(i, 1000 + s * 77)).map((r) => r.sec).filter((x) => x != null).sort((a, b) => a - b);
    const med = secs[1] ?? secs[0];
    assert.ok(parSec(d) >= med * 1.9, `${i + 1} 面: 目標 ${parSec(d)} 秒・ボット ${med?.toFixed(0)} 秒`);
  });
});
