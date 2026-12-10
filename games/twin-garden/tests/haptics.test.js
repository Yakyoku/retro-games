// 振動の強さの順: 「ねらえる」の合図は、捕獲・ばね草などの手応えより弱く短い（注意をそらさない）
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../shared/app.js', import.meta.url), 'utf8');
const vr = readFileSync(new URL('../experiments/02-vr/main.js', import.meta.url), 'utf8');

function padRumble(type) {
  const m = app.match(new RegExp(`e\\.type === '${type}'\\) this\\.input\\.rumble\\(([^,]+), ([^,]+), ([^)]+)\\)`));
  assert.ok(m, `${type} の振動がない`);
  return m.slice(1).map(Number);
}

test('ゲームパッド: aim はばね草より弱く短い', () => {
  const aim = padRumble('aim'), spring = padRumble('spring');
  assert.ok(aim[0] < spring[0] && aim[1] < spring[1] && aim[2] < spring[2]);
  assert.ok(aim[0] < 0.25, '捕獲（最小 0.33）より弱い');
});

test('VR: aim の振動は捕獲より弱く短い', () => {
  const m = vr.match(/e\.type === 'aim' \? \[([\d.]+), (\d+)\]/);
  assert.ok(m, 'VR の aim の振動がない');
  const c = vr.match(/e\.type === 'capture' && e\.items\.length \? \[([\d.]+), (\d+)\]/);
  assert.ok(+m[1] < +c[1] && +m[2] < +c[2]);
});
