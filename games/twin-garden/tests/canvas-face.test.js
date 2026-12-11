// VR の板の 2 人の顔（改善 200）: タイトル・結果・ゲームオーバーで顔の気持ちが 2D の DOM と同じか、描いても例外が出ないか
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { drawCanvasFace, drawSpark, boardMood, FACE_MOODS } from '../shared/ui/canvas-face.js';

function fakeCtx() {
  const log = [];
  return new Proxy({ log }, {
    get(t, k) { if (k in t) return t[k]; if (k === 'createRadialGradient') return () => ({ addColorStop() {} }); return (...a) => { log.push(k); }; },
    set(t, k, v) { t[k] = v; return true; },
  });
}

test('板の顔の気持ちはメニューの定義から（タイトルはふだん、結果・ゲームオーバーは mood、ほかはなし）', () => {
  assert.equal(boardMood({ id: 'title' }), 'normal');
  assert.equal(boardMood({ id: 'result', mood: 'joy' }), 'joy');
  assert.equal(boardMood({ id: 'gameover', mood: 'sad' }), 'sad');
  assert.equal(boardMood({ id: 'settings' }), null);
  assert.equal(boardMood({ id: 'x', mood: 'angry' }), null);
  assert.equal(boardMood(null), null);
});

test('3 つの気持ち×2 人を描いても例外がなく、気持ちごとに描き方が違う', () => {
  const sig = {};
  for (const mood of FACE_MOODS) for (const who of ['r', 'b']) {
    const g = fakeCtx();
    drawCanvasFace(g, 100, 100, 80, who, mood);
    assert.ok(g.log.length > 10);
    sig[mood + who] = g.log.join(',');
  }
  assert.notEqual(sig.normalr, sig.joyr); assert.notEqual(sig.normalr, sig.sadr); assert.notEqual(sig.joyr, sig.sadr);
  assert.notEqual(sig.normalr, sig.normalb); // ソラは角丸
  const g = fakeCtx(); drawSpark(g, 10, 10, 8); assert.ok(g.log.includes('fill'));
  // 字（fillText）は使わない（VR の板の字の点検に混ざらないように）
  assert.ok(!Object.values(sig).some((s) => s.includes('fillText')));
});

test('vrui.js の drawMenu が顔を描く', () => {
  const src = fs.readFileSync(new URL('../experiments/02-vr/vrui.js', import.meta.url), 'utf8');
  assert.match(src, /boardMood\(d\)/);
  assert.match(src, /drawCanvasFace\(g, W \/ 2 - off/);
  assert.match(src, /d\.record/);
});
