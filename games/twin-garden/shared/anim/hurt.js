// ミスのやられの動き（見た目だけ）。前は 2D が sin(t×14)×0.55 の首振り、3D が t×9 の回転を最初から最後まで同じ強さで続け、
// ぶつかった瞬間の「ため」も、終わりの減速もなかった（3D は終わりに向きが飛んで戻った）。
// 経過時間 el（秒）・全体 T（秒）から:
//   0〜HIT     ぶつかって横につぶれる（sx 1.28・sy 0.72 から戻る）
//   HIT〜      はね上がって（高さ UP、0.35 秒）回る。回転は指数で減速し、T でちょうど 2 回転（正面に戻る）
//   wig        2D の首振りの強さ（1 → 0.15 に減る）
// stop: ぶつかった瞬間の止め（ヒットストップ、約 4 フレーム）。つぶれたまま止まって白く光り、そのあと前と同じ 0.1 秒で戻る
export const HURT = { stop: 0.06, HIT: 0.16, UP: 0.32, upSec: 0.35, turns: 2, decay: 2.4, knock: 0.45, back: 0.4, ramp: 0.05 }; // ramp: 回転の速さを時定数 0.05 秒で 0 から上げる（前は最高の速さ 30rad/秒で急に回り出した）
// kb: ぶつかった相手と反対へ飛ばされる量（0〜1。knock 単位まで、終わりの back 秒で元の位置へ戻る＝判定の位置とそろう）
export function hurtPose(el, T, o = HURT) {
  if (!(el >= 0)) el = 0;
  if (!(T > o.HIT + 0.05)) T = o.HIT + 0.05;
  if (el < o.HIT) {
    const st = Math.min(o.stop || 0, o.HIT * 0.9), r = el < st ? 0 : (el - st) / (o.HIT - st), k = Math.sin((Math.PI / 2) * (1 - r)) * 0.28;
    return { ang: 0, sx: 1 + k, sy: 1 - k, y: 0, wig: el < st ? 0 : 0.4 + 0.6 * r, kb: 0, flash: el < st ? 1 : Math.max(0, 1 - (el - st) / 0.06) };
  }
  const tau = Math.min(el, T) - o.HIT, span = T - o.HIT;
  const k2 = o.decay + 1 / o.ramp, gf = (x) => (1 - Math.exp(-o.decay * x)) / o.decay - (1 - Math.exp(-k2 * x)) / k2; // 回転の速さ ∝ (1 − e^(−τ/ramp))·e^(−decay·τ) の積分: 0 から上がって指数で減速、角はない
  const ang = o.turns * 2 * Math.PI * gf(tau) / gf(span);
  const u = tau / o.upSec, y = u < 1 ? Math.sin(Math.PI * u) * o.UP : 0;
  let sx = 1, sy = 1;
  if (u < 1) { const str = Math.cos(Math.PI * u) * 0.1 * Math.min(1, u / 0.25); sx = 1 - str * 0.5; sy = 1 + str; } // 上がる間は縦に伸び、落ちる間は少し縮む
  else if (u < 1.4) { const q = (u - 1) / 0.4, c = (1 - q) ** 2, k = Math.sin(Math.PI * q) * 0.18; sx = 1 + 0.05 * c + k * 0.8; sy = 1 - 0.1 * c - k; } // 着地でつぶれて戻る
  const rest = T - Math.min(el, T), out = Math.sin((Math.PI / 2) * Math.min(1, tau / o.upSec)), home = rest < o.back ? (1 - Math.cos(Math.PI * rest / o.back)) / 2 : 1;
  return { ang, sx, sy, y, wig: Math.max(0.15, Math.exp(-1.6 * tau)), kb: out * home, flash: 0 };
}

// ミスの瞬間に、2 人それぞれ いちばん近い生きている敵と反対の向き（単位ベクトル）。エネルギー切れなど敵がいないときは null
export function knockDirs(g, e) {
  if (e.cause !== 'enemy') return [null, null];
  const dir = (p) => { let best = null; for (const en of g.enemies || []) { if (!en.alive || (e.enemy != null && en.id !== e.enemy)) continue; const dx = p.x - en.x, dy = p.y - en.y, d = Math.hypot(dx, dy); if (d < 3 && (!best || d < best.d)) best = { d, x: dx / (d || 1), y: dy / (d || 1) }; } return best ? { x: best.x, y: best.y } : null; };
  const hit = (who) => e.who === who || e.who === 'both';
  return [hit('red') ? dir(g.red) : null, hit('blue') ? dir(g.blue) : null];
}
