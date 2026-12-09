// 虫の脚の運び（トゲムシの 6 本脚）。見た目だけ（判定に使わない）。
// 三脚歩行: 左前・右中・左後ろ と 右前・左中・右後ろ の 2 組が交互に動く。位相は時刻ではなく「進んだ距離」で進めるので、
// 止まれば脚も止まり、速さが変われば脚の回転も合う。地面に着いている半周（立脚期）は、体が進んだのと同じだけ足を後ろへ
// 等速で動かす（足の振り幅 2A = 1 周の距離の半分）ので、地面の上で足が滑らない。
export const GAIT = { cycle: 0.5, amp: 0.125 }; // 1 周で 0.5 単位進む（巡回の 2 単位/秒で 4 周/秒）。amp = cycle / 4

export function makeGait() { return { ph: 0, x: NaN, y: NaN }; }

/** 位置 (x, y) まで進んだぶん位相を進める。ワープ（2 単位以上・初回）は位相を変えない。戻り値は位相（0〜1 の周回） */
export function advanceGait(st, x, y, o = GAIT) {
  const d = Math.hypot(x - st.x, y - st.y);
  if (Number.isFinite(d) && d < 2) { st.ph = (st.ph + d / o.cycle) % 1; st.dph = d / o.cycle; } else st.dph = 0;
  st.x = x; st.y = y;
  return st.ph;
}

/** 脚 i（0 前・1 中・2 後ろ）、side（−1 左・1 右）の、体の前向きへの足先のずれ pos と持ち上げ lift（0〜1） */
export function tripodLeg(ph, i, side, o = GAIT, fade = 1) {
  const off = (i + (side > 0 ? 1 : 0)) % 2 ? 0.5 : 0;
  const u = (ph + off) % 1, A = o.amp;
  if (u < 0.5) { const k = u / 0.5, sm = k * k * (3 - 2 * k); return { pos: (-A + 2 * A * sm) * fade, lift: Math.sin(Math.PI * k) * fade }; } // 遊脚期: 持ち上げて前へ
  return { pos: (A - 2 * A * ((u - 0.5) / 0.5)) * fade, lift: 0 }; // 立脚期: 地面に着いたまま、体の進みと同じ速さで後ろへ
}

// 遅い fps の間引き（ストロボ）対策: 1 フレームで位相が 0.22 周を超えて進むと、脚や跳ねが逆回りやでたらめに見える（車輪が逆に回って見えるのと同じ）。
// そのときは振れ幅を小さくし、0.42 周以上で 0（脚はそろえた形、跳ねは平均の高さ）にして、ぶれて見える形に近づける。dph は advanceGait が残す st.dph
export const STROBE = { start: 0.22, end: 0.42 };
export function strobeFade(dph, o = STROBE) { if (!(dph > o.start)) return 1; return Math.max(0, 1 - (dph - o.start) / (o.end - o.start)); }

// 転がり（イガ火）: 進んだ距離 ÷ 半径だけ回す（前は時刻 t×2.4 で、止まっていても同じ速さで回っていた）。
// 2D は画面の中の回転なので、左へ進むときは反対向きに回す（向きは横の動きが 0.002 を超えたときだけ切り替え、上下の移動で震えない）。
export const ROLL = { r: 0.46 };
export function makeRoll() { return { a: 0, x: NaN, y: NaN, sd: 1 }; }
export function advanceRoll(st, x, y, o = ROLL) {
  const dx = x - st.x, d = Math.hypot(dx, y - st.y);
  if (Number.isFinite(d) && d < 2) { if (Math.abs(dx) > 0.002) st.sd = dx < 0 ? -1 : 1; st.a += d / o.r; }
  st.x = x; st.y = y;
  return st.a;
}

// 凍りが解けた直後のもがき（見た目だけ）: 0.6 秒、11Hz で脚の位相（周）と体の向き（rad）を振り、e^(−4.5·経過) で弱める。
// 止まっている虫でも脚がばたつき、イガ火は体を震わせて氷を振り落とす。終わりの値は 0 に近いので切り替えで飛ばない。
export const STRUGGLE = { sec: 0.6, freq: 11, leg: 0.3, body: 0.14, decay: 4.5 };
export function struggle(el, o = STRUGGLE) {
  if (!(el >= 0) || el >= o.sec) return { leg: 0, body: 0 };
  const w = Math.exp(-o.decay * el) * Math.sin(2 * Math.PI * o.freq * el);
  return { leg: o.leg * w, body: o.body * w };
}
// イガ火の上下の揺らぎ: 時刻だけでなく転がった角度（距離 ÷ 半径）でも進めるので、速く転がるほど速く揺れる
export function burrBob(t, rollA, amp = 0.04) { const v = Math.sin(t * 3 + (Number.isFinite(rollA) ? rollA : 0) * 0.9); return v * amp; }
