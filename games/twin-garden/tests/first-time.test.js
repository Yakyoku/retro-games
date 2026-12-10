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
