// 敵の踏み出し・止まり（自走 133 回目）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { motionTrack, responsePose } from '../shared/rules.js';
import { drawChaser, drawFire } from '../shared/sprites2d.js';

test('motionTrack: 動き始め・止まりからの秒を数え、間が空いたら落ち着いた状態から', () => {
  const s = {}; assert.deepEqual(motionTrack(s, false, 0), { go: 0, still: 9 });
  const a = motionTrack(s, true, 0.1); assert.ok(a.go > 0 && a.go < 0.01 && a.still === 0);
  const b = motionTrack(s, true, 0.2); assert.ok(Math.abs(b.go - 0.1) < 1e-9);
  const c = motionTrack(s, false, 0.25); assert.ok(c.still > 0 && c.still < 0.01 && c.go === 0);
  assert.deepEqual(motionTrack(s, true, 5), { go: 9, still: 0 });
});
test('踏み出しの直後は前へ倒れ込み、0.5 秒で落ち着く', () => {
  const s = {}; motionTrack(s, false, 0); motionTrack(s, true, 0.01);
  const early = responsePose(motionTrack(s, true, 0.09).go, 0), late = responsePose(motionTrack(s, true, 0.6).go, 0);
  assert.ok(early.lean > 0.12 && late.lean < 0.02, `${early.lean} / ${late.lean}`);
});
function rec() { const rot = []; return new Proxy({}, { get(o, k) { if (k === 'rot') return rot; if (k === 'rotate') return (a) => rot.push(a); if (k === 'createRadialGradient' || k === 'createLinearGradient') return () => ({ addColorStop() {} }); return o[k] ?? (() => {}); }, set(o, k, v) { o[k] = v; return true; } }); }
test('プクモ・ボイランの絵は進む向きへ倒れ込み、ボイランの方が小さい', () => {
  const R = responsePose(0.08, 0), base = { state: 'walk', t: 1, anim: 0, amt: 0, look: [0, 0], hopW: 0, spd: 0 };
  const lean = (fn, face, resp) => { const c = rec(); fn(c, 0, 0, 1, { ...base, face, flip: face === 'left' ? -1 : 1, resp }, 0); return c.rot.find((a) => Math.abs(Math.abs(a) - R.lean * (fn === drawChaser ? 0.55 : 0.45)) < 1e-9); };
  assert.ok(lean(drawChaser, 'right', R) > 0 && lean(drawChaser, 'left', R) < 0);
  assert.ok(lean(drawFire, 'right', R) > 0 && lean(drawFire, 'right', R) < lean(drawChaser, 'right', R));
  assert.equal(lean(drawChaser, 'right', null), undefined);
});
