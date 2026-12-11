// 上下半身（12/9: 走っても送気しても上半身の姿勢が変わらなかった）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { drawHero } from '../shared/sprites2d.js';

function rec() { const rot = []; const ctx = new Proxy({ rot }, { get(o, k) { if (k === 'rot') return rot; if (k === 'rotate') return (a) => rot.push(a); if (k === 'createRadialGradient') return () => ({ addColorStop() {} }); return o[k] ?? (() => {}); }, set(o, k, v) { o[k] = v; return true; } }); return ctx; }
const base = { face: 'right', dead: false, pumping: -1, guard: 0 };

test('走ると上半身が前へ傾き、頭はその 6 割を打ち消す。立ち止まると傾かない', () => {
  const run = rec(); drawHero(run, 0, 0, 1, { ...base, moving: true, walk: 0.3 }, 0);
  const [lean, head] = run.rot; assert.ok(lean > 0.07, String(lean)); assert.ok(Math.abs(head + lean * 0.6) < 1e-9);
  const still = rec(); drawHero(still, 0, 0, 1, { ...base, moving: false, still: 1, walk: 0.3 }, 0);
  assert.ok(Math.abs(still.rot[0]) < 1e-9);
});

test('送気の押し込みでは少し後ろへ反る', () => {
  const p = rec(); drawHero(p, 0, 0, 1, { ...base, moving: false, still: 1, walk: 0, pumping: 0.16 }, 0); assert.ok(p.rot[0] < -0.04, String(p.rot[0])); // 12/11: 突きの頂点は送気から 0.16（pumpStroke）
  const w = rec(); drawHero(w, 0, 0, 1, { ...base, moving: false, still: 1, walk: 0, pumping: 0.92 }, 0); assert.ok(w.rot[0] > 0.01, '次の送気の前は前へかがんで引く ' + w.rot[0]);
});
