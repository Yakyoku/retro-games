// 待機の重心移動（見た目だけ）。止まって 1.2 秒たつと、左右どちらかへ体重をかけて 1.4〜3.6 秒ためてから反対へ移す。
// 移しは 0.5 秒の smoothstep、5 回に 1 回は真ん中で休む。乱数は種つき（アカネとソラでずらす）。動き出したら 12/秒で真ん中へ戻る。
// stepIdle(st, moving, dt) は −1〜1 の重心の位置を返す（右が正）。描画で横にずらし、足もとを軸に少し傾ける。
import { makeRng } from '../core/rng.js';
export const IDLE = { after: 1.2, holdMin: 1.4, holdMax: 3.6, move: 0.5, center: 0.2, shift: 0.045, tilt: 0.07 };
export function makeIdle(seed) { return { rng: makeRng(seed), still: 0, v: 0, from: 0, to: 0, el: 0, hold: 0, side: seed % 2 ? 1 : -1 }; }
export function stepIdle(st, moving, dt, o = IDLE) {
  const d = Number.isFinite(dt) ? Math.max(0, Math.min(dt, 0.25)) : 0;
  if (moving || st.still + d < o.after) {
    st.still = moving ? 0 : st.still + d; st.v *= Math.exp(-d * 12); st.el = 0; st.hold = 0; st.from = st.to = st.v;
    return st.v;
  }
  st.still += d; st.el += d;
  if (st.el >= st.hold) {
    st.from = st.v; st.el -= st.hold; st.hold = o.holdMin + st.rng.next() * (o.holdMax - o.holdMin);
    if (st.to !== 0 && st.rng.next() < o.center) st.to = 0;
    else { st.side = -st.side; st.to = st.side * (0.6 + 0.4 * st.rng.next()); }
  }
  const u = Math.min(1, st.el / o.move), s = u * u * (3 - 2 * u);
  st.v = st.from + (st.to - st.from) * s;
  return st.v;
}

// あくびの予定（見た目だけ）: 前は 7 秒から 6 秒周期でアカネ 0〜1.3 秒・ソラ 3〜4.3 秒と決まっていた。
// 種つきの乱数で、最初は 7〜9.5 秒、その後は 5〜10 秒おきに 1.3 秒。yawnK(待った秒, 種) は 0〜1 のあくびの深さ（していなければ 0）
export const YAWN = { first: 7, firstRand: 2.5, gapMin: 5, gapRand: 5, dur: 1.3 };
export function yawnK(idleT, seed, o = YAWN) {
  if (!(idleT >= o.first)) return 0;
  const r = makeRng(seed * 7919 + 13);
  let s = o.first + r.next() * o.firstRand;
  for (let i = 0; i < 400 && s <= idleT; i++) {
    if (idleT < s + o.dur) return Math.sin(Math.PI * (idleT - s) / o.dur);
    s += o.dur + o.gapMin + r.next() * o.gapRand;
  }
  return 0;
}
