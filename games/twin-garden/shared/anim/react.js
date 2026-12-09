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
  st.off = st.off || new Map();
  for (const [i, e] of st.off) st.off.set(i, e + d);
  for (const i of onSet) if (!st.prev.has(i)) st.el.set(i, 0);
  for (const i of st.prev) if (!onSet.has(i)) st.off.set(i, 0); // ラインが外れた杭（はじかれて横に揺れる）
  st.prev = new Set(onSet);
  return st.el;
}
export function makePegs() { return { prev: new Set(), el: new Map(), off: new Map() }; }
// 杭からラインが外れた瞬間: 弦をはじいたように横へ速く揺れて静まる（2D は横のずれ、3D は根もとを軸の傾き）
export const PEG_TWANG = { amp: 0.16, freq: 34, decay: 8, sec: 0.5 };
// 流れに入った瞬間: しぶき（粒）と、体が縦につぶれてぷるんと戻る（r を縦 1−r・横 1+0.6r に掛ける）
export const SPLASH = { amp: 0.2, freq: 20, decay: 7, sec: 0.5 };
/** 流れの中か（共通コアの判定と同じ長方形） */
export function inStream(streams, p) { for (const st of streams || []) if (p.x >= st.x && p.x <= st.x + st.w && p.y >= st.y && p.y <= st.y + st.h) return st; return null; }
/** 入った瞬間を見つけて経過時間を数える（st: { was, el }）。入った瞬間に true を返す */
export function stepSplash(st, inside, dt) {
  const d = Number.isFinite(dt) ? Math.max(0, Math.min(dt, 0.25)) : 0;
  st.el = (st.el ?? Infinity) + d;
  const enter = !!inside && !st.was; st.was = !!inside;
  if (enter) st.el = 0;
  return enter;
}
