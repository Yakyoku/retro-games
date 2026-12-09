// 虫の脚の運び（トゲムシの 6 本脚）。見た目だけ（判定に使わない）。
// 三脚歩行: 左前・右中・左後ろ と 右前・左中・右後ろ の 2 組が交互に動く。位相は時刻ではなく「進んだ距離」で進めるので、
// 止まれば脚も止まり、速さが変われば脚の回転も合う。地面に着いている半周（立脚期）は、体が進んだのと同じだけ足を後ろへ
// 等速で動かす（足の振り幅 2A = 1 周の距離の半分）ので、地面の上で足が滑らない。
export const GAIT = { cycle: 0.5, amp: 0.125 }; // 1 周で 0.5 単位進む（巡回の 2 単位/秒で 4 周/秒）。amp = cycle / 4

export function makeGait() { return { ph: 0, x: NaN, y: NaN }; }

/** 位置 (x, y) まで進んだぶん位相を進める。ワープ（2 単位以上・初回）は位相を変えない。戻り値は位相（0〜1 の周回） */
export function advanceGait(st, x, y, o = GAIT) {
  const d = Math.hypot(x - st.x, y - st.y);
  if (Number.isFinite(d) && d < 2) st.ph = (st.ph + d / o.cycle) % 1;
  st.x = x; st.y = y;
  return st.ph;
}

/** 脚 i（0 前・1 中・2 後ろ）、side（−1 左・1 右）の、体の前向きへの足先のずれ pos と持ち上げ lift（0〜1） */
export function tripodLeg(ph, i, side, o = GAIT) {
  const off = (i + (side > 0 ? 1 : 0)) % 2 ? 0.5 : 0;
  const u = (ph + off) % 1, A = o.amp;
  if (u < 0.5) { const k = u / 0.5, sm = k * k * (3 - 2 * k); return { pos: -A + 2 * A * sm, lift: Math.sin(Math.PI * k) }; } // 遊脚期: 持ち上げて前へ
  return { pos: A - 2 * A * ((u - 0.5) / 0.5), lift: 0 }; // 立脚期: 地面に着いたまま、体の進みと同じ速さで後ろへ
}
