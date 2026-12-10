// 使い方: node tools/autoplay.mjs（作品フォルダで）。各面を 3 回、自動操作で通してミスの位置（scroll）を出す。難易度の偏りを測る道具
// node tools/autoplay.mjs human … 人並みの反応（弾と敵の先読み 10 tick・地形は 40 tick・判断を 6 tick 遅らせて実行、種 10 個）でミスの集中箇所を 10u ごとの山で出す
// node tools/autoplay.mjs boss … 道中を通したあと、そのままボス戦も続けて、ボス戦のミス回数と撃破までの秒数（150 秒で打ち切り）を出す
// 先読みで逃げる自動操作: 9 方向それぞれ 24 tick 先までの自機・敵弾・敵の位置を等速で予測し、最も安全な向きを選ぶ
import { createGame, step, hitsTerrain, SPEEDS, partPos, PLAYER_ACC_TICKS, PLAYER_DEC_TICKS } from '../shared/game-core.js';
import { STAGES } from '../shared/stages.js';
const DT = 1 / 60, DIRS = []; for (const x of [-1, 0, 1]) for (const y of [-1, 0, 1]) DIRS.push([x, y]);
// 狙う高さ: ボス戦は開いている弱点（core）、無ければボスの中心。道中は画面の中ほど
function aimY(s) {
  const e = s.boss; if (!e) return 9;
  if (e.parts) { const c = e.parts.find((q) => q.core && q.active && !q.off && !q.gone) || e.parts.find((q) => q.core && !q.gone); if (c) return partPos(e, c).y; }
  return e.y;
}
const HUMAN = process.argv.includes('human'), LOOK = HUMAN ? 10 : 24, LOOK_T = HUMAN ? 40 : 24, DELAY = HUMAN ? 6 : 0;
function choose(s) {
  const p = s.player, v = SPEEDS[p.speedLv] * DT; let best = DIRS[4], bs = -1e9;
  for (const [dx, dy] of DIRS) {
    const m = dx && dy ? Math.SQRT1_2 : 1; let x = p.x, y = p.y, score = 0, vx = (p.vx || 0) * DT, vy = (p.vy || 0) * DT;
    // 動き（2026-12-09）: 自機の加速・減速（3 tick / 2 tick）を先読みにも入れる（遊ぶ人は自機の重さを知っている）
    const acc = (cur, want) => { const up = Math.abs(want) > Math.abs(cur) && (cur === 0 || Math.sign(want) === Math.sign(cur)); const lim = up ? v / PLAYER_ACC_TICKS : v / PLAYER_DEC_TICKS; return cur + Math.max(-lim, Math.min(lim, want - cur)); };
    for (let k = 1; k <= Math.max(LOOK, LOOK_T); k++) {
      vx = acc(vx, dx * v * m); vy = acc(vy, dy * v * m);
      x = Math.max(0.5, Math.min(31.5, x + vx)); y = Math.max(0.5, Math.min(17.5, y + vy));
      const w = 1 / k;
      if (hitsTerrain(s, x + s.stage.speed * DT * k, y, 0.5)) { score -= 50 * w; }
      if (k > LOOK) continue; // 地形は遠くから見えるが、弾と敵は LOOK tick 先まで
      for (const b of s.ebullets) { const f = bulletSteps(b, k), bx = b.x + b.vx * DT * f, by = b.y + b.vy * DT * f; const d = Math.hypot(bx - x, by - y), R = 0.68 + (b.r || 0.22); if (d < R) score -= (R - d) * 60 * w; } // 弾の大きさに合わせて避ける幅を広げる
      for (const e of s.enemies) { if (e.dead) continue; const ex = e.x + (e.vx || 0) * DT * k, ey = e.y + (e.vy || 0) * DT * k; const d = Math.hypot(ex - x, ey - y) - (e.r || 0.8); if (d < 0.8) score -= (0.8 - d) * 40 * w;
        if (e.parts) for (const part of e.parts) { if (part.gone || part.off || part.noContact) continue; const q = partPos(e, part); const dp = Math.hypot(q.x - x, q.y - y) - part.r; if (dp < 0.7) score -= (0.7 - dp) * 40 * w; } }
      if (s.boss && (s.boss.beamWarn > 0 || s.boss.beamOn) && Math.abs(y - s.boss.beamY) < 1.6) score -= (1.6 - Math.abs(y - s.boss.beamY)) * 8 * w; // 近いほど減点（帯を抜けきれない先読みでも離れる向きが選べる） // 光線の予告の高さから離れる
    }
    score -= Math.abs(x - 7) * 0.2 + (x < 3 ? (3 - x) * 3 : 0) + Math.abs(y - aimY(s)) * (s.boss ? 0.08 : 0.005); // ボス戦は弱点の高さへ寄って撃つ
    if (score > bs) { bs = score; best = [dx, dy]; }
  }
  return best;
}
const BOSS = process.argv.includes('boss');
// 判断の遅れ: 決めた向きを DELAY tick 後に実行する
function decide(q, s) { q.push(choose(s)); return q.length > DELAY ? q.shift() : [0, 0]; }
const heat = {}; let PREV = null;
// seeds=30 で種の数を変える（10 回通しは小さな変更で大きくぶれる。自走 38）
const SEEDS_ARG = process.argv.find((a) => a.startsWith('seeds='));
const SEEDS = Array.from({ length: SEEDS_ARG ? +SEEDS_ARG.slice(6) : (HUMAN ? 10 : 3) }, (_, k) => k + 1 + (+(process.argv.find((a) => a.startsWith('seed0=')) || 'seed0=0').slice(6))); // seed0=N で種を N+1 から（自走 138）
const summary = [];
// WHO=a-b: その scroll 区間のミスの直前に、自機・近くの敵・2u 以内の弾（撃った瞬間に一番近かった敵）を出す（自走 106）
const WHO = process.env.WHO ? process.env.WHO.split('-').map(Number) : null;
// 自走 188: 加速・減速する弾（b.accel、上限 vmax・下限 vmin）の k tick 先。今の速度で何 tick 分進むかを返す（等速なら k）
function bulletSteps(b, k) {
  const a = b.accel; if (!a || a === 1) return k;
  const v = Math.hypot(b.vx, b.vy) || 1e-6, lim = a > 1 ? b.vmax : b.vmin;
  let n = k; if (lim) n = Math.min(k, Math.max(0, Math.floor(Math.log(lim / v) / Math.log(a))));
  const geo = a * (Math.pow(a, n) - 1) / (a - 1);
  return geo + (k - n) * (lim ? lim / v : Math.pow(a, n));
}
function tagBullets(s) { for (const b of s.ebullets) if (!b.src) { let be = null, bd = 1e9; for (const e of s.enemies) { if (e.dead) continue; const d = Math.hypot(e.x - b.x, e.y - b.y); if (d < bd) { bd = d; be = e; } } b.src = be ? be.type : '?'; } }
function whoSnap(s) { const p = s.player; return `p(${p.x.toFixed(1)},${p.y.toFixed(1)}) 敵:` + s.enemies.filter((e) => !e.dead && Math.hypot(e.x - p.x, e.y - p.y) < 3).map((e) => e.type).join(',') + ' 弾:' + s.ebullets.filter((b) => Math.hypot(b.x - p.x, b.y - p.y) < 2).map((b) => (b.src || '?') + '/' + b.kind).join(','); }
const ONLY = process.argv.find((a) => a.startsWith('only=')); // only=2 で第 2 面だけ
for (let i = 0; i < STAGES.length; i++) {
  if (ONLY && i !== +ONLY.slice(5) - 1) continue;
  const all = [], bossRes = [], bossStat = [];
  for (const seed of SEEDS) {
    const q = [];
    const s = createGame({ stage: i, seed }); s.lives = 99;
    let g = 0, wasAlive = true; const deaths = [];
    while (!s.boss && g++ < 60 * 400) {
      const [x, y] = decide(q, s);
      const snap = WHO && s.scrollX >= WHO[0] && s.scrollX < WHO[1] ? whoSnap(s) : null;
      step(s, { x, y, fire: g % 8 < 4, rapid: true }); s.events.length = 0;
      if (WHO) tagBullets(s);
      if (s.lives < 50) s.lives = 99;
      const alive = s.player.alive; if (wasAlive && !alive && snap) console.log('who', i + 1, seed, s.scrollX.toFixed(1), snap);
      if (wasAlive && !alive) { deaths.push(Math.round(s.scrollX)); const k = i + ':' + Math.floor(s.scrollX / 10) * 10; heat[k] = (heat[k] || 0) + 1; } wasAlive = alive;
    }
    all.push(deaths);
    if (BOSS && s.boss) {
      let b = 0, bd = 0, openT = 0, quiet = 0, maxQuiet = 0, nPrev = s.ebullets.length; wasAlive = s.player.alive; // 自走 136: ボス戦のリズム（弱点が開いている割合・新しい弾が出ない最長の間）
      while (s.boss && !s.boss.dying && s.stageIndex === i && b++ < 60 * 150) {
        const [x, y] = decide(q, s);
        if (process.env.DBG) PREV = s.ebullets.filter((o) => Math.hypot(o.x - s.player.x, o.y - s.player.y) < 1.6).map((o) => [o.kind, +o.vx.toFixed(1), +o.vy.toFixed(1), +o.r.toFixed(2)]);
        const ids = new Set(s.ebullets.map((o) => o)); step(s, { x, y, fire: b % 8 < 4, rapid: true }); s.events.length = 0;
        if (s.ebullets.some((o) => !ids.has(o))) quiet = 0; else maxQuiet = Math.max(maxQuiet, ++quiet);
        if (s.boss && s.boss.parts && s.boss.parts.some((q) => q.core && q.active && !q.off && !q.gone)) openT++;
        if (s.lives < 50) s.lives = 99;
        const alive = s.player.alive; if (wasAlive && !alive && s.mode !== 'bossdown' && !(s.boss && s.boss.hp <= 0)) { bd++; if (process.env.DBG) console.log('miss', i + 1, seed, (b / 60).toFixed(1), s.boss && s.boss.hp, s.player.x.toFixed(1), s.player.y.toFixed(1), JSON.stringify(PREV)); } wasAlive = alive; // 撃破直後の場面転換で自機が消えるのをミスと数えない（自走 45）
      }
      bossRes.push(`${bd}ミス/${b >= 60 * 150 ? '撃破できず' : (b / 60).toFixed(0) + '秒'}`); bossStat.push([bd, b / 60, openT / Math.max(1, b), maxQuiet / 60]);
    }
  }
  { const n = all.map((d) => d.length), m = n.reduce((a, b) => a + b, 0) / n.length, se = Math.sqrt(n.reduce((a, b) => a + (b - m) ** 2, 0) / Math.max(1, n.length - 1) / n.length);
    summary.push(`${i + 1}面 ${m.toFixed(1)}±${se.toFixed(1)}`); }
  if (BOSS && bossStat.length) { const med = (a) => a.slice().sort((x, y) => x - y)[a.length >> 1], col = (k) => bossStat.map((r) => r[k]);
    console.log(`ボス ${i + 1}: ミス平均 ${(col(0).reduce((a, b) => a + b, 0) / bossStat.length).toFixed(2)}・撃破 中央 ${med(col(1)).toFixed(0)} 秒（${Math.min(...col(1)).toFixed(0)}〜${Math.max(...col(1)).toFixed(0)}）・弱点が開いている割合 ${(med(col(2)) * 100).toFixed(0)}%・新しい弾が出ない最長の間 中央 ${med(col(3)).toFixed(1)} 秒（最大 ${Math.max(...col(3)).toFixed(1)}）`); }
  if (SEEDS.length <= 10) console.log(`stage ${i + 1}: ミス`, all.map(d => d.length).join('/'), JSON.stringify(all), BOSS ? 'ボス: ' + bossRes.join(' ') : '');
}
if (HUMAN) console.log('ミスの山（面:scroll の 10u 区間 → 回数、多い順）:', Object.entries(heat).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, v]) => `${+k.split(':')[0] + 1}面 ${k.split(':')[1]}〜 ${v}`).join(' / '));
console.log(`1 回通しの平均ミス（±標準誤差、種 ${SEEDS.length} 個）:`, summary.join(' / '));
