// お知らせの帯: 2D（DomUI.banner の HTML）と VR（vrui の bannerLines）が同じ文面を出す。
// 以前は VR だけ練習の説明 3 つ目・ボーナスの時間・目標時間の新しい値が抜けていた
import test from 'node:test';
import * as fs from 'node:fs';
import assert from 'node:assert/strict';
import { STAGES, LESSONS } from '../shared/core/stages.js';
import { C } from '../shared/core/config.js';
import { DomUI } from '../shared/ui/dom-ui.js';
import { bannerText } from '../shared/ui/banner-lines.js';

const plain = (s) => s.replace(/<rt[^>]*>.*?<\/rt>/g, '').replace(/<[^>]+>/g, '').replace(/\[([^|\]]+)\|[^\]]+\]/g, '$1').replace(/☆/g, '★').replace(/[\s　]/g, '');
function html2d(g) {
  const self = { bannerEl: { className: '', innerHTML: '', hidden: false }, cache: {} };
  DomUI.prototype.banner.call(self, g);
  return self.bannerEl.innerHTML;
}
const bonusDef = { name: '記憶の宝', ruby: 'きおくのたから', tip: '[光|ひか]った[場所|ばしょ]を[囲|かこ]もう' };
const cases = [
  ...STAGES.map((def) => ({ phase: 'intro', def })),
  ...LESSONS.map((def) => ({ phase: 'intro', def })),
  { phase: 'bonusIntro', def: STAGES[0], bonus: { def: bonusDef } },
  ...[0, 1, 2, 3].flatMap((stars) => [0, 2].map((m) => ({ phase: 'clear', def: STAGES[11], stars, stageTicks: 60 * 200, stageMisses: m, pendingBonus: stars === 2 }))),
  { phase: 'miss', def: STAGES[0], lastMiss: { cause: 'energy' }, lives: 2 },
  { phase: 'miss', def: STAGES[0], lastMiss: { cause: 'enemy' }, lives: 0 },
  { phase: 'bonusEnd', def: STAGES[0], bonus: { great: true, points: 3000 } },
  { phase: 'gameover', def: STAGES[0] }, { phase: 'complete', def: STAGES[0], mode: 'arcade' },
];

test('お知らせ: 2D と VR の文面が同じ（全 12 面・練習・ボーナス・クリア 8 通り・ミス）', () => {
  for (const g of cases) assert.equal(plain(bannerText(g).join('')), plain(html2d(g)), `${g.phase} ${g.def.name}`);
});

test('お知らせ: 練習の説明は全部の行・ボーナスの時間は C.bonusSec', () => {
  for (const def of LESSONS) assert.equal(bannerText({ phase: 'intro', def }).length, 1 + def.steps.length);
  assert.ok(plain(bannerText(cases.find((g) => g.phase === 'bonusIntro')).join('')).includes(`${C.bonusSec}秒`));
  const { readFileSync } = fs;
  assert.ok(!/（20\[秒/.test(readFileSync(new URL('../shared/ui/dom-ui.js', import.meta.url), 'utf8')));
});
