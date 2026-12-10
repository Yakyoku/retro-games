// 予告の「×N」: previewCatch は game.js の captureIn と同じものを数える
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { previewCatch } from '../shared/core/preview.js';
import { audit } from '../tools/preview-audit.mjs';

test('previewCatch は形の中の生きているものだけ数える', () => {
  const poly = [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 4 }, { x: 0, y: 4 }];
  const g = {
    mush: [{ x: 1, y: 1, alive: true }, { x: 2, y: 2, alive: false }, { x: 9, y: 9, alive: true }],
    enemies: [{ x: 3, y: 3, alive: true, kind: 'patrol' }, { x: 6, y: 1, alive: true, kind: 'chaser' }],
  };
  const got = previewCatch(g, poly);
  assert.equal(got.length, 2);
  assert.deepEqual(got.map((p) => p.kind), ['mush', 'patrol']);
});

test('ボットの捕獲で、直前の予告の数と実際の捕獲数が合う', () => {
  const r = audit(1);
  assert.ok(r.catchChecked >= 20, `確かめた捕獲 ${r.catchChecked}`);
  assert.ok(r.catchMatch / r.catchChecked >= 0.9, `一致 ${r.catchMatch}/${r.catchChecked}`);
});

test('ねらえる（aim）は予告に捕まるものが入った瞬間だけ、捕獲より多すぎない回数で出る', async () => {
  const { runStage } = await import('../tools/par-bot.mjs');
  const { C } = await import('../shared/core/config.js');
  let aims = 0, caps = 0, last = -1e9, tick = 0, minGap = Infinity;
  for (let s = 0; s < 12; s++) runStage(s, 1000, (g) => {
    tick++;
    for (const e of g.events) {
      if (e.type === 'aim') { aims++; assert.ok(e.n > 0); minGap = Math.min(minGap, tick - last); last = tick; }
      if (e.type === 'capture' && e.n) caps++;
    }
  });
  assert.ok(aims >= caps * 0.5 && aims <= caps * 2, `ねらえる ${aims}・捕獲 ${caps}`);
  assert.ok(minGap >= Math.round(C.aimCoolSec * 60), `間隔 ${minGap}`);
});

test('previewHopeIds（期待する顔の子）は ×N に数えるキノコの子と同じ', async () => {
  const { runStage } = await import('../tools/par-bot.mjs');
  const { closePreview, previewHopeIds } = await import('../shared/core/preview.js');
  const { C } = await import('../shared/core/config.js');
  let checked = 0;
  runStage(0, 1000, (g) => {
    const pv = closePreview([g.red, ...g.rope.anchors.map((a) => g.pegs[a.peg]), g.blue], C.minLoopArea);
    const ids = previewHopeIds(g);
    const want = pv ? previewCatch(g, pv.poly).filter((p) => p.kind === 'mush').length : 0;
    assert.equal(ids.size, want); if (want) checked++;
  });
  assert.ok(checked > 10, `確かめた tick ${checked}`);
});
