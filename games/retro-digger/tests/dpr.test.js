// 拡大率が変わったら描き直す（12/9: 別の拡大率のモニターへ移しても resize が来ず、キャンバスが古い解像度のままぼやけていた）
import { test } from 'node:test';
import assert from 'node:assert/strict';

test('画面の拡大率が変わったときだけ、描き直しを 1 回呼ぶ（change の通知が来ない環境でも見張りで気づく）', async () => {
  const timers = [], saved = { window: globalThis.window, setInterval: globalThis.setInterval, matchMedia: globalThis.matchMedia };
  globalThis.window = { devicePixelRatio: 1 };
  globalThis.setInterval = (fn) => { timers.push(fn); return 1; };
  const queries = []; globalThis.matchMedia = (q) => { const mq = { q, l: null, addEventListener: (t, f) => { mq.l = f; }, removeEventListener: () => { mq.l = null; } }; queries.push(mq); return mq; };
  try {
    const { onDprChange } = await import('../shared/ui.js');
    let n = 0; onDprChange(() => n++);
    assert.equal(queries.at(-1).q, '(resolution: 1dppx)');
    timers[0](); assert.equal(n, 0, '変わっていないのに呼んだ');
    window.devicePixelRatio = 2; timers[0](); assert.equal(n, 1);
    assert.equal(queries.at(-1).q, '(resolution: 2dppx)', '新しい拡大率で見張り直していない');
    queries.at(-1).l?.(); timers[0](); assert.equal(n, 1, '同じ変化で 2 回呼んだ');
    window.devicePixelRatio = 1.25; queries.at(-1).l(); assert.equal(n, 2, 'change の通知で呼ばれない');
  } finally { Object.assign(globalThis, saved); }
});
