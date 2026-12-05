// 弾・敵・地形を先読みして避ける自動操縦（難易度の測定用。「慣れた人」の目安であって人の代わりではない）
// 使い方: node tests/skillbot.mjs [seed 数]  → 難易度別・面別のミス数とクリア時間を出す
import { Game } from '../shared/game.js';
import { TICK, VIEW_W, VIEW_H, PLAYER, GAUGE } from '../shared/config.js';

const DIRS = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [.7, .7], [.7, -.7], [-.7, .7], [-.7, -.7]];
const H = 26, MARGIN = 0.22;

export function makeSkillBot(opt = {}) {
  const edgeK = opt.edgeK || 0;   // 画面の左端（後ろに逃げ場がない所）に寄るほど減点する強さ。0 で従来どおり
  const prev = new Map();   // 敵の前 tick の位置（速度の推定）
  let want = null;
  return function skillInput(g) {
    const p = g.player, sp = g.speed * TICK, cv = (g.scrollV || 0) * TICK;
    // 危険物: [x, y, vx, vy, r]
    const D = [];
    for (const b of g.ebullets) if (!b.dead && Math.abs(b.z - p.z) < 1.2) D.push([b.x, b.y, b.vx, b.vy, b.r + (b.len ? 0.25 : 0)]);
    const seen = new Set();
    for (const e of g.enemies) {
      if (e.dead || e.ghost) continue;
      let i = 0;
      for (const h of g.hitboxes(e)) {
        const key = e.id + ':' + (i++); seen.add(key);
        const q = prev.get(key); const vx = q ? h[0] - q[0] : 0, vy = q ? h[1] - q[1] : 0;
        prev.set(key, [h[0], h[1]]);
        if (!(h[5] & 2)) continue;
        if (e.type === 'piston') continue;
        if (e.armX !== undefined && h[3] === 1.05) continue;
        if (Math.abs(h[0] - p.x) > 12) continue;
        D.push([h[0], h[1], Math.abs(vx) < 1 ? vx : 0, Math.abs(vy) < 1 ? vy : 0, h[3]]);
      }
    }
    for (const k of prev.keys()) if (!seen.has(k)) prev.delete(k);
    // 予告のある仕掛けは「人が予告を見て避ける」のと同じに扱う: 押しつぶし柱は常に伸びきった形、挟む腕は狙い・閉じる間ずっと柱として見る
    // 押しつぶし柱: 伸び縮みは周期が決まっているので正確に先読みする（PIST）。早めに隙間の側へ寄るための目安には伸びきった形（SOFT）を使う
    const PIST = [], SOFT = [];
    for (const e of g.enemies) if (!e.dead && e.type === 'piston' && Math.abs(e.x - p.x) < 12) {
      const dir = e.anchor === 'f' ? 1 : -1, w = (e.w ?? 1.2) * 0.95; PIST.push(e);
      for (let a = 0.5; a <= 1 + (e.maxExt ?? 7); a += 1) SOFT.push([e.x, e.root + dir * a, 0, 0, w]);
    }
    const pistLen = (e, k) => { const per = e.period ?? 150, cyc = (e.t + k + (e.phase0 ?? 0)) % per; const x = cyc < 30 ? 0.08 : cyc < 45 ? (cyc - 30) / 15 : cyc < 90 ? 1 : Math.max(0, 1 - (cyc - 90) / 50); return 1 + x * (e.maxExt ?? 7); };
    // 挟む腕: 位置が固定されたら、閉じきる時刻（k0）以降その柱にいると当たる、として先読みする
    const B = g.boss; if (B && !B.dead && B.parts && B.armX !== undefined) {
      const hard = B.parts[3] && B.parts[3].hp < 15, aimT = hard ? 40 : 55;
      let k0 = -1; if (B.st === 'aim' && B.lock) k0 = (aimT - B.stT) + 7; else if (B.st === 'slam') k0 = Math.max(0, 7 - B.stT); else if (B.st === 'retract' && B.armExt > 0.5) k0 = 0;
      if (k0 >= 0) for (let y = 0; y <= VIEW_H; y += 1) D.push([g.camX + B.armX, y, 0, 0, 1.05, k0]);
    }
    // 狙い: いちばん近い倒せる敵の高さ（ボスなら開いている部位）
    let ty = 9, best = 1e9;
    if (g.boss && !g.boss.dead) {
      for (const q of g.boss.parts) { if (!q.alive || q.armor || q.maxHp <= 0 || q.vis === false) continue; if (q.guard && q.guard(g.boss)) continue; const d = Math.abs(q.y - p.y) + (q.isOpen && !q.isOpen(g.boss) ? 3 : 0); if (d < best) { best = d; ty = q.y; } }
    } else for (const e of g.enemies) { if (e.dead || e.ghost || e.armor || e.x < p.x + 1) continue; const d = (e.x - p.x) * 0.5 + Math.abs(e.y - p.y); if (d < best) { best = d; ty = e.y; } }
    // 柱が近いときは、伸びきっても残る隙間の中央を早めに目指す（人が「下を通る」と決めるのと同じ）
    let lane = false; for (const e of PIST) if (e.x > p.x - 2 && e.x < p.x + 9) { const tip = 1 + (e.maxExt ?? 7) + (e.w ?? 1.2) * 0.95; ty = e.anchor === 'f' ? (e.root + tip + g.ceilAt(e.x)) / 2 : (e.root - tip + g.floorAt(e.x)) / 2; lane = true; break; }
    const tx = g.camX + (g.boss ? 5.5 : 6.5);
    // 候補の動きを H tick 先まで試し、最初にぶつかる時刻が遅いものを選ぶ
    let pick = DIRS[0], pickScore = -1e9;
    for (const d of DIRS) {
      let x = p.x, y = p.y, cam = g.camX, hitAt = H + 1, near = 9;
      for (let k = 1; k <= H; k++) {
        cam += cv;
        // 後半は止まる（行き止まりに突っ込まない）
        const mv = k <= 14 ? 1 : 0;
        x = Math.max(cam + 0.9, Math.min(cam + VIEW_W - 1.3, x + d[0] * sp * mv)); y = Math.max(0.5, Math.min(VIEW_H - 0.6, y + d[1] * sp * mv));
        let bad = false;
        for (const ox of [-0.55, 0, 0.6]) if (g.solidAt(x + ox, y, PLAYER.radius + MARGIN, p.z)) { bad = true; break; }
        if (!bad) for (const q of D) { if (q[5] !== undefined && (k < q[5] || k > q[5] + 60)) continue; const dx = q[0] + q[2] * k - x, dy = q[1] + q[3] * k - y, r = q[4] + PLAYER.radius + MARGIN; const dd = dx * dx + dy * dy; if (dd < r * r) { bad = true; break; } const m = Math.sqrt(dd) - r; if (m < near) near = m; }
        if (!bad) for (const e of PIST) { const w = (e.w ?? 1.2) * 0.95 + PLAYER.radius + MARGIN; if (Math.abs(e.x - x) > w) continue; const L = pistLen(e, k) + w; if (e.anchor === 'f' ? y < e.root + L : y > e.root - L) { bad = true; break; } }
        if (bad) { hitAt = k; break; }
      }
      // 先の地形: 進行方向 8u 先まで、今の高さが通れるか（早めに隙間へ寄る）
      let ahead = 0; for (let a = 1; a <= 8 && !ahead; a += 1) {
        if (g.solidAt(x + a, y, PLAYER.radius + 0.5, p.z)) { ahead = 9 - a; break; }
        for (const q of SOFT.concat(D)) if (Math.abs(q[2]) < 0.06 && Math.abs(q[3]) < 0.02) { const dx = q[0] - (x + a), dy = q[1] - y, r = q[4] + PLAYER.radius + 0.5; if (dx * dx + dy * dy < r * r) { ahead = 9 - a; break; } }   // 動かない障害（柱など）も早めに避ける
      }
      const score = hitAt * 100 + Math.min(near, 1.5) * 20 - ahead * 12 - Math.abs(y - ty) * (lane ? 14 : 3) - Math.abs(x - tx) * 1.5 - Math.max(0, g.camX + cv * H + 3.5 - x) * edgeK - (d === want ? -2 : 0);
      if (score > pickScore) { pickScore = score; pick = d; }
    }
    want = pick;
    // 装備: 速度 2 → ミサイル → オプション → レーザー → オプション… → シールド（切れたら張り直す）
    let power = false; const pw = g.power, name = GAUGE[pw.sel];
    if (pw.sel >= 0 && g.canAcquire().ok) {
      if (name === 'SPEED') power = pw.speed < 2;
      else if (name === 'MISSILE') power = pw.speed >= 2;
      else if (name === 'OPTION') power = pw.missile;
      else if (name === 'LASER') power = pw.options >= 1;
      else if (name === 'SHIELD') power = pw.options >= 2;
    }
    return { mx: pick[0], my: pick[1], mz: 0, fire: true, power };
  };
}

