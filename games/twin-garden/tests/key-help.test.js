// 操作の案内（遊び方・一時停止・練習 1 の説明）が、キー設定で変えたキーを出す（前は「WASD」「矢印キー」と書いてあった）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { keySetName, withKeyNames, DEFAULT_KEYS } from '../shared/ui/input.js';
import { buildMenu, stripRuby } from '../shared/ui/menus.js';
import { defaults } from '../shared/ui/save.js';
import { LESSONS } from '../shared/core/stages.js';
import { bannerModel } from '../shared/ui/banner-lines.js';

const IJKL = { ...DEFAULT_KEYS, rUp: 'KeyI', rLeft: 'KeyJ', rDown: 'KeyK', rRight: 'KeyL' };
const app = (keys) => ({ store: { data: defaults() }, variant: '2d', input: { keys } });
const text = (m) => stripRuby([...(m.lines || []), ...m.items.map((i) => i.desc || '')].join('\n'));

test('4 つのキーの呼び名', () => {
  assert.equal(keySetName(DEFAULT_KEYS, 'r'), 'WASD');
  assert.equal(stripRuby(keySetName(DEFAULT_KEYS, 'b')), '矢印キー');
  assert.equal(keySetName(IJKL, 'r'), 'IJKL');
  assert.equal(keySetName({ ...DEFAULT_KEYS, bUp: 'ShiftLeft' }, 'b'), 'ひだりShift ← ↓ →');
  // 赤と青を入れ替えても、それぞれの並びの名前で呼ぶ
  const sw = { rUp: 'ArrowUp', rDown: 'ArrowDown', rLeft: 'ArrowLeft', rRight: 'ArrowRight', bUp: 'KeyW', bDown: 'KeyS', bLeft: 'KeyA', bRight: 'KeyD' };
  assert.equal(stripRuby(keySetName(sw, 'r')), '矢印キー');
  assert.equal(keySetName(sw, 'b'), 'WASD');
  assert.equal(keySetName(null, 'r'), 'WASD');
});

test('遊び方と一時停止の操作のおさらいが変えたキーを出す', () => {
  for (const id of ['howto', 'pause']) {
    const def = text(buildMenu(app(DEFAULT_KEYS), id));
    assert.match(def, /WASD/, id);
    const t = text(buildMenu(app(IJKL), id));
    assert.doesNotMatch(t, /WASD/, id);
    assert.match(t, /IJKL/, id);
    assert.match(t, /矢印キー/, id);
  }
});

test('練習 1 の説明（一覧と始まりの帯）も変えたキーを出す', () => {
  const list = buildMenu(app(IJKL), 'practice');
  assert.ok(list.items.some((i) => /IJKL/.test(stripRuby(i.desc || ''))));
  assert.ok(!list.items.some((i) => /WASD/.test(stripRuby(i.desc || ''))));
  const g = { phase: 'intro', def: { lesson: true, name: LESSONS[0].name, steps: LESSONS[0].steps } };
  const lines = (k) => bannerModel(g, k).map((l) => stripRuby(l.t || '')).join('\n');
  assert.match(lines(null), /WASD/);
  assert.match(lines(IJKL), /IJKL/);
  assert.doesNotMatch(lines(IJKL), /WASD/);
  assert.equal(withKeyNames('赤（WASD・左）と青（矢印・右）', { ...DEFAULT_KEYS, bUp: 'KeyU', bLeft: 'KeyH', bDown: 'KeyN', bRight: 'KeyM' }), '赤（WASD・左）と青（UHNM・右）');
});
