// 口の動き（見た目だけ。声はない）: 捕まえた瞬間の「やった！」を 3 音節の口の開け閉めで表す。
// talkOpen(el) は開き具合 min〜1（el は笑顔になってからの秒）。1 音節 0.12 秒で sin² の開け閉め、最後の音節は開いたまま止めて笑顔の口へつなぐ（飛ばない）。
export const TALK = { n: 3, syl: 0.12, min: 0.3 };
export function talkOpen(el, o = TALK) {
  if (!(el >= 0) || el >= (o.n - 0.5) * o.syl) return 1;
  const s = Math.sin(Math.PI * el / o.syl);
  return o.min + (1 - o.min) * s * s;
}
