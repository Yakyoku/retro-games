// まばたき（見た目だけ）。前は 3.3 秒ごと・0.13 秒の決まった間隔で、機械のように見えた。
// 間隔を 2〜6 秒でばらつかせ、5 回に 1 回ほど 0.25 秒あけて 2 回続ける。乱数は種つき（キャラごとにずらす）。
// stepBlink(st, t) は時刻 t（秒、増えていく）に目を閉じているかを返す。t が戻ったら（画面の切り替えなど）予定を作り直す。
import { makeRng } from '../core/rng.js';
export const BLINK = { min: 2, max: 6, dur: 0.13, double: 0.2, gap: 0.25 };
export function makeBlink(seed) { return { rng: makeRng(seed), next: null, until: -1, again: false, last: -Infinity }; }
export function stepBlink(st, t, o = BLINK) {
  if (st.next === null || t < st.last) { st.next = t + o.min * 0.5 + st.rng.next() * o.max * 0.5; st.until = -1; st.again = false; }
  st.last = t;
  if (t >= st.next) {
    st.until = st.next + o.dur;
    if (!st.again && st.rng.next() < o.double) { st.again = true; st.next = st.until + o.gap; }
    else { st.again = false; st.next = st.until + o.min + st.rng.next() * (o.max - o.min); }
  }
  return t < st.until;
}
