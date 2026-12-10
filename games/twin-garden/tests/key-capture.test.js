// キー設定の受付は、指やマウスでほかの項目を押したり別のメニューへ移ったりしたら終わる（キーボードの無い端末で受付が残らない）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { App } from '../shared/app.js';
import { defaults } from '../shared/ui/save.js';
import { stripRuby } from '../shared/ui/menus.js';

function fakeApp() {
  const app = Object.create(App.prototype);
  Object.assign(app, {
    variant: '2d', inXR: false, game: null, screen: 'title', capturing: null,
    store: { data: defaults(), save() {} },
    input: { keys: { ...defaults().settings.keys }, capture: null, releaseAll() {} },
    audio: { unlock() {}, sfx() {}, ready: false },
    ui: { showMenu() {}, hideMenu() {} },
  });
  if (!app.input.keys.rUp) app.input.keys = { rUp: 'KeyW', rDown: 'KeyS', rLeft: 'KeyA', rRight: 'KeyD', bUp: 'ArrowUp', bDown: 'ArrowDown', bLeft: 'ArrowLeft', bRight: 'ArrowRight' };
  return app;
}
const idx = (app, name) => app.menuDef.items.findIndex((it) => stripRuby(it.label) === name);

test('受付中に「戻る」を押すと受付が終わる', () => {
  const app = fakeApp();
  app.openMenu('keys');
  app.activate(0);
  assert.ok(app.capturing && app.input.capture);
  app.activate(idx(app, '戻る'));
  assert.equal(app.menuId, 'settings');
  assert.equal(app.capturing, null);
  assert.equal(app.input.capture, null);
});

test('受付中に別のキーの項目を押すと、そちらの受付に替わる', () => {
  const app = fakeApp();
  app.openMenu('keys');
  app.activate(0);
  const first = app.capturing;
  app.activate(1);
  assert.notEqual(app.capturing, first);
  assert.ok(app.input.capture);
  app.input.capture('KeyQ');
  assert.equal(app.capturing, null);
  assert.ok(Object.values(app.input.keys).includes('KeyQ'));
});

test('受付中に「初期設定に戻す」を押すと受付が終わる', () => {
  const app = fakeApp();
  app.openMenu('keys');
  app.activate(2);
  app.activate(idx(app, '初期設定に戻す'));
  assert.equal(app.capturing, null);
  assert.equal(app.input.capture, null);
});
