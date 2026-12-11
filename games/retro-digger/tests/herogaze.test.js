import test from 'node:test';
import assert from 'node:assert';
import { heroGaze } from '../shared/rules.js';

test('主人公は身構えの強さの分だけ、近い敵の方を目で追う', () => {
  assert.deepStrictEqual(heroGaze(3, 0, 0, 1), [0, 0]);
  const f = heroGaze(2, 0, 1, 1); assert.ok(Math.abs(f[0] - 1) < 1e-9 && f[1] === 0, '前の敵');
  const u = heroGaze(0, -2, 0.5, 1); assert.ok(Math.abs(u[1] + 0.5) < 1e-9, '上の敵（半分の強さ）');
  const back = heroGaze(-2, 0, 1, 1); assert.ok(back[0] === -0.4, '後ろは浅く');
  const left = heroGaze(-2, 0, 1, -1); assert.ok(Math.abs(left[0] - 1) < 1e-9, '左向きなら左の敵が前');
});
