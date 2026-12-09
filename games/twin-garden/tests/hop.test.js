import test from 'node:test';
import assert from 'node:assert/strict';
import { hopPose, advanceHop, makeHopClock, HOP } from '../shared/anim/hop.js';

const dur = 21 / 60;
test('跳ね: ため（縮む）→ 伸びて飛ぶ → 着地でつぶれる → 元に戻る', () => {
  const at = (s) => hopPose(s, dur);
  assert.ok(at(HOP.A * 0.99).sy < 0.8 && at(HOP.A * 0.99).y === 0, 'ためで縮む');
  assert.ok(at(dur * 0.55).y > 0.6, '弧の頂点付近は高い');
  assert.ok(at(dur + HOP.L / 2).sy < 0.8 && at(dur + HOP.L / 2).y === 0, '着地でつぶれる');
  assert.deepEqual(hopPose(dur + HOP.L + 0.01, dur), { y: 0, sx: 1, sy: 1 });
});
test('跳ね: 形は途中で飛ばない（1/240 秒ごとの変化が小さい）', () => {
  let prev = hopPose(0, dur);
  for (let s = 1 / 240; s < dur + HOP.L + 0.02; s += 1 / 240) {
    const p = hopPose(s, dur);
    assert.ok(Math.abs(p.sy - prev.sy) < 0.05 && Math.abs(p.sx - prev.sx) < 0.05 && Math.abs(p.y - prev.y) < 0.05, `t=${s.toFixed(3)}`);
    prev = p;
  }
});
test('跳ねの時計: 共通コアの跳ねが終わっても着地の分だけ続き、fps に依らず同じ長さで止まる', () => {
  for (const fps of [30, 60, 90]) {
    const st = makeHopClock(); const h = { t: 21 }; let land = 0, t = 0;
    while (t < 1) {
      const p = advanceHop(st, h, 21, 1 / fps); t += 1 / fps;
      if (h.t > 0) h.t = Math.max(0, h.t - 60 / fps); else if (st.el != null) land += 1 / fps;
      assert.ok(Number.isFinite(p.y + p.sx + p.sy));
    }
    assert.equal(st.el, null);
    assert.ok(Math.abs(land - HOP.L) < 1.5 / fps + 1e-9, `${fps}fps 着地 ${land}`);
  }
});
test('決めのポーズ（CHEER）: 跳ねと同じ形を小さく短く（0.3 秒で高さ 0.28、0.4 秒で元に戻る）', async () => {
  const { CHEER, CHEER_SEC } = await import('../shared/anim/hop.js');
  let peak = 0; for (let s = 0; s < 0.5; s += 1 / 240) peak = Math.max(peak, hopPose(s, CHEER_SEC, CHEER).y);
  assert.ok(Math.abs(peak - 0.28) < 0.01);
  assert.ok(hopPose(0.02, CHEER_SEC, CHEER).sy < 0.95, 'ため');
  assert.deepEqual(hopPose(CHEER_SEC + CHEER.L + 0.01, CHEER_SEC, CHEER), { y: 0, sx: 1, sy: 1 });
});
test('喜びの 2 段階: 1 匹は小さく短く、8 匹以上は高く長く跳ねる', async () => {
  const { joyLevel } = await import('../shared/anim/hop.js');
  const peak = (n) => { const j = joyLevel(n); let p = 0; for (let s = 0; s < 1; s += 1 / 240) p = Math.max(p, hopPose(s, j.sec, j.cheer).y); return p; };
  assert.ok(peak(1) < 0.16 && peak(4) > 0.25 && peak(4) < 0.3 && peak(9) > 0.45);
  assert.ok(joyLevel(9).big && !joyLevel(4).big && joyLevel(1).happy < joyLevel(4).happy && joyLevel(4).happy < joyLevel(9).happy);
});
test('決めのくるり: 2 匹以上で 1 回転して正面で終わり、1 匹では回らない、始まりと終わりはゆっくり', async () => {
  const { joyLevel, joySpin } = await import('../shared/anim/hop.js');
  const j = joyLevel(3), s = []; for (let i = 0; i <= 30; i++) s.push(joySpin(j, (i / 30) * j.sec));
  assert.equal(s[0], 0); assert.ok(Math.abs(s[30] - 2 * Math.PI) < 1e-9);
  assert.ok(s.slice(1).every((v, i) => v >= s[i]), '戻らない');
  const steps = s.slice(1).map((v, i) => v - s[i]); assert.ok(steps[steps.length - 1] < Math.max(...steps) * 0.3, '終わりはゆっくり');
  assert.equal(joySpin(joyLevel(1), 0.1), 0); assert.equal(joySpin(null, 0.1), 0); assert.equal(joySpin(j, NaN), 0);
  assert.ok(Math.abs(joySpin(joyLevel(9), 99) - 2 * Math.PI) < 1e-9);
});

test('れんさで決めのポーズが段々大きくなり、上限を超えず、つながりも保つ', async () => {
  const { joyLevel, hopPose, CHAIN_JOY } = await import('../shared/anim/hop.js');
  for (const n of [1, 3, 8]) {
    let prev = joyLevel(n, 1);
    for (let c = 2; c <= 6; c++) {
      const j = joyLevel(n, c);
      assert.ok(j.cheer.H >= prev.cheer.H && j.sec >= prev.sec && j.happy >= prev.happy, `${n} 匹・${c} れんさで小さくならない`);
      assert.ok(j.cheer.H <= CHAIN_JOY.maxH + 1e-9);
      prev = j;
    }
    assert.ok(joyLevel(n, 5).cheer.H > joyLevel(n, 1).cheer.H, 'れんさ 5 は 1 より高い');
    assert.equal(joyLevel(n, 4).turns >= 2, true, '4 れんさ以上はもう 1 回転');
    const j = joyLevel(n, 5); let py = hopPose(0, j.sec, j.cheer).y;
    for (let t = 1 / 60; t < j.sec + 0.3; t += 1 / 60) { const y = hopPose(t, j.sec, j.cheer).y; assert.ok(Math.abs(y - py) < 0.13, '60fps で 1 フレームの高さの差 0.13 未満'); py = y; }
  }
  assert.deepEqual(joyLevel(3, 1), joyLevel(3), 'れんさなしは今までどおり');
});
