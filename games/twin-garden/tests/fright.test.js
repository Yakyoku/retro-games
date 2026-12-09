import test from 'node:test';
import assert from 'node:assert/strict';
import { makeFright, stepFright, FRIGHT } from '../shared/anim/crowd.js';

test('驚きが仲間へ伝わる: となりの子は 0.15 秒遅れて驚き、遠い子とその先へは伝わらない。元の子が落ち着いても少し残る', () => {
  const ms = [{ id: 1, x: 0, y: 0, alive: true }, { id: 2, x: 1, y: 0, alive: true }, { id: 3, x: 2.2, y: 0, alive: true }, { id: 4, x: 8, y: 0, alive: true }];
  const st = makeFright(); let near = true; const at = [];
  for (let f = 0; f < 90; f++) { if (f === 30) near = false; const r = stepFright(st, ms, (m) => near && m.id === 1, 1 / 60); at.push(r); }
  const first2 = at.findIndex((r) => r.scared.has(2));
  assert.ok(Math.abs(first2 / 60 - FRIGHT.delay) < 2 / 60, `2 番目が驚く ${first2}`);
  assert.ok(at.every((r) => !r.scared.has(4)), '遠い子は驚かない');
  assert.ok(at.every((r) => !r.scared.has(3)), '伝わった子の先へは伝えない（1→3 は 2.2 で遠い）');
  assert.ok(at[31].scared.has(2) && !at[31].scared.has(1), '元の子が落ち着いても残る');
  const end2 = at.findIndex((r, i) => i > 30 && !r.scared.has(2));
  assert.ok(Math.abs((end2 - 30) / 60 - FRIGHT.linger) < 3 / 60, `残る長さ ${end2 - 30}`);
});
