// すれ違う敵の「半歩よけ」（見た目だけ。ゲームの位置・当たり判定は変えない）
// 同じ階で 1.4m 以内に近づき、向かい合っている（または重なっている）2 人のうち、番号の大きい方が奥へ・小さい方が手前へ半歩よける。
// lane: -1（手前）〜 +1（奥）。臨界減衰のばね（0.25 秒ほど）で寄って戻る。2D は奥＝少し小さく上、VR は z を前後にずらす。
export const LANE_K = { near: 1.4, w: 14, sub: 1 / 120 };

export class EnemyLanes {
  constructor() { this.m = new Map(); this.game = null; }
  get(id) { const o = this.m.get(id); return o ? o.v : 0; }
  update(game, dt) {
    if (game !== this.game) { this.m = new Map(); this.game = game; }
    const al = game.enemies.filter((e) => e.alive && e.state !== 'spawn');
    // 歩く向きは前のフレームからの位置の変化で見る（巡回・追跡のどちらでも同じ）
    const mv = new Map(); for (const e of al) { const o = this.m.get(e.id); const d = o && o.lx != null ? e.x - o.lx : 0; mv.set(e.id, Math.abs(d) > 1e-4 ? Math.sign(d) : (o ? o.mv || 0 : 0) * (e.moving ? 1 : 0)); }
    const want = new Map(al.map((e) => [e.id, 0]));
    for (let a = 0; a < al.length; a++) for (let b = a + 1; b < al.length; b++) {
      const A = al[a], B = al[b]; if (Math.abs(A.y - B.y) > 0.5) continue;
      const dx = B.x - A.x; if (Math.abs(dx) > LANE_K.near) continue;
      const da = mv.get(A.id), db = mv.get(B.id);
      // 近づいている（相対の速さが縮む向き）か、もうほとんど重なっている
      const closing = (db - da) * Math.sign(dx || 1) < 0, over = Math.abs(dx) < 0.45;
      if (!closing && !over) continue;
      const [back, front] = A.id > B.id ? [A, B] : [B, A];
      if (want.get(back.id) <= 0) want.set(back.id, 1);
      if (want.get(front.id) === 0) want.set(front.id, -1);
    }
    for (const e of game.enemies) {
      let o = this.m.get(e.id); if (!o) { o = { v: 0, vv: 0 }; this.m.set(e.id, o); }
      const T = e.alive ? (want.get(e.id) || 0) : o.v; // やられた敵はその場の奥行きのまま
      if (!(dt > 0)) continue;
      if (mv.has(e.id)) o.mv = mv.get(e.id); o.lx = e.x;
      for (let left = dt; left > 1e-9; left -= LANE_K.sub) { const h = Math.min(LANE_K.sub, left); o.vv += ((T - o.v) * LANE_K.w ** 2 - o.vv * 2 * LANE_K.w) * h; o.v += o.vv * h; }
    }
    return this;
  }
}
