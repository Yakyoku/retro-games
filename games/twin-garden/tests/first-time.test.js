// はじめての人の案内: タイトルで「練習」を選んだ状態にし「はじめてなら ここから」を出す。練習の一覧はまだの課を選んで開く
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildMenu, isFirstTime, FIRST_HINT, stripRuby } from '../shared/ui/menus.js';
import { defaults } from '../shared/ui/save.js';
import { LESSONS } from '../shared/core/stages.js';

const appWith = (st, extra = {}) => ({ store: { data: st }, variant: '2d', ...extra });

test('はじめての人はタイトルで練習が選ばれ、案内が出る', () => {
  const st = defaults();
  assert.equal(isFirstTime(st), true);
  for (const app of [appWith(st), appWith(st, { variant: 'vr', xrSupported: true, inXR: false }), appWith(st, { variant: 'vr', xrSupported: false })]) {
    const m = buildMenu(app, 'title');
    const it = m.items[m.focus];
    assert.equal(stripRuby(it.label), '練習');
    assert.equal(it.desc, FIRST_HINT);
  }
});

test('練習を 1 つ終えるか本番で得点があれば、ふだんどおり先頭', () => {
  for (const ch of [(s) => { s.lessonsDone = 1; }, (s) => { s.high.normal = 120; }]) {
    const st = defaults(); ch(st);
    assert.equal(isFirstTime(st), false);
    const m = buildMenu(appWith(st), 'title');
    assert.equal(m.focus ?? 0, 0);
    assert.ok(m.items.every((i) => i.desc !== FIRST_HINT));
  }
});

test('練習の一覧は、まだ終えていない最初の課を選んで開く', () => {
  for (let k = 0; k <= LESSONS.length; k++) {
    const st = defaults(); st.lessonsDone = k;
    const m = buildMenu(appWith(st), 'practice');
    assert.equal(m.focus, k < LESSONS.length ? k : 0);
    assert.equal(stripRuby(m.items[m.focus].label), stripRuby(LESSONS[m.focus].name));
  }
});

test('練習を途中でやめても、終えた課の数が残る（lessonReached）', async () => {
  const { Game } = await import('../shared/core/game.js');
  const { lessonReached } = await import('../shared/ui/save.js');
  const g = new Game({ difficulty: 'practice', mode: 'lesson', startStage: 0, seed: 1 });
  let done = lessonReached(g, g.events, 0);
  assert.equal(done, 0); // 最初の stage イベント（課 0）では増えない
  // 練習 1（キノコの子を全部）を終えると、次の課の stage イベントで 1 になる
  g.mush.forEach((m) => { m.alive = false; });
  let guard = 0;
  while (g.stageIndex < 1 && guard++ < 6000) { g.step({ r: { x: 0, y: 0 }, b: { x: 0, y: 0 } }); done = lessonReached(g, g.events, done); }
  assert.equal(done, 1);
  // やり直し（restart）の stage イベントでは増えない
  assert.equal(lessonReached(g, [{ type: 'stage', index: 3, restart: true }], 1), 1);
  // 途中から始めた課の stage イベントだけでは増えない／練習以外は変えない
  const h = new Game({ difficulty: 'practice', mode: 'lesson', startStage: 2, seed: 1 });
  assert.equal(lessonReached(h, h.events, 0), 0);
  const a = new Game({ difficulty: 'normal', seed: 1 });
  assert.equal(lessonReached(a, [{ type: 'stage', index: 3 }], 1), 1);
});

test('本番で次の面に入った時点で到達が増える（arcadeReached、途中でやめても面の練習に出る）', async () => {
  const { Game } = await import('../shared/core/game.js');
  const { arcadeReached } = await import('../shared/ui/save.js');
  const g = new Game({ difficulty: 'normal', mode: 'arcade', startStage: 0, seed: 3 });
  let r = arcadeReached(g, g.events, 1);
  assert.equal(r, 1);
  g.mush.forEach((m) => { m.alive = false; });
  let guard = 0;
  while (g.stageIndex < 1 && guard++ < 20000) {
    if (g.phase === 'bonus' || g.mode === 'bonus') { g.bonusT = 0; }
    g.step({ r: { x: 0, y: 0 }, b: { x: 0, y: 0 } }); r = arcadeReached(g, g.events, r);
  }
  assert.equal(g.stageIndex, 1);
  assert.equal(r, 2);
  // 本番以外・やり直しの同じ面では変えない
  const p = new Game({ difficulty: 'normal', mode: 'stagePractice', startStage: 5, seed: 1 });
  assert.equal(arcadeReached(p, p.events, 1), 1);
  assert.equal(arcadeReached(g, [{ type: 'stage', number: 2, restart: true }], 2), 2);
});
