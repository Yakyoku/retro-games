// 終わりの演出の間（ゲームオーバー・全面クリアの後、結果の画面が出るまで）は一時停止を開かない
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { App } from '../shared/app.js';
import { defaults } from '../shared/ui/save.js';

function fakeApp(phase) {
  const app = Object.create(App.prototype);
  Object.assign(app, {
    variant: '2d', inXR: false, screen: 'play', capturing: null,
    game: { phase, mode: 'arcade', events: [] },
    store: { data: defaults(), save() {} },
    input: { keys: {}, capture: null, faceBlue: false, releaseAll() {} },
    audio: { unlock() {}, sfx() {}, songPos() { return null; }, stopSong() {}, pause() {}, ready: false },
    ui: { showMenu() {}, hideMenu() {} },
    emitChange() {},
  });
  return app;
}

test('遊んでいる間は一時停止できる', () => {
  const app = fakeApp('play');
  app.command('pause');
  assert.equal(app.screen, 'pause');
  assert.equal(app.menuId, 'pause');
});

for (const phase of ['gameover', 'complete']) {
  test(`${phase} の演出の間は一時停止しない（キー・タブの切り替えとも）`, () => {
    const app = fakeApp(phase);
    app.command('pause');
    app.command('back');
    app.autoPause('hidden');
    assert.equal(app.screen, 'play');
    assert.equal(app.menuId, undefined);
  });
}
