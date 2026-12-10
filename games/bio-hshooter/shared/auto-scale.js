// VOIDBLOOM — 描画解像度の自動調整（大画面版、RENDER SCALE が AUTO のとき）。動き 29 番（自走 193）
// 1 秒ごとの FPS を受け取り、重い状態（50 未満）が 2 秒続けば 0.85 倍に下げる（下限 0.55）。
// 以前は下げるだけで戻らず、読み込み直後やタブ切り替えの一時的な重さで、その後ずっと粗い画面になっていた。
// 戻す: 58 以上が 8 秒続けば 1 段上げる。ただし、下げた原因の段（失敗した段）へ戻すのは、最後に下げてから
// 60 秒 × 2^(失敗した回数−1)（上限 600 秒）たってから。行き来（解像度が何度も変わってちらつく）を防ぐ。
export const SCALE_MIN = 0.55, SCALE_STEP = 0.85, SLOW_FPS = 50, GOOD_FPS = 58, SLOW_SEC = 2, GOOD_SEC = 8, HOLD_SEC = 60, HOLD_MAX = 600;
export function makeAutoScale(scale = 1) {
  const st = { scale, slowT: 0, goodT: 0, failCeil: Infinity, failT: -1e9, fails: 0 };
  st.tick = (fps, now) => { // now: 秒。変えたら true
    if (fps < SLOW_FPS) st.slowT++; else st.slowT = Math.max(0, st.slowT - 1);
    st.goodT = fps >= GOOD_FPS ? st.goodT + 1 : 0;
    if (st.slowT >= SLOW_SEC && st.scale > SCALE_MIN + 1e-6) {
      st.failCeil = st.scale; st.failT = now; st.fails++; st.scale = Math.max(SCALE_MIN, st.scale * SCALE_STEP); st.slowT = 0; st.goodT = 0; return true;
    }
    if (st.goodT >= GOOD_SEC && st.scale < 1 - 1e-6) {
      const next = Math.min(1, st.scale / SCALE_STEP), hold = Math.min(HOLD_MAX, HOLD_SEC * 2 ** Math.max(0, st.fails - 1));
      if (next >= st.failCeil - 1e-6 && now - st.failT < hold) return false;
      st.scale = next; st.goodT = 0; return true;
    }
    return false;
  };
  return st;
}
