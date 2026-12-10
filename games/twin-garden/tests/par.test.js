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

test('目標時間: 画面に出す目標はどこも parSec を使う（式を書き写さない）', async () => {
  const { readFileSync, readdirSync } = await import('node:fs');
  const files = ['shared/ui', 'experiments/01-2d', 'experiments/02-vr', 'shared/core'].flatMap((d) => readdirSync(new URL(`../${d}/`, import.meta.url)).filter((f) => f.endsWith('.js')).map((f) => `${d}/${f}`));
  for (const f of files) {
    if (f === 'shared/core/game.js') continue;
    assert.ok(!/mush\.length \* 2/.test(readFileSync(new URL(`../${f}`, import.meta.url), 'utf8')), `${f} に目標時間の式の写し`);
  }
});

test('クリアの一言: 足りなかったものだけを言う', async () => {
  const { starHint } = await import('../shared/ui/dom-ui.js');
  const def = STAGES[11], par = parSec(def);
  assert.equal(starHint({ stars: 3, stageTicks: 60, stageMisses: 0, def }), '');
  assert.match(starHint({ stars: 2, stageTicks: (par + 7) * 60, stageMisses: 0, def }), /あと 7\[秒\|びょう\]/);
  assert.equal(starHint({ stars: 2, stageTicks: 60, stageMisses: 1, def }), 'ミスなしなら ★★★');
  assert.match(starHint({ stars: 1, stageTicks: (par + 1) * 60, stageMisses: 2, def }), new RegExp(`${par}\\[秒`));
});

test('画面の秒と星の判定が食い違わない（目標ちょうどを少し超えたら、表示も目標を超える）', async () => {
  const { stageSec, parSec, stageStars } = await import('../shared/core/game.js');
  const { starHint, parClock } = await import('../shared/ui/dom-ui.js');
  const def = { par: 105, mush: [] };
  for (const ticks of [105 * 60, 105 * 60 + 1, 105 * 60 + 24, 105 * 60 + 30, 104 * 60 + 40]) {
    const fast = stageStars(ticks / 60, 0, def) === 3;
    assert.equal(stageSec(ticks) <= parSec(def), fast, `ticks ${ticks}`);
    const g = { stageTicks: ticks, stageMisses: 0, def, stars: stageStars(ticks / 60, 0, def) };
    if (!fast) assert.match(starHint(g), /あと [1-9]/, '時間だけ足りないときは「あと N秒」');
    assert.equal(/lost/.test(parClock(g)), !fast);
  }
});
