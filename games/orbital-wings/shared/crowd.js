// 小型機どうしが重なって 1 機に見えないよう、描画の位置だけを互いに少し離す（見た目だけ。ルールの位置・当たり判定は変えない）。
// 2D・3D・計測（tests/motion.mjs）が同じ式を使う。st(e) は敵ごとの描画の状態を返す関数。
export const CROWD = { types: { dart: 1, drone: 1 }, range: 0.85, max: 0.35, rate: 8 };
export function separate(enemies, st, dt) {
  const list = enemies.filter((e) => CROWD.types[e.type] && !e.dead && !(e.delay > 0));
  const R = CROWD.range;
  for (const e of list) { const s = st(e); s.tx = 0; s.ty = 0; }
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
    const a = list[i], b = list[j];
    let dx = a.x - b.x, dy = a.y - b.y; const d = Math.hypot(dx, dy);
    if (d >= R) continue;
    if (d < 1e-4) { const k = ((a.id * 7 + b.id * 13) % 8) * Math.PI / 4; dx = Math.cos(k); dy = Math.sin(k); } else { dx /= d; dy /= d; }
    const push = (R - d) / 2, sa = st(a), sb = st(b);
    sa.tx += dx * push; sa.ty += dy * push; sb.tx -= dx * push; sb.ty -= dy * push;
    // 同じ向きに並んで飛んでいる時は、進む向きと直角に互い違いに分かれる（列の真ん中の機も逃げられる）
    const v = Math.hypot(a.vx, a.vy) || 1, px = -a.vy / v, py = a.vx / v, side = (a.id & 1) ? 1 : -1;
    sa.tx += px * push * side; sa.ty += py * push * side; sb.tx -= px * push * side; sb.ty -= py * push * side;
  }
  const k = Math.min(1, CROWD.rate * dt);
  for (const e of list) {
    const s = st(e); let tx = s.tx, ty = s.ty; const m = Math.hypot(tx, ty);
    if (m > CROWD.max) { tx *= CROWD.max / m; ty *= CROWD.max / m; }
    s.cx = (s.cx || 0) + (tx - (s.cx || 0)) * k; s.cy = (s.cy || 0) + (ty - (s.cy || 0)) * k;
  }
}
