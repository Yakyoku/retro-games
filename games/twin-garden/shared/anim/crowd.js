// 驚きが仲間へ伝わる（見た目だけ）。前は自機が近い子だけが驚き、となりの子は平気な顔のままだった。
// 自分で驚いて FRIGHT.delay 秒たった子の FRIGHT.near 以内にいる仲間は、少し遅れて驚き、元の子が落ち着いても FRIGHT.linger 秒は驚いたまま。
// 伝わった子からさらに先へは伝えない（群れ全体が一度に驚かないように）。
export const FRIGHT = { delay: 0.15, near: 1.6, linger: 0.5 };
export function makeFright() { return new Map(); }
// ms: 回収対象の配列（id・x・y・alive）、direct(m): その子が自分で驚くか。返り値: 驚いている子の id の Set と、伝わって驚いた子の Set
export function stepFright(st, ms, direct, dt, o = FRIGHT) {
  const h = Math.max(0, Math.min(dt, 0.25)), d = new Map();
  for (const m of ms) { if (!m.alive) continue; const s = st.get(m.id) || { t: 0, relay: 0 }; s.t = direct(m) ? s.t + h : 0; s.relay = Math.max(0, s.relay - h); st.set(m.id, s); d.set(m.id, s); }
  const out = new Set(), relayed = new Set();
  for (const m of ms) {
    if (!m.alive) continue; const s = d.get(m.id);
    if (s.t > 0) { out.add(m.id); continue; }
    for (const n of ms) { if (n === m || !n.alive) continue; const sn = d.get(n.id); if (sn.t >= o.delay && Math.hypot(n.x - m.x, n.y - m.y) < o.near) { s.relay = o.linger; break; } }
    if (s.relay > 0) { out.add(m.id); relayed.add(m.id); }
  }
  return { scared: out, relayed };
}
