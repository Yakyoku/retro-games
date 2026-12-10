// 片側だけ土・曲がり角での押さえ（自走 155 回目: 両側が土のときだけ押さえ、行き止まり・曲がり角では膨らんだ体が土にはみ出した）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { wallSqueezeSides, wallSqueeze } from '../shared/rules.js';

const ext = (r, q) => ({ left: q.dx - r * q.sx, right: q.dx + r * q.sx, top: q.dy - r * q.sy, bottom: q.dy + r * q.sy });

test('右だけ土: 右の輪郭は壁の手前（0.56）まで、左の輪郭は動かず、中心は左へ', () => {
  const r = 0.83, q = wallSqueezeSides(r, { r: true }), e = ext(r, q);
  assert.ok(Math.abs(e.right - 0.56) < 1e-9, String(e.right)); assert.ok(Math.abs(e.left + r) < 1e-9); assert.ok(q.dx < 0 && q.sy > 1);
});

test('行き止まり（上下と右が土）: 横にも広がらず、どの向きも壁の手前に収まる', () => {
  const r = 0.83, q = wallSqueezeSides(r, { u: true, d: true, r: true }), e = ext(r, q);
  assert.ok(e.right <= 0.56 + 1e-9 && e.top >= -0.56 - 1e-9 && e.bottom <= 0.56 + 1e-9);
  const old = wallSqueeze(r, true, false); assert.ok(old.sx * r > 0.56 + 0.4, '以前は横へ 1.45 倍に広がって土にはみ出した');
});

test('曲がり角（上と左が土）: 両方の壁の手前に収まり、体は右下へずれる', () => {
  const r = 0.83, q = wallSqueezeSides(r, { u: true, l: true }), e = ext(r, q);
  assert.ok(e.left >= -0.56 - 1e-9 && e.top >= -0.56 - 1e-9 && q.dx > 0 && q.dy > 0);
});

test('壁から離れていれば押さえない。小さい体・土の無い場所はそのまま', () => {
  assert.deepEqual(wallSqueezeSides(0.4, { r: true }), { sx: 1, sy: 1, dx: 0, dy: 0 });
  assert.deepEqual(wallSqueezeSides(0.83, {}), { sx: 1, sy: 1, dx: 0, dy: 0 });
  const q = wallSqueezeSides(0.83, { r: true }, { x: -0.3, y: 0 }); assert.ok(q.sx > wallSqueezeSides(0.83, { r: true }).sx, '壁から離れた分だけつぶれが小さい');
});
