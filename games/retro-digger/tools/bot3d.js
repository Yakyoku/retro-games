// 3D の難易度の目安を測る自動プレイヤー（ルールの層で動く。描画なし）。
// 使い方: node tools/bot3d.js [試行回数=3] [反応の遅れ秒=0]　／　通しプレイ: node tools/bot3d.js run
// 作戦: 見通しが通っていて射程内の敵がいれば、その敵を狙ってポンプ（離れずに押し続け、戻ったら押し直す）。
// いなければ近い敵へ格子の最短経路（坑道 1・土 3・黒い岩盤は通れない）で進み、次のセルが土なら狙って掘る。岩は使わない（人より弱い目安）。
import { createGame3D, step3d, lineClear, nextStage3D } from '../shared/game3d.js';
import { RULES, TUNE3D as T } from '../shared/config.js';
import { makeScore } from '../shared/rules.js';

const C = T.cell, EYE = 1.6;
const cellOf = (v) => Math.floor(v / C);
const center = (i) => (i + 0.5) * C;

function route(g, goals) {
  const m = g.map, P = g.player, px = cellOf(P.x), pz = cellOf(P.z), N = m.w * m.h;
  const dist = new Float32Array(N).fill(1e9), prev = new Int32Array(N).fill(-1), seen = new Uint8Array(N);
  const s = pz * m.w + px; dist[s] = 0; const goal = new Set(goals);
  for (let it = 0; it < N; it++) {
    let u = -1, best = 1e9; for (let i = 0; i < N; i++) if (!seen[i] && dist[i] < best) { best = dist[i]; u = i; }
    if (u < 0) break; seen[u] = 1;
    if (goal.has(u)) { if (u === s) return null; let v = u; while (prev[v] !== s && prev[v] >= 0) v = prev[v]; return v; }
    const ux = u % m.w, uz = (u / m.w) | 0;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = ux + dx, z = uz + dz; if (x < 0 || z < 0 || x >= m.w || z >= m.h) continue;
      const v = z * m.w + x; if (m.hard && m.hard[v]) continue;
      if (g.rocks.some((r) => (r.state === 'loose' || r.state === 'fall') && cellOf(r.x) === x && cellOf(r.z) === z)) continue; // 揺れている岩の下は通らない
      const w = m.solid[v] ? 3 : 1;
      if (dist[u] + w < dist[v]) { dist[v] = dist[u] + w; prev[v] = u; }
    }
  }
  return null;
}

export function plan3d(g, tick, opt = {}) {
  const react = opt.react || 0; // 人らしさ: 敵が見えてから狙い始めるまでの秒数
  const P = g.player, m = g.map, o = [P.x, EYE, P.z];
  const alive = g.enemies.filter((e) => e.alive && e.state !== 'ghost' && e.state !== 'ghostWarn' && e.state !== 'crushed' && e.state !== 'pop');
  const trig = g.pump.state !== 'idle' || tick % 10 < 5;
  // 炎の溜め・吐き出しが自分の方を向いていれば、横へ外れる（見通しが通る火炎型から離れる）
  const fire = g.enemies.find((e) => e.alive && (e.state === 'charge' || e.state === 'breath') && Math.hypot(e.x - P.x, e.z - P.z) < 9 && lineClear(g, P.x, P.z, e.x, e.z));
  // 狙える敵（見通しが通り、射程の 9 割以内）
  let tgt = null, td = 1e9;
  for (const e of alive) { const d = Math.hypot(e.x - P.x, e.z - P.z); if (d < T.pumpRange * 0.9 && d < td && lineClear(g, P.x, P.z, e.x, e.z)) { tgt = e; td = d; } }
  if (tgt) { if (g._seen !== tgt) { g._seen = tgt; g._seenAt = tick; } g._seenT = (tick - g._seenAt + 1) * RULES.tick; } else g._seen = null; // 判断を間引いても実時間で数える
  if (tgt && g._seenT < react && g.pump.state === 'idle') tgt = null; // まだ気づいていない（そのまま進む）
  if (tgt && !(fire && fire === tgt && tgt.inf.stage === 0)) {
    const v = [tgt.x - P.x, 0.75 + tgt.y - EYE, tgt.z - P.z], L = Math.hypot(...v);
    return { move: [0, 0], aim: { o, d: v.map((c) => c / L) }, trigger: trig };
  }
  if (!alive.length) return { move: [0, 0], aim: null, trigger: false };
  const next = route(g, alive.map((e) => cellOf(e.z) * m.w + cellOf(e.x)));
  if (next == null) return { move: [0, 0], aim: null, trigger: false };
  const nx = center(next % m.w), nz = center((next / m.w) | 0);
  const dx = nx - P.x, dz = nz - P.z, L = Math.hypot(dx, dz) || 1;
  if (m.solid[next]) { // 次のセルが土: 狙って掘る（押し続ける）。遠ければ少し寄る
    const v = [dx, 1.2 - EYE, dz], LL = Math.hypot(...v);
    const near = L < C * 1.05;
    return { move: near ? [0, 0] : [dx / L * T.moveSpeed * RULES.tick, dz / L * T.moveSpeed * RULES.tick], aim: { o, d: v.map((c) => c / LL) }, trigger: true };
  }
  const sp = Math.min(L, T.moveSpeed * RULES.tick);
  return { move: [dx / L * sp, dz / L * sp], aim: { o, d: [dx / L, 0, dz / L] }, trigger: false };
}

