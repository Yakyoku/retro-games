// 物の反応（見た目だけ）: 減衰する振動 ringOut(el, o) = amp·e^(−decay·el)·sin(freq·el)。el は始まりからの秒。0 から始まるので 1 フレームで飛ばない。
// 杭: ラインが掛かった瞬間にぷるんとふくらんで戻る。ばね草: 乗った瞬間に縮んでから伸び、ぼよんと揺れて戻る（前は 1 フレームで 0.45 倍に縮んでいた）。
export const PEG_POP = { amp: 0.3, freq: 24, decay: 8, sec: 0.6 };
export const SPRING_BOING = { amp: 0.55, freq: 16, decay: 4.5, sec: 1 };
export function ringOut(el, o) {
  if (!(el >= 0) || el >= o.sec) return 0;
  return o.amp * Math.exp(-o.decay * el) * Math.sin(o.freq * el);
}
/** 掛かった杭の番号の集まりの変化から、新しく掛かった杭の経過時間を 0 に戻す（st: { prev: Set, el: Map }） */
export function stepPegs(st, onSet, dt) {
  const d = Number.isFinite(dt) ? Math.max(0, Math.min(dt, 0.25)) : 0;
  for (const [i, e] of st.el) st.el.set(i, e + d);
  for (const i of onSet) if (!st.prev.has(i)) st.el.set(i, 0);
  st.prev = new Set(onSet);
  return st.el;
}
export function makePegs() { return { prev: new Set(), el: new Map() }; }
