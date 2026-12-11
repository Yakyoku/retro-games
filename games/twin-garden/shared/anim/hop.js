// ばね草の跳ねの形（見た目だけ。判定・速さは共通コアのまま）。
// 前は高さ sin の弧だけで、踏み切りのため（予備動作）も着地のつぶれもなかった。
// 経過時間 el（秒）から 高さ y と 横・縦の倍率 sx・sy を返す。
//   0〜A      ため: 地面のまま縮む（sy 0.78）
//   A〜dur    飛ぶ: 弧で上がる。速いほど縦に伸び（最大 1.14）、ためからは 0.2 の割合でほどく
//   dur〜+L   着地: 伸びから続けてつぶれ（sy 最小 約 0.78）、元に戻る
export const HOP = { A: 0.06, L: 0.14, H: 0.7, squash: 0.22, stretch: 0.14, land: 0.25 };
// 捕獲の決めのポーズ: 同じ形（ため → 伸びて小さく跳ぶ → 着地のつぶれ）を小さく短く。dur 0.3 秒で使う
export const CHEER = { A: 0.06, L: 0.1, H: 0.28, squash: 0.15, stretch: 0.12, land: 0.16 };
export const CHEER_SEC = 0.3;
// 喜びの 2 段階: 1 匹だけは小さく短く、8 匹以上の大捕獲は高く長く跳ねる（joyLevel で選ぶ）
export const CHEER_SMALL = { ...CHEER, H: 0.14, squash: 0.08, stretch: 0.06, land: 0.08 };
export const CHEER_BIG = { ...CHEER, H: 0.5, squash: 0.2, stretch: 0.16, land: 0.22, L: 0.14 };
export function joyBase(n) { return n >= 8 ? { cheer: CHEER_BIG, sec: 0.42, happy: 1.4, big: true, turns: 1 } : n <= 1 ? { cheer: CHEER_SMALL, sec: 0.24, happy: 0.55, big: false, turns: 0 } : { cheer: CHEER, sec: CHEER_SEC, happy: 0.9, big: false, turns: 1 }; }
// れんさ（chain 2〜5）で決めのポーズを段々大きく: 1 段ごとに高さ ×(1+CHAIN_JOY.h)（上限 maxH）・跳ぶ時間 +sec・笑顔 +happy、4 れんさ以上はもう 1 回転。
// 前は何れんさでも同じ跳ね方で、続けて捕まえた手応えが体に出ていなかった
export const CHAIN_JOY = { h: 0.18, maxH: 0.62, sec: 0.035, happy: 0.12, spinAt: 4 };
export function joyLevel(n, chain = 1, o = CHAIN_JOY) {
  const b = joyBase(n), c = Math.max(0, Math.min(4, Math.floor(chain || 1) - 1));
  if (!c) return b;
  const H = Math.min(o.maxH, Math.max(b.cheer.H, CHEER.H) * (1 + o.h * c));
  return { ...b, cheer: { ...b.cheer, H, squash: Math.max(b.cheer.squash, CHEER.squash), stretch: Math.max(b.cheer.stretch, CHEER.stretch), land: Math.max(b.cheer.land, CHEER.land) }, sec: Math.max(b.sec, CHEER_SEC) + o.sec * c, happy: Math.max(b.happy, 0.9) + o.happy * c, turns: Math.max(1, b.turns) + (c + 1 >= o.spinAt ? 1 : 0), chain: c + 1 };
}
// 決めのくるり: 踏み切り（A 秒）のあと着地までに turns 回まわる（smoothstep なので始まりと終わりはゆっくり、着地で正面に戻る）。1 匹だけのときは回らない
export function joySpin(joy, el) {
  if (!joy || !joy.turns || !(el >= 0)) return 0;
  const a = joy.cheer.A, u = Math.max(0, Math.min(1, (el - a) / Math.max(1e-3, joy.sec - a)));
  return 2 * Math.PI * joy.turns * u * u * (3 - 2 * u);
}
// 大捕獲（8 匹以上、joy.big）の決めのダンス: その場で回る代わりに、2 人が向かい合って鏡のように小さな輪を描く。
// 自分と相手の間（相手の向き phi へ r）を中心に、自分の位置から始めて DANCE.sec までに 1 周（side で回る向きを反対に）。
// 始まりと終わりはずれ 0 なので、判定の位置とラインの端からは離れない（見た目だけ）。
export const DANCE = { r: 0.35, sec: 0.9 }; // 跳ねの 0.42 秒で 1 周すると 1 フレームに 0.15 動いて速すぎたので、輪は 0.9 秒で描く（笑顔は 1.4 秒続く）
export function joyDance(joy, el, phi, side = 1, o = DANCE) {
  if (!joy || !joy.big || !Number.isFinite(phi)) return { x: 0, y: 0 };
  const a = joy.cheer.A, u = Math.max(0, Math.min(1, (el - a) / (o.sec - a))), th = 2 * Math.PI * u * u * (3 - 2 * u); // れんさでも 1 周（2 周は速すぎる）
  if (!(el >= 0) || !th || u >= 1) return { x: 0, y: 0 };
  const cx = o.r * Math.cos(phi), cy = o.r * Math.sin(phi), ps = phi + Math.PI + side * th;
  return { x: cx + o.r * Math.cos(ps), y: cy + o.r * Math.sin(ps) };
}
export function hopPose(el, dur, o = HOP) {
  const n = { y: 0, sx: 1, sy: 1 };
  if (!(el >= 0) || !(dur > o.A)) return n;
  if (el < o.A) { const k = Math.sin((Math.PI / 2) * (el / o.A)); return { y: 0, sx: 1 + o.squash * 0.8 * k, sy: 1 - o.squash * k }; }
  if (el < dur) {
    const p = (el - o.A) / (dur - o.A), v = Math.abs(Math.cos(Math.PI * p)), r = Math.min(1, p / 0.2);
    const sy = 1 + o.stretch * v * r - o.squash * (1 - r), sx = 1 - o.stretch * 0.5 * v * r + o.squash * 0.8 * (1 - r);
    return { y: Math.sin(Math.PI * p) * o.H, sx, sy };
  }
  if (el < dur + o.L) {
    const q = (el - dur) / o.L, tail = (1 - q) ** 3, k = Math.sin(Math.PI * q);
    return { y: 0, sx: 1 - o.stretch * 0.5 * tail + o.land * 0.8 * k, sy: 1 + o.stretch * tail - o.land * k };
  }
  return n;
}
// 跳ねの時計: 跳ねている間は共通コアの残り tick から、終わった後は dt を足して着地の分だけ進める
export function makeHopClock() { return { el: null }; }
export function advanceHop(st, h, frames, dt, o = HOP) {
  const dur = frames / 60;
  if (h && h.t > 0) st.el = (frames - h.t) / 60;
  else if (st.el != null) { st.el = Math.max(st.el + Math.max(0, Math.min(dt, 0.25)), dur); if (st.el >= dur + o.L) st.el = null; }
  return st.el == null ? { y: 0, sx: 1, sy: 1 } : hopPose(st.el, dur, o);
}

/** 自己ベスト更新（app が game.newBest を立てる）を 1 回だけ大喜びにする。seen は前に見た newBest（改善 209） */
export function bestJoy(g, seen) { return g && g.newBest && g.newBest !== seen ? joyLevel(8) : null; }
