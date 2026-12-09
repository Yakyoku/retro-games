// 口の動き（見た目だけ。声はない）: 捕まえた瞬間の「やった！」を 3 音節の口の開け閉めで表す。
// talkOpen(el) は開き具合 min〜1（el は笑顔になってからの秒）。1 音節 0.12 秒で sin² の開け閉め、最後の音節は開いたまま止めて笑顔の口へつなぐ（飛ばない）。
export const TALK = { n: 3, syl: 0.12, min: 0.3 };
export function talkOpen(el, o = TALK) {
  if (!(el >= 0) || el >= (o.n - 0.5) * o.syl) return 1;
  const s = Math.sin(Math.PI * el / o.syl);
  return o.min + (1 - o.min) * s * s;
}

// なかまよびで呼ぶ子の「あつまれ〜」: 4 音節（0.13 秒ずつ sin² で min〜1）＋ 0.5 秒の休み、をくり返す。
// 音節の境目と休みは min なので、周期の切れ目でも口の大きさは飛ばない。off は 1 匹ずつずらす秒。
export const CHANT = { n: 4, syl: 0.13, gap: 0.5, min: 0.25 };
export function chantOpen(t, off = 0, o = CHANT) {
  const per = o.n * o.syl + o.gap; let u = (t + off) % per; if (!Number.isFinite(u)) return o.min; if (u < 0) u += per;
  if (u >= o.n * o.syl) return o.min;
  const s = Math.sin(Math.PI * u / o.syl);
  return o.min + (1 - o.min) * s * s;
}

// ほどけた直後の「ふっ、ふっ、ふう」: 息の丸が 0・0.13・0.26 秒に出るのに合わせて、すぼめた口を 3 回ふくらませ（1 回 0.13 秒）、
// そのあとはすぼめたまま（base）。el はほっとした顔になってからの秒。3 回目の終わりで sin² が 0 なのでつながる。
export const EXHALE = { n: 3, syl: 0.13, base: 0.6, amp: 0.65 };
export function exhaleOpen(el, o = EXHALE) {
  if (!(el >= 0) || el >= o.n * o.syl) return o.base;
  const s = Math.sin(Math.PI * el / o.syl);
  return o.base + o.amp * s * s;
}
