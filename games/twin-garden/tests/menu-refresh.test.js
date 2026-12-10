// メニューを作り直したとき（VR の出入り・設定の変更）、選んでいる項目が範囲の外に残らない
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { App } from '../shared/app.js';
import { defaults } from '../shared/ui/save.js';
import { stripRuby } from '../shared/ui/menus.js';

function fakeApp() {
  const app = Object.create(App.prototype);
  Object.assign(app, {
    variant: 'vr', inXR: true, xrSupported: true, screen: 'pause', capturing: null,
    game: { phase: 'play', mode: 'arcade' },
    store: { data: defaults(), save() {} },
    input: { keys: {}, capture: null, releaseAll() {} },
    audio: { unlock() {}, sfx() {}, setVolume() {}, ready: false },
    ui: { showMenu() {}, hideMenu() {} },
    emitChange() {},
  });
  return app;
}
const label = (app) => stripRuby(app.menuDef.items[app.focus].label);

test('一時停止で「VRを終わる」を選んで VR を終えると、範囲の中の「再開」が選ばれる', () => {
  const app = fakeApp();
  app.openMenu('pause');
  app.focus = app.menuDef.items.findIndex((it) => /終/.test(stripRuby(it.label)) && /VR/.test(it.label));
  assert.ok(app.focus >= 3);
  app.inXR = false; app.refreshMenu();
  assert.ok(app.focus < app.menuDef.items.length);
  assert.equal(label(app), '再開');
});

test('項目が残っていれば同じ項目を選んだまま（タイトルへ）', () => {
  const app = fakeApp();
  app.openMenu('pause');
  app.focus = app.menuDef.items.findIndex((it) => stripRuby(it.label) === 'タイトルへ');
  app.inXR = false; app.refreshMenu();
  assert.equal(label(app), 'タイトルへ');
});

test('設定を変えても選んでいる項目は動かない', () => {
  const app = fakeApp();
  app.openMenu('settings');
  app.focus = 3;
  const before = label(app);
  app.setSetting('mute', true);
  assert.equal(label(app), before);
});
