// VR の板に描く案内文の折り返し（板の外にはみ出さないこと・文字を失わないこと）
import test from 'node:test';
import assert from 'node:assert/strict';
import { wrapJa } from '../shared/textwrap.js';

const fake = { measureText: (s) => ({ width: [...s].reduce((w, ch) => w + (ch.charCodeAt(0) < 128 ? 24 : 44), 0) }) };
const maxW = 1300 - 120;

test('ゲージの案内（VR・タッチ・ゲームパッド・キーボード）は板の幅に収まり、3 行以内', () => {
  for (const btn of ['右コントローラーの A', 'POWER ボタン', 'B ボタン', '○ ボタン', 'X キー']) {
    const t = `カプセルを取ると下のゲージが進むよ。ほしい装備が光ったら ${btn} でパワーアップ！`;
    const lines = wrapJa(fake, t, maxW);
    assert.ok(lines.length <= 3, btn + ': ' + lines.length + ' 行');
    for (const l of lines) assert.ok(fake.measureText(l).width <= maxW, btn + ': はみ出し ' + l);
    assert.equal(lines.join('').replace(/\s/g, ''), t.replace(/\s/g, ''));
    assert.ok(lines[0].endsWith('。'), '句点で区切る: ' + lines[0]);
  }
});

test('短い文は 1 行のまま、句読点のない長い文も幅で折る', () => {
  assert.deepEqual(wrapJa(fake, '戦場を正面に置き直しました', maxW), ['戦場を正面に置き直しました']);
  const long = 'あ'.repeat(60), lines = wrapJa(fake, long, maxW);
  assert.ok(lines.length === 3 && lines.every((l) => fake.measureText(l).width <= maxW));
});

// ゲームパッドの種類の見分け（案内に出すボタン名）。実機の ID の例で確かめる
test('ゲームパッドの ID からボタン名を選ぶ（Xbox を PlayStation と取り違えない）', async () => {
  globalThis.addEventListener ??= () => {};
  const { padProfile } = await import('../shared/input.js');
  const cases = [
    ['Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)', 'xbox', 'B'],
    ['Xbox 360 Controller (XInput STANDARD GAMEPAD)', 'xbox', 'B'],
    ['DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)', 'ps', '○'],
    ['Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 09cc)', 'ps', '○'],
    ['Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)', 'nin', 'A'],
    ['8BitDo SN30 Pro (Vendor: 2dc8)', 'generic', 'B(右)'],
  ];
  for (const [id, kind, b] of cases) { const p = padProfile(id); assert.equal(p.kind, kind, id); assert.equal(p.b, b, id); }
});
