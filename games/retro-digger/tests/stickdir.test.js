import test from 'node:test'; import assert from 'node:assert/strict';
import { stickDir, STICK_HYST } from '../shared/rules.js';
const at = (deg, prev) => stickDir(Math.cos((deg * Math.PI) / 180), -Math.sin((deg * Math.PI) / 180), prev);
// 指が 45° のまわりで揺れる道（±8°、60Hz で 10 秒）。境目のねばりがないと向きが何十回も入れ替わる
function flips(hyst) { let prev = null, n = 0, s = 7; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 600; i++) { const deg = 45 + 8 * Math.sin(i / 9) + (rnd() - 0.5) * 6; const d = hyst ? at(deg, prev) : at(deg, null); if (prev && d !== prev) n++; prev = d; } return n; }
test('45° のまわりの指の揺れ（±8°）で向きが入れ替わる回数: ねばりなしは多く、ありは 0', () => {
  assert.ok(flips(false) >= 10, `ねばりなし ${flips(false)}`);
  assert.equal(flips(true), 0);
});
test('はっきり曲げたら曲がる: 右から上へ回すと 45+ねばり度 を越えたところで上、戻すときは 45-ねばり度 で右', () => {
  let prev = 'right', sw = null; for (let a = 0; a <= 90; a++) { const d = at(a, prev); if (d !== prev && sw === null) sw = a; prev = d; }
  assert.ok(Math.abs(sw - (45 + STICK_HYST)) <= 1, `上へ ${sw}°`);
  prev = 'up'; sw = null; for (let a = 90; a >= 0; a--) { const d = at(a, prev); if (d !== prev && sw === null) sw = a; prev = d; }
  assert.ok(Math.abs(sw - (45 - STICK_HYST)) <= 1, `右へ ${sw}°`);
  assert.equal(at(30, null), 'right'); assert.equal(at(60, null), 'up'); assert.equal(at(180, 'up'), 'left'); assert.equal(at(-90, 'left'), 'down');
});