// 1 面を通しで測る。本編と同じ条件（装備なしで開始、残機は数えるだけ）
// 初心者モデル: 見てから動くまでに delay tick（15 = 約 0.25 秒）遅れる。移動だけ遅らせ、射撃・パワーアップはそのまま
export function makeBeginnerBot(delay = 15) {
  const bot = makeSkillBot(), q = [];
  return (g) => { const i = bot(g); q.push([i.mx || 0, i.my || 0, i.mz || 0]); const m = q.length > delay ? q.shift() : [0, 0, 0]; return { ...i, mx: m[0], my: m[1], mz: m[2] }; };
}
// 初心者モデル（2）: 移動を遅らせる代わりに「判断を変えるのは react tick に 1 回（長さは毎回 ±40% ばらつく）」とする。
// 遅らせた入力では先読みと実際の動きがずれて結果が乱れたが、こちらは乱数（seed）を変えた時のばらつきが小さい。2026-12-05
export function makeHoldBot(react = 9, seed = 1, edgeK = +(process.env.EDGE || 0)) {
  const bot = makeSkillBot({ edgeK }); let hold = null, left = 0, r = (seed * 2654435761) >>> 0;
  const rnd = () => ((r = (r * 1664525 + 1013904223) >>> 0) / 4294967296);
  return (g) => { const i = bot(g); if (!hold || --left <= 0) { hold = [i.mx || 0, i.my || 0]; left = Math.max(3, Math.round(react * (0.6 + 0.8 * rnd()))); } return { ...i, mx: hold[0], my: hold[1] }; };
}
export function runStage(stage, difficulty, seed, maxMin = 9, delay = 0) {
  const g = new Game({ stage, difficulty, lives: 99, mode: 'practice', seed });
  const hold = +(process.env.HOLD || 0);   // HOLD=9 で初心者モデル（2）
  const bot = hold ? makeHoldBot(hold, seed + stage * 101) : delay ? makeBeginnerBot(delay) : makeSkillBot(); let n = 0, bossStart = -1; const causes = {};
  while (!g.bossDone && n < 3600 * maxMin) {
    g.tick(bot(g)); n++;
    if (g.boss && bossStart < 0) bossStart = n;
    for (const e of g.drainEvents()) if (e.t === 'die') causes[e.why] = (causes[e.why] || 0) + 1;
  }
  return { done: !!g.bossDone, deaths: g.stats.deaths, sec: Math.round(n / 60), bossSec: bossStart < 0 ? null : Math.round((n - bossStart) / 60), causes };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const seeds = Array.from({ length: +(process.argv[2] || 3) }, (_, i) => 11 + i * 7);
  const delay = +(process.env.DELAY || 0);   // DELAY=15 で初心者モデル
  const out = {};
  for (const diff of ['easy', 'normal', 'arcade']) {
    const row = [];
    for (let st = 1; st <= 7; st++) {
      const rs = seeds.map((s) => runStage(st, diff, s, 9, delay));
      const avg = (f) => Math.round(rs.reduce((a, r) => a + f(r), 0) / rs.length * 10) / 10;
      const c = {}; for (const r of rs) for (const k in r.causes) c[k] = (c[k] || 0) + r.causes[k];
      const cell = { clear: rs.filter((r) => r.done).length + '/' + rs.length, deaths: avg((r) => r.deaths), bossSec: avg((r) => r.bossSec || 0), causes: c };
      row.push(cell); console.log(diff.padEnd(7), 'stage', st, JSON.stringify(cell));
    }
    out[diff] = row;
  }
  if (process.argv[3]) (await import('node:fs')).writeFileSync(process.argv[3], JSON.stringify(out, null, 1));
}
