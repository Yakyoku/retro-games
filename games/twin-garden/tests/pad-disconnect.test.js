// 遊んでいる途中でゲームパッドが外れたら一時停止する
import { test } from 'node:test';
import assert from 'node:assert/strict';

test('gamepaddisconnected で autoPause が呼ばれ、遊ぶ画面なら一時停止になる', async () => {
  const handlers = {};
  const prevAdd = globalThis.addEventListener, prevDoc = globalThis.document;
  globalThis.addEventListener = (t, f) => { (handlers[t] ||= []).push(f); };
  globalThis.document = { addEventListener() {}, hidden: false };
  try {
    const { App } = await import('../shared/app.js');
    const app = new App({ variant: '2d', view: { setGame() {} }, ui: { showMenu() {}, hideMenu() {}, hud() {} } });
    assert.ok(handlers.gamepaddisconnected?.length, 'gamepaddisconnected を聞いている');
    let paused = 0;
    app.screen = 'play'; app.game = { phase: 'play' }; app.pause = () => { paused++; };
    for (const f of handlers.gamepaddisconnected) f();
    assert.equal(paused, 1);
    app.screen = 'title'; for (const f of handlers.gamepaddisconnected) f();
    assert.equal(paused, 1, 'メニューの画面では何もしない');
  } finally { globalThis.addEventListener = prevAdd; globalThis.document = prevDoc; }
});
