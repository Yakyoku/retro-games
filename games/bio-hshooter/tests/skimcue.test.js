// 動き 28 番（自走 192）: スキマーの急降下に予備動作（機首を逆へ持ち上げる）と余韻（翼を後ろへたたみ、行き過ぎて戻る）。30/144fps で同じ大きさ
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame, startStage, step, spawnEnemy } from '../shared/game-core.js';
import { buildEnemy } from '../shared/render/models.js';
export function run(fps, py) {
  const s = createGame({ seed: 3 }); startStage(s, 0); s.enemies.length = 0; s.player.x = 6; s.player.y = py; s.player.inv = 1e9;
  const e = spawnEnemy(s, { type: 'skimmer', sx: 30, top: py < 9 }); const m = buildEnemy(e);
  let maxPre = 0, maxStepRate = 0, prevW = null, cueAt = -1, diveAt = -1, tuckMin = 0, tuckMax = 0, f = 0; const dt = 1 / fps, ticksPer = 60 / fps;
  let acc = 0;
  for (; f < fps * 2 && !e.dead; f++) {
    acc += ticksPer; while (acc >= 1) { acc -= 1; s.player.inv = 1e9; step(s, {}); }
    if (cueAt < 0 && e.cue > 0) cueAt = f * dt; if (diveAt < 0 && e.dove) diveAt = f * dt;
    m.anim(e, f * dt, 1, dt, {}); const p = m.inner.rotation.z, wy = m.inner.children[1].rotation.y, wx = m.inner.children[1].rotation.x; if (prevW != null) maxStepRate = Math.max(maxStepRate, Math.abs(wy - prevW[0]) / dt, Math.abs(wx - prevW[1]) / dt, Math.abs(p - prevW[2]) / dt); prevW = [wy, wx, p];
    if (!e.dove) maxPre = Math.abs(p) > Math.abs(maxPre) ? p : maxPre; else { tuckMin = Math.min(tuckMin, wy); tuckMax = Math.max(tuckMax, wy); }
  }
  return { maxStepRate, maxPre, cue: diveAt - cueAt, dir: e.dir, tuckMin, tuckMax };
}
for (const fps of [30, 60, 144]) test(`${fps}fps: 急降下の前に機首を逆へ、入ったら翼をたたんで戻る`, () => {
  for (const py of [3, 15]) {
    const r = run(fps, py);
    assert.ok(r.cue > 0.15 && r.cue < 0.32, `予備動作の長さ ${r.cue}`);
    assert.ok(Math.sign(r.maxPre) === r.dir && Math.abs(r.maxPre) > 0.2 && Math.abs(r.maxPre) <= 0.33, `機首 ${r.maxPre} 向き ${r.dir}`);
    assert.ok(r.tuckMin < -0.1, `たたむ ${r.tuckMin}`); assert.ok(r.maxStepRate < 12, `翼の回る速さ ${r.maxStepRate} rad/s（1 コマの段がない）`);
  }
});
