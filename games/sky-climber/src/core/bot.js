// Sky Climber VR — 自動で登るボット（トップページの代表映像と、テストに使う）。
// 下にある手を上へ伸ばし、届いたら中立に戻す。上に無ければ斜め上・横を試す。
export function classicBot(game) {
  let which = 'L', settle = 0, bestY = -1, bestT = 0;
  return () => {
    const c = game.climber, input = { L: null, R: null };
    const L = c.hands.L, R = c.hands.R;
    if (L.reach || R.reach) return input;
    /* 体が落ち着くのを待つ。ただし腕の長さの都合で目標の手前（約 0.1m）で止まり続ける姿勢があるので、1 秒（60 コマ）待っても落ち着かなければ進む */
    const t = c.bodyTarget(); if (t && Math.hypot(t.x - c.body.x, t.y - c.body.y) > 0.08 && ++settle < 60) return input; settle = 0;
    if (c.body.y > bestY + 0.1) { bestY = c.body.y; bestT = game.time; }
    let s = L.hold == null ? 'L' : R.hold == null ? 'R' : (Math.abs(L.y - R.y) < 0.05 ? which : (L.y < R.y ? 'L' : 'R'));
    /* 4 秒進まないときは、上にある方の手から先に試す（下の手が真上に届かず、横へ伸ばしては戻るのをくり返して止まる場面があった。tools/soak.mjs で 480 回中 2 回） */
    if (game.time - bestT > 4 && L.hold != null && R.hold != null) { const hi = L.y >= R.y ? 'L' : 'R'; for (const d of [{ x: 0, y: 1 }, { x: 0.5, y: 1 }, { x: -0.5, y: 1 }]) if (c.findTarget(hi, d.x, d.y)) { input[hi] = d; bestT = game.time - 2; return input; } }
    which = s === 'L' ? 'R' : 'L';
    for (const d of [{ x: 0, y: 1 }, { x: 0.5, y: 1 }, { x: -0.5, y: 1 }, { x: 1, y: 0.3 }, { x: -1, y: 0.3 }]) if (c.findTarget(s, d.x, d.y)) { input[s] = d; return input; }
    s = s === 'L' ? 'R' : 'L';
    for (const d of [{ x: 0, y: 1 }, { x: 0.5, y: 1 }, { x: -0.5, y: 1 }]) if (c.findTarget(s, d.x, d.y)) { input[s] = d; return input; }
    return input;
  };
}