export function runOne(difficulty, stageIndex, seed = 1, maxSec = 300, opt = {}) {
  const g = createGame3D({ difficulty, stageIndex, score: makeScore(), seed });
  const lives0 = g.lives; let tick = 0;
  while (tick < maxSec / RULES.tick && !['clear', 'over', 'done'].includes(g.phase)) {
    const pl = g.phase === 'play' ? plan3d(g, tick, opt) : { move: [0, 0], aim: null, trigger: false };
    step3d(g, { ...pl, step: null, locomoting: false, body: null }); tick++;
  }
  return { clear: g.phase === 'clear', sec: Math.round(tick * RULES.tick), livesLost: lives0 - g.lives + (g.phase === 'over' ? 1 : 0), g };
}

export function runThrough3d(difficulty, seed = 1, maxSec = 300 * 6) {
  const g = createGame3D({ difficulty, stageIndex: 0, score: makeScore(), seed });
  let tick = 0, stageT = 0; const perStage = [];
  while (tick < maxSec / RULES.tick) {
    if (g.phase === 'clear') { perStage.push(Math.round(stageT * RULES.tick)); stageT = 0; if (!nextStage3D(g)) break; continue; }
    if (g.phase === 'over' || g.phase === 'done') break;
    const pl = g.phase === 'play' ? plan3d(g, tick) : { move: [0, 0], aim: null, trigger: false };
    step3d(g, { ...pl, step: null, locomoting: false, body: null }); tick++; stageT++;
  }
  return { done: g.phase === 'done', stageReached: g.stageIndex + 1, lives: g.lives, score: g.score.score, perStageSec: perStage, simSec: Math.round(tick * RULES.tick) };
}

// 反応の遅れつき 1 面（2D の curveOne と同じ考え方）: 判断は react 秒ごとにしか更新せず、敵に気づくのも react 秒遅れる。
// 試行ごとに判断の時機をずらし、ときどき 1〜6 tick 迷う。ミスの平均（クリアできなければ +3）を返す
export function curveOne3d(diff, st, react, trials, maxSec = 300) {
  const K = Math.max(1, Math.round(react / RULES.tick)); let sum = 0;
  for (let t = 0; t < trials; t++) {
    const g = createGame3D({ difficulty: diff, stageIndex: st, score: makeScore(), seed: 300 + t * 31 });
    const lives0 = g.lives; let tick = 0, wait = 0, pl = { move: [0, 0], aim: null, trigger: false };
    let rs = 977 + t * 7919; const rnd = () => (rs = (rs * 1103515245 + 12345) >>> 0) / 4294967296;
    while (tick < maxSec / RULES.tick && !['clear', 'over', 'done'].includes(g.phase)) {
      if (g.phase !== 'play') pl = { move: [0, 0], aim: null, trigger: false };
      else if (wait > 0) wait--;
      else if ((tick + t) % K === 0) { pl = plan3d(g, tick, { react: react * 2 }); if (rnd() < 0.04) wait = 1 + ((rnd() * 6) | 0); } // 気づくまでの遅れは判断の間隔の 2 倍
      // 押し続けの点滅は毎 tick 進める（判断を保持していても引き金の押し直しは手が覚えている）
      const trig = pl.trigger && (g.pump.state !== 'idle' || tick % 10 < 5);
      step3d(g, { ...pl, trigger: trig, step: null, locomoting: false, body: null }); tick++;
    }
    sum += lives0 - g.lives + (g.phase === 'over' ? 1 : 0) + (g.phase === 'clear' ? 0 : 3);
  }
  return +(sum / trials).toFixed(1);
}

