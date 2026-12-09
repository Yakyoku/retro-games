// 色覚の違い（1 型・2 型・3 型、Machado 2009）を模擬して、色の変化だけで伝える合図が見分けられるかを確かめる
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PAL } from '../shared/sprites2d.js';

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const M = {
  正常: null,
  '1型': [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  '2型': [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
  '3型': [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.3039]],
};
const sim = (h, m) => { const c = hex(h).map(lin); return m ? m.map((r) => Math.min(1, Math.max(0, r[0] * c[0] + r[1] * c[1] + r[2] * c[2]))) : c; };
const lab = (c) => {
  const X = (0.4124 * c[0] + 0.3576 * c[1] + 0.1805 * c[2]) / 0.95047, Y = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2], Z = (0.0193 * c[0] + 0.1192 * c[1] + 0.9505 * c[2]) / 1.08883;
  const f = (t) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116);
  return [116 * f(Y) - 16, 500 * (f(X) - f(Y)), 200 * (f(Y) - f(Z))];
};
const dE = (a, b, m) => { const p = lab(sim(a, m)), q = lab(sim(b, m)); return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); };

test('膨らみが戻りかけの点滅は、どの色覚でも色の差 35 以上（ΔE76）', () => {
  for (const [k, m] of Object.entries(M)) {
    assert.ok(dE(PAL.chaserFlashHi, PAL.chaserFlashLo, m) >= 35, `プクモ ${k}`);
    assert.ok(dE(PAL.fire, PAL.fireFlash, m) >= 35, `ボイラン ${k}`);
  }
});

test('2 種類の敵の色は、どの色覚でも色の差 35 以上', () => {
  for (const [k, m] of Object.entries(M)) assert.ok(dE(PAL.chaser, PAL.fire, m) >= 35, k);
});
