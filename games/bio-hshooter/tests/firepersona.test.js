// 動き 24 番（自走 188）: 撃つ敵どうしの「撃ち方の個性」が数値で見分けられること（tools/firepersona.mjs の一番似ている相手との距離 ≥ 1.0）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
test('撃つ敵 8 種の撃ち方（間隔・数・広がり・速さ・狙い・弾の大きさ・加速）が互いに似すぎない', () => {
  const out = execFileSync(process.execPath, ['tools/firepersona.mjs'], { cwd: new URL('..', import.meta.url).pathname, env: { ...process.env, JSON: '1' } }).toString();
  const rows = JSON.parse(out.trim().split('\n').pop());
  assert.ok(rows.length >= 8, `種類 ${rows.length}`);
  for (const r of rows) assert.ok(r.dist >= 1.0, `${r.id} と ${r.near} が ${r.dist.toFixed(2)}`);
});
test('加速する弾は上限で、減速する弾は下限で止まる', async () => {
  const { createGame, step, fireBullet } = await import('../shared/game-core.js');
  const s = createGame({ stage: 0, seed: 1, invincible: true }); s.enemies.length = 0;
  const up = fireBullet(s, 20, 9, Math.PI, 4); up.accel = 1.03; up.vmax = 9;
  const dn = fireBullet(s, 20, 5, Math.PI, 8); dn.accel = 0.975; dn.vmin = 5;
  for (let i = 0; i < 60; i++) step(s, { x: 0, y: 0 });
  assert.ok(Math.abs(Math.hypot(up.vx, up.vy) - 9) < 1e-6 && Math.abs(Math.hypot(dn.vx, dn.vy) - 5) < 1e-6, `${Math.hypot(up.vx, up.vy)} ${Math.hypot(dn.vx, dn.vy)}`);
});