const isMain = process.argv[1]?.endsWith('bot3d.js');
if (isMain && process.argv[2] === 'why') {
  // ミスの場面: node tools/bot3d.js why <面 1-6> [難易度=hard] [反応の遅れ秒=1.0]。見通しが通る敵か、土越しかを書く（理不尽なミスがないかを見る）
  const st = (+process.argv[3] || 1) - 1, diff = process.argv[4] || 'hard', react = +(process.argv[5] ?? 1.0);
  const g = createGame3D({ difficulty: diff, stageIndex: st, score: makeScore(), seed: 100 }); let tick = 0; const cl = (v) => (v / C).toFixed(1);
  while (tick < 300 / RULES.tick && !['clear', 'over'].includes(g.phase)) {
    const pl = g.phase === 'play' ? plan3d(g, tick, { react }) : { move: [0, 0], aim: null, trigger: false };
    step3d(g, { ...pl, step: null, locomoting: false, body: null }); tick++;
    for (const e of g.events) if (e.type === 'miss') { const P = g.player; console.log((tick * RULES.tick).toFixed(1) + 's', e.cause, '主人公', cl(P.x), cl(P.z), '敵', g.enemies.filter((x) => x.alive).map((x) => `${x.type[0]}:${x.state}@${cl(x.x)},${cl(x.z)}` + (Math.hypot(x.x - P.x, x.z - P.z) < 4 ? (lineClear(g, P.x, P.z, x.x, x.z) ? '(見通し)' : '(土越し)') : '')).join(' ')); }
  }
  console.log('結果', g.phase);
} else if (isMain && process.argv[2] === 'curve') {
  // 3D の難しさの曲線: node tools/bot3d.js curve [試行=4] [反応の遅れ秒=0,0.1,0.2]。谷（前の面より易しい）と崖（急な跳ね上がり）を探す
  const trials = +(process.argv[3] || 4), rows = [];
  for (const diff of ['easy', 'normal', 'hard']) for (const react of (process.argv[4] || '0,0.1,0.2').split(',').map(Number)) {
    const row = { diff, react };
    for (let st = 0; st < 6; st++) row['面' + (st + 1)] = curveOne3d(diff, st, react, trials);
    rows.push(row);
  }
  console.table(rows);
} else if (isMain && process.argv[2] === 'run') {
  const out = [];
  for (const diff of ['easy', 'normal', 'hard']) for (const seed of [1, 2]) { const r = runThrough3d(diff, seed); out.push({ diff, seed, ...r, perStageSec: r.perStageSec.join(',') }); }
  console.table(out);
} else if (isMain) {
  const trials = +(process.argv[2] || 3); const react = +(process.argv[3] || 0); const rows = [];
  for (const diff of ['easy', 'normal', 'hard']) for (let st = 0; st < 6; st++) {
    let clears = 0, tsum = 0, lost = 0;
    for (let t = 0; t < trials; t++) { const r = runOne(diff, st, 100 + t * 17, 300, { react }); if (r.clear) { clears++; tsum += r.sec; } lost += r.livesLost; }
    rows.push({ diff, stage: st + 1, clearRate: `${clears}/${trials}`, avgClearSec: clears ? Math.round(tsum / clears) : '-', livesLostPerTry: +(lost / trials).toFixed(1) });
  }
  console.table(rows);
}
