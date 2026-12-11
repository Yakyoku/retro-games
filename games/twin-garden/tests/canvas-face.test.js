// VR の板の 2 人の顔（改善 200）: タイトル・結果・ゲームオーバーで顔の気持ちが 2D の DOM と同じか、描いても例外が出ないか
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { drawCanvasFace, drawSpark, boardMood, boardFacePose, BOARD_FACE, FACE_MOODS } from '../shared/ui/canvas-face.js';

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
  assert.match(src, /this\.faces\.forEach/);
  assert.match(src, /animate\(t\)/);
  const main = fs.readFileSync(new URL('../experiments/02-vr/main.js', import.meta.url), 'utf8');
  assert.match(main, /vrui\.animate\(/);
  assert.match(src, /d\.record/);
});

test('板の顔のまばたき（改善 201）: アカネ 4.3 秒・ソラ 5.7 秒おきに 0.13 秒、よろこぶ顔と動きを減らす設定ではしない', () => {
  const count = (who, mood, red = false) => { let n = 0, prev = false; for (let t = 0; t < 60; t += 1 / 120) { const c = boardFacePose(who, mood, t, red).closed; if (c && !prev) n++; prev = c; } return n; };
  assert.equal(count('r', 'normal'), Math.ceil(60 / 4.3));
  assert.ok(Math.abs(count('b', 'normal') - 60 / 5.7) <= 1);
  assert.equal(count('r', 'joy'), 0);
  assert.equal(count('r', 'normal', true), 0);
  assert.ok(count('r', 'sad') > 0);
  // 閉じている時間は BOARD_FACE.blinkSec
  let closed = 0; for (let t = 0; t < 4.3; t += 1 / 1000) if (boardFacePose('r', 'normal', t).closed) closed += 1 / 1000;
  assert.ok(Math.abs(closed - BOARD_FACE.blinkSec) < 0.005);
});

test('板の顔の動き: 跳ね・揺れは小さく、なめらか（1/60 秒の変化が小さい）、動きを減らす設定では止まる', () => {
  for (const mood of FACE_MOODS) for (const who of ['r', 'b']) {
    let prev = boardFacePose(who, mood, 0), moved = 0;
    for (let t = 1 / 60; t < 10; t += 1 / 60) {
      const p = boardFacePose(who, mood, t);
      assert.ok(Math.abs(p.dy) <= 0.2 && Math.abs(p.rot) <= 0.1, `${who} ${mood}`);
      assert.ok(Math.abs(p.dy - prev.dy) < 0.025 && Math.abs(p.rot - prev.rot) < 0.01, `${who} ${mood} t=${t}`);
      moved = Math.max(moved, Math.abs(p.dy) + Math.abs(p.rot)); prev = p;
    }
    assert.ok(moved > 0.03, `${who} ${mood} が動かない`);
    assert.deepEqual(boardFacePose(who, mood, 3.3, true), { dy: 0, rot: 0, closed: false });
  }
  // よろこぶ顔は 2 人が交互に跳ねる
  const a = boardFacePose('r', 'joy', 0.35), b = boardFacePose('b', 'joy', 0.35);
  assert.ok(a.dy < -0.12 && b.dy > -0.04);
});

test('閉じた目の顔は開いた目と描き方が違う', () => {
  const o = fakeCtx(), c = fakeCtx();
  drawCanvasFace(o, 64, 64, 112, 'r', 'normal', false); drawCanvasFace(c, 64, 64, 112, 'r', 'normal', true);
  assert.notEqual(o.log.join(), c.log.join());
});

test('板の顔の黒目がずれる（改善 203）: look を渡すと黒目の位置が変わり、レーザーの先・選んでいる行を見る仕組みがある', () => {
  const pts = (look) => { const xs = []; const g = fakeCtx(); g.arc = (x, y, r) => { if (r === 2.4) xs.push([x, y]); }; drawCanvasFace(g, 64, 64, 112, 'r', 'normal', false, look); return xs; };
  const a = pts(null), b = pts({ tx: -1.5, ty: -1 });
  assert.equal(a.length, 2);
  assert.deepEqual(b.map(([x, y]) => [x + 1.5, y + 1]), a);
  const src = fs.readFileSync(new URL('../experiments/02-vr/vrui.js', import.meta.url), 'utf8');
  assert.match(src, /lookOffset\(/); assert.match(src, /setLook\(uv\)/); assert.match(src, /lookTarget\(\)/);
  const main = fs.readFileSync(new URL('../experiments/02-vr/main.js', import.meta.url), 'utf8');
  assert.match(main, /vrui\.setLook\(lookUV\)/);
});
