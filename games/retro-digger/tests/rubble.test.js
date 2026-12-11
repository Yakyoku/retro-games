import test from 'node:test';
import assert from 'node:assert';
import { rubblePiece, RUBBLE_STAY } from '../shared/rules.js';

test('崩れた破片は床へ落ちて止まり、左右に散る', () => {
  for (let i = 0; i < 5; i++) { const end = rubblePiece(i, 1); assert.ok(end.y > 0.3 && end.y <= 0.34, '床 ' + end.y); assert.ok(end.a > 0.99); }
  const xs = [0, 1, 2, 3, 4].map((i) => rubblePiece(i, 1).x); assert.ok(Math.max(...xs) > 0.3 && Math.min(...xs) < -0.2);
  let up = false; for (let k = 0.7; k < 1; k += 0.01) if (rubblePiece(0, k).y < rubblePiece(0, 1).y - 0.02) up = true; assert.ok(up, '着いて小さく跳ねる');
  assert.equal(rubblePiece(0, 0).a, 0);
});
test('消えた後も床に残り、最後の 0.6 秒で沈みながら消える', () => {
  assert.ok(rubblePiece(1, 1, 1.0).a > 0.99 && Math.abs(rubblePiece(1, 1, 1.0).y - rubblePiece(1, 1).y) < 1e-9, '残っている');
  const late = rubblePiece(1, 1, RUBBLE_STAY - 0.2); assert.ok(late.a < 0.5 && late.s < 0.18 && late.y > rubblePiece(1, 1).y);
  assert.ok(rubblePiece(1, 1, RUBBLE_STAY).a < 1e-9);
});
