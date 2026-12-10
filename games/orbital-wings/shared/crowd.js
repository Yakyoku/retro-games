// 小型機どうしが重なって 1 機に見えないよう、描画の位置だけを互いに少し離す（見た目だけ。ルールの位置・当たり判定は変えない）。
// 2D・3D・計測（tests/motion.mjs）が同じ式を使う。st(e) は敵ごとの描画の状態を返す関数。
export const CROWD = { types: { dart: 1, drone: 1, rock: 1 }, range: 0.85, rangeK: 0.7, max: 0.35, rate: 8, iters: 3 };   // 岩（12/10）: 大きい岩もあるので、離す距離は半径の和に比例（rangeK）
// 追いつく組: 同じ種類・ほぼ同じ向きで、後ろの機 f が前の機 l の進む筋の先 1.6 単位以内にいて近づいている（ルールの位置と速さだけで判定）
// 12/10: 「待つ」の姿勢（見た目だけ）: 機首を少し上げ（pitch ラジアン）、翼の後ろの空気ブレーキを開く（flap 0〜1）
export const BRAKE = { pitch: 0.24, on: 0.08 };
export function brakePose(wait) { const w = Math.max(0, Math.min(1, ((wait || 0) - BRAKE.on) / (1 - BRAKE.on))); const e = w * w * (3 - 2 * w); return { pitch: BRAKE.pitch * e, flap: e }; }
export const WAIT = { reach: 1.6, cos: 0.8, rate: 6, types: { dart: 1 } };   // 噴射が見える編隊機だけ
export function chasing(f, l) {
  const vf = Math.hypot(f.vx, f.vy), vl = Math.hypot(l.vx, l.vy); if (vf < 0.01 || vl < 0.01) return 0;   // vx・vy は 1 tick あたり
  const ux = f.vx / vf, uy = f.vy / vf; if ((ux * l.vx + uy * l.vy) / vl < WAIT.cos) return 0;
  const rx = l.x - f.x, ry = l.y - f.y, ah = rx * ux + ry * uy;
  if (ah <= 0 || ah >= WAIT.reach || Math.abs(rx * uy - ry * ux) >= (f.r + l.r) * 0.6) return 0;
  const close = (f.vx - l.vx) * ux + (f.vy - l.vy) * uy; if (close <= 0) return 0;
  return 1 - ah / WAIT.reach;   // 近いほど強く待つ
}
export function separate(enemies, st, dt) {
  const list = enemies.filter((e) => CROWD.types[e.type] && !e.dead && !(e.delay > 0));
  const R = CROWD.range;
  for (const e of list) { const s = st(e); s.tx = 0; s.ty = 0; }
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
    const a = list[i], b = list[j];
    let dx = a.x - b.x, dy = a.y - b.y; const d = Math.hypot(dx, dy), Rp = Math.max(R, (a.r + b.r) * CROWD.rangeK);
    if (d >= Rp) continue;
    if (d < 1e-4) { const k = ((a.id * 7 + b.id * 13) % 8) * Math.PI / 4; dx = Math.cos(k); dy = Math.sin(k); } else { dx /= d; dy /= d; }
    const push = (Rp - d) / 2, sa = st(a), sb = st(b);
    sa.tx += dx * push; sa.ty += dy * push; sb.tx -= dx * push; sb.ty -= dy * push;
    // 同じ向きに並んで飛んでいる時は、進む向きと直角に互い違いに分かれる（列の真ん中の機も逃げられる）
    const v = Math.hypot(a.vx, a.vy) || 1, px = -a.vy / v, py = a.vx / v, side = (a.id & 1) ? 1 : -1;
    sa.tx += px * push * side; sa.ty += py * push * side; sb.tx -= px * push * side; sb.ty -= py * push * side;
  }
  // 12/10: 押し返しのあとに、見た目の位置どうしで数回ほどき直す（3〜4 機の塊で、まん中の機が両側から押されて打ち消し合うのを防ぐ）
  for (const e of list) { const s = st(e), m = Math.hypot(s.tx, s.ty); if (m > CROWD.max) { s.tx *= CROWD.max / m; s.ty *= CROWD.max / m; } }
  for (let it = 0; it < CROWD.iters; it++) {
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const a = list[i], b = list[j], sa = st(a), sb = st(b);
      let dx = a.x + sa.tx - b.x - sb.tx, dy = a.y + sa.ty - b.y - sb.ty; const d = Math.hypot(dx, dy), Rp = Math.max(CROWD.range, (a.r + b.r) * CROWD.rangeK);
      if (d >= Rp || d < 1e-4) continue;
      dx /= d; dy /= d; const push = (Rp - d) / 2;
      sa.tx += dx * push; sa.ty += dy * push; sb.tx -= dx * push; sb.ty -= dy * push;
      for (const s of [sa, sb]) { const m = Math.hypot(s.tx, s.ty); if (m > CROWD.max) { s.tx *= CROWD.max / m; s.ty *= CROWD.max / m; } }
    }
  }
  // 12/10: 追いつきそうな後ろの機は噴射を絞って「待つ」（見た目だけ。s.wait 0〜1 を描画が噴射の長さ・明るさに使う）
  const kw = Math.min(1, WAIT.rate * dt);
  for (const f of list) { const s = st(f); let w = 0; if (WAIT.types[f.type]) for (const l of list) if (l !== f && l.type === f.type) w = Math.max(w, chasing(f, l)); s.wait = (s.wait || 0) + (w - (s.wait || 0)) * kw; }
  const k = Math.min(1, CROWD.rate * dt);
  for (const e of list) {
    const s = st(e); let tx = s.tx, ty = s.ty; const m = Math.hypot(tx, ty);
    if (m > CROWD.max) { tx *= CROWD.max / m; ty *= CROWD.max / m; }
    s.cx = (s.cx || 0) + (tx - (s.cx || 0)) * k; s.cy = (s.cy || 0) + (ty - (s.cy || 0)) * k;
  }
}
