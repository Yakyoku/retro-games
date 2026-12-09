import test from 'node:test';
import assert from 'node:assert/strict';
import { hurtPose, HURT } from '../shared/anim/hurt.js';

const T = 1.6;
test('やられ: ぶつかった瞬間は横につぶれ（回らない）、はね上がって回り、減速して正面（2 回転）で止まる', () => {
  const p0 = hurtPose(0, T);
  assert.ok(p0.sx > 1.2 && p0.sy < 0.8 && p0.ang === 0);
  assert.ok(hurtPose(HURT.HIT + HURT.upSec / 2, T).y > 0.25);
  const end = hurtPose(T, T); assert.ok(Math.abs(end.ang - HURT.turns * 2 * Math.PI) < 1e-9);
  assert.deepEqual([end.sx, end.sy, end.y], [1, 1, 0]);
  // 減速: 前半の回転の速さ > 後半
  const w = (a, b) => (hurtPose(b, T).ang - hurtPose(a, T).ang) / (b - a);
  assert.ok(w(0.2, 0.3) > 3 * w(1.4, 1.5));
});
test('やられ: 形と角度は途中で飛ばない（1/240 秒ごと）', () => {
  let prev = hurtPose(0, T);
  for (let s = 1 / 240; s <= T + 0.01; s += 1 / 240) {
    const p = hurtPose(s, T);
    assert.ok(Math.abs(p.ang - prev.ang) < 0.15 && Math.abs(p.sx - prev.sx) < 0.06 && Math.abs(p.sy - prev.sy) < 0.06 && Math.abs(p.y - prev.y) < 0.03, `t=${s.toFixed(3)} ${JSON.stringify(p)} ${JSON.stringify(prev)}`);
    prev = p;
  }
});
test('やられ: 相手と反対へ飛ばされ（kb が 1 近くまで）、終わりには元の位置へ戻る（kb 0）', () => {
  let mx = 0, prev = 0, jump = 0;
  for (let s = 0; s <= T; s += 1 / 240) { const k = hurtPose(s, T).kb; mx = Math.max(mx, k); jump = Math.max(jump, Math.abs(k - prev)); prev = k; }
  assert.ok(mx > 0.95 && hurtPose(T, T).kb < 1e-9 && hurtPose(0.05, T).kb === 0 && jump < 0.03, `${mx} ${jump}`);
});
test('やられ: 飛ばされる向きはぶつかった敵と反対。エネルギー切れでは飛ばない', async () => {
  const { knockDirs } = await import('../shared/anim/hurt.js');
  const g = { red: { x: 5, y: 5 }, blue: { x: 10, y: 5 }, enemies: [{ id: 3, x: 6, y: 5, alive: true }, { id: 4, x: 4.5, y: 5, alive: true }] };
  const [r, b] = knockDirs(g, { who: 'red', cause: 'enemy', enemy: 3 });
  assert.ok(r.x < -0.99 && b === null);
  assert.deepEqual(knockDirs(g, { who: 'both', cause: 'energy' }), [null, null]);
});
test('やられの回り始め: 回転の速さは 0 から上がり（急に回り出さない）、最後は正面で止まる', async () => {
  const { hurtPose, HURT } = await import('../shared/anim/hurt.js');
  const T = 2, w = (el) => (hurtPose(el + 1 / 240, T).ang - hurtPose(el, T).ang) * 240;
  const peak = Math.max(...Array.from({ length: 200 }, (_, i) => w(HURT.HIT + i / 120)));
  assert.ok(w(HURT.HIT) < peak * 0.1, `回り始め ${w(HURT.HIT)} / 最高 ${peak}`);
  assert.ok(Math.abs(hurtPose(T, T).ang - 4 * Math.PI) < 1e-9);
  const a = Array.from({ length: 121 }, (_, i) => hurtPose(i / 60, T).ang); assert.ok(a.slice(1).every((v, i) => v >= a[i] - 1e-12), '逆に回らない');
});

test('ぶつかった瞬間は止まって白く光る（ヒットストップ）', async () => {
  const { hurtPose, HURT } = await import('../shared/anim/hurt.js');
  const a = hurtPose(0, 1.6), b = hurtPose(HURT.stop * 0.95, 1.6);
  assert.equal(a.sx, b.sx); assert.equal(a.flash, 1); assert.equal(b.flash, 1); assert.equal(b.ang, 0); assert.equal(b.wig, 0);
  assert.ok(hurtPose(HURT.stop + 0.07, 1.6).flash === 0, '光りは 0.06 秒で消える');
  const fr = Math.round(HURT.stop * 60); assert.ok(fr >= 3 && fr <= 5, '止めは 3〜5 フレーム');
  for (let e = HURT.stop; e < HURT.HIT; e += 1 / 60) assert.ok(Math.abs(hurtPose(e + 1 / 60, 1.6).sx - hurtPose(e, 1.6).sx) < 0.14, '止めの後は 1 フレームで飛ばずに戻る');
});
