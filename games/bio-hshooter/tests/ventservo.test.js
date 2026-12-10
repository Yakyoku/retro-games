// 動き 31 番（自走 194）: 発進口の扉はサーボで開閉する（台形の速度・2 枚目が遅れる・止まると掛け金で小さく跳ね返る・止まるコマに金属音）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildEnemy, VENT_OPEN, VENT_AMAX } from '../shared/render/models.js';
export function ventRun(fps) {
  const e = { type: 'vent', id: 3, t: 0, cd: 60, x: 10, y: 4 }, m = buildEnemy(e), dt = 1 / fps, out = [], snd = [];
  const h1 = m.inner.children[1], h2 = m.inner.children[2];
  for (let i = 0; i < fps * 2; i++) { const T = i * dt; e.cd = T < 0.3 ? 60 : T < 1.1 ? 10 : 60; m.anim(e, T, 1, dt, { sfx: (id, tr) => snd.push([T, id, tr]) }); out.push([T, h1.rotation.z, -h2.rotation.z]); }
  return { out, snd };
}
test('開き始めは静かに加速し、行き過ぎ（掛け金の反動を除く）なく開いて閉じる。30/60/144fps で同じ', () => {
  const res = {};
  for (const fps of [30, 60, 144]) {
    const { out, snd } = ventRun(fps); res[fps] = out;
    const start = out.find(([, a]) => a > 0.001), at = (T) => out.reduce((b, r) => Math.abs(r[0] - T) < Math.abs(b[0] - T) ? r : b);
    assert.ok(start[0] >= 0.3 && start[0] < 0.3 + 2.5 / fps, `${fps} 開き始め ${start[0]}`);
    // 最初の 1 コマの角度は等加速度の範囲（指数の追従だと最初のコマが最も速かった）
    assert.ok(start[1] <= 0.5 * VENT_AMAX * (2 / fps) ** 2 + 1e-6, `${fps} 最初 ${start[1]}`);
    const max = Math.max(...out.map((r) => r[1]));
    assert.ok(max < VENT_OPEN + 0.08 && max > VENT_OPEN - 0.01, `${fps} 最大 ${max}`);
    assert.ok(Math.abs(at(1.0)[1] - VENT_OPEN) < 0.01 && at(1.9)[1] < 0.01, `${fps} 開き切り・閉じ切り`);
    // 2 枚目は遅れる
    assert.ok(at(0.36)[1] > at(0.36)[2] + 0.02, `${fps} 遅れ`);
    // 止まった瞬間の金属音は開くとき・閉じるときに 1 回ずつ、開く側が高い
    assert.equal(snd.length, 2, `${fps} 音 ${JSON.stringify(snd)}`);
    assert.ok(snd[0][2] > snd[1][2]);
  }
  // 144fps と 30fps の同じ時刻の角度の差（反動を含む）
  // 入力（cd）が切り替わるコマは fps で最大 1 コマずれるので、開き始めのコマからの時間でそろえる
  const s30 = res[30].find((r) => r[1] > 0.001)[0] - 1 / 30, s144 = res[144].find((r) => r[1] > 0.001)[0] - 1 / 144;
  for (const [T, a] of res[30]) { if (T < s30 || T > s30 + 0.75) continue; const b = res[144].reduce((x, r) => Math.abs(r[0] - s144 - (T - s30)) < Math.abs(x[0] - s144 - (T - s30)) ? r : x); assert.ok(Math.abs(a - b[1]) < 0.09, `T ${T} ${a} ${b[1]}`); }
});
