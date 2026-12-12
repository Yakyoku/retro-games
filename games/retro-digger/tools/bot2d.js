// 2D の難易度の目安を測る自動プレイヤー（ルールの層で動く。描画なし）。
// 使い方: node tools/bot2d.js [試行回数=3]　／　ミスの場面: node tools/bot2d.js why 4 hard　／　通しプレイ（全滅キーなしで 1→6 面）: node tools/bot2d.js run
// 作戦: 近い敵へ（通路は 1、土は 3 の重みで）最短経路で進み、同じ行・列で 3 セル以内に並んで間に土がなければポンプを連打。
// 火炎型が溜めて同じ行にいれば縦に逃げる。膨らませている間に別の敵が近づいたら退く（挟み撃ち対策）。縦の通路の真上の岩は、通路に敵がいれば下を掘って落とす。1 面 240 秒まで。
import { createGame2D, step, edgeOpen, nextStage } from '../shared/game2d.js';
import { RULES } from '../shared/config.js';
import { makeScore, rockOpportunity, lureOpportunity } from '../shared/rules.js';

const DV = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
export function plan(g, opt = {}) {
  const b = g.board, P = g.player, pc = Math.round(P.x), pr = Math.round(P.y);
  const alive = g.enemies.filter((e) => e.alive && e.state !== 'ghost' && e.state !== 'ghostWarn');
  // 炎を避ける
  for (const e of g.enemies) if (e.alive && (e.state === 'charge' || e.state === 'breath') && Math.abs(e.y - P.y) < 0.6 && Math.abs(e.x - P.x) < 5) {
    return { dir: pr > 1 && edgeOpen(b, pc, pr, pc, pr - 1) ? 'up' : 'down', pump: false };
  }
  // 挟み撃ちを避ける（12/8 追加）: ポンプで膨らませている最中に、別の敵が歩いて 1.6 セル以内に来たら、
  // ポンプを離して、どの歩く敵からもいちばん遠くなる開いた方向へ退く（人なら後ろを見て逃げる場面）
  if (g.pump && g.pump.state === 'attached') { // ポンプがつながっている（実際に膨らませている）ときだけ
    const walkers = alive.filter((e) => e.state === 'walk' && !(e.inf && e.inf.stage > 0));
    const near = walkers.filter((e) => Math.hypot(e.x - P.x, e.y - P.y) < 1.6);
    if (near.length) {
      let best = null, bestD = -1;
      for (const [d, [dx, dy]] of Object.entries(DV)) {
        const c = pc + dx, r = pr + dy;
        if (r < 1 || !edgeOpen(b, pc, pr, c, r)) continue;
        if (g.enemies.some((e) => e.alive && Math.round(e.x) === c && Math.round(e.y) === r)) continue;
        const md = Math.min(...g.enemies.filter((e) => e.alive).map((e) => Math.hypot(e.x - c, e.y - r)));
        if (md > bestD) { bestD = md; best = d; }
      }
      if (best && bestD > Math.min(...near.map((e) => Math.hypot(e.x - P.x, e.y - P.y)))) return { dir: best, pump: false };
    }
  }
  // 12/12（自走 187 回目）: humanRocks のときは岩の好機をポンプより先に見る（並んだ敵を膨らませている間に好機が過ぎていたため）
  if ((opt.humanRocks || opt.lure) && alive.length) { const hp = rockPlan(g, alive, { humanRocks: opt.humanRocks, lure: opt.lure, only: true }); if (hp) return hp; }
  // 並んでいればポンプ
  for (const e of alive) {
    const ec = Math.round(e.x), er = Math.round(e.y);
    for (const [d, [dx, dy]] of Object.entries(DV)) {
      for (let k = 1; k <= 3; k++) {
        const c = pc + dx * k, r = pr + dy * k;
        if (!edgeOpen(b, c - dx, r - dy, c, r)) break;
        if (c === ec && r === er) return { dir: P.face === d ? null : d, pump: P.face === d, face: d };
      }
    }
  }
  if (!alive.length) return { dir: null, pump: false };
  const rp = opt.rocks === false ? null : rockPlan(g, alive, opt); if (rp) return rp;
  // 人のように「待ち伏せ」: 歩いて近づいてくる敵が斜め近くにいる（まだ並んでいない）なら、突っ込まずに止まって並ぶのを待つ
  for (const e of alive) {
    if (e.state !== 'walk') continue;
    const dx = e.x - P.x, dy = e.y - P.y, d = Math.hypot(dx, dy);
    // 真上・真横から土ごと近づきすぎた（まだ通路がつながらずポンプが届かない）なら、一歩下がって通路に出てくるのを待つ
    if (d < 1.25 && !edgeOpen(b, pc, pr, Math.round(e.x), Math.round(e.y)) && !(Math.round(e.x) === pc && Math.round(e.y) === pr)) {
      const away = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'left' : 'right') : (dy > 0 ? 'up' : 'down');
      const [ax, ay] = DV[away];
      if (edgeOpen(b, pc, pr, pc + ax, pr + ay)) return { dir: away, pump: false };
    }
    if (d < 2.2 && Math.abs(dx) > 0.4 && Math.abs(dy) > 0.4) {
      const face = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up');
      return { dir: null, pump: false, face };
    }
  }
  // 近い敵への最短経路（土は重み 3）
  const r0 = route(g, alive.map((e) => [Math.round(e.x), Math.round(e.y)]));
  if (r0) return { dir: r0.dir, pump: false };
  return { dir: null, pump: false };
}

// 最短経路（通路 1・土 3）。goals = [[c, r], ...]。最初の一歩と経路の長さを返す
function route(g, goals) {
  const b = g.board, P = g.player, pc = Math.round(P.x), pr = Math.round(P.y);
  const N = b.rows * b.cols, dist = new Float32Array(N).fill(1e9), prev = new Int32Array(N).fill(-1), seen = new Uint8Array(N);
  const id = (c, r) => r * b.cols + c; dist[id(pc, pr)] = 0;
  const goal = new Set(goals.map(([c, r]) => id(c, r)));
  if (goal.has(id(pc, pr))) return null;
  for (let it = 0; it < N; it++) {
    let u = -1, best = 1e9; for (let i = 0; i < N; i++) if (!seen[i] && dist[i] < best) { best = dist[i]; u = i; }
    if (u < 0) break; seen[u] = 1;
    if (goal.has(u)) { let v = u; while (prev[v] !== id(pc, pr) && prev[v] >= 0) v = prev[v]; const vc = v % b.cols, vr = (v / b.cols) | 0; return { dir: vc > pc ? 'right' : vc < pc ? 'left' : vr > pr ? 'down' : 'up', cost: dist[u] }; }
    const uc = u % b.cols, ur = (u / b.cols) | 0;
    for (const [dx, dy] of Object.values(DV)) {
      const c = uc + dx, r = ur + dy; if (c < 0 || r < 1 || c >= b.cols || r >= b.rows) continue;
      if (g.rocks.some((k) => k.state !== 'gone' && k.c === c && Math.round(k.y) === r)) continue;
      if (b.hard && b.hard[id(c, r)]) continue; // 黒い岩盤は掘れない
      if (g.rocks.some((k) => k.state === 'loose' && k.c === c && r > k.r)) continue; // 揺れている岩の下の列には入らない
      const w = edgeOpen(b, uc, ur, c, r) ? 1 : 3; const v = id(c, r);
      if (dist[u] + w < dist[v]) { dist[v] = dist[u] + w; prev[v] = u; }
    }
  }
  return null;
}

// 岩を使う: 真下が土・その下が縦の通路になっている岩で、その通路に敵がいれば、岩の真下の土を掘りに行き、掘れたら横へ退く
function rockPlan(g, alive, opt = {}) {
  const b = g.board, P = g.player, pc = Math.round(P.x), pr = Math.round(P.y);
  const open = (c, r) => r < b.rows && b.open[r * b.cols + c];
  // 岩の真下にいる（掘り終えた）なら横へ。土でも掘って退く
  for (const k of g.rocks) {
    if (k.state !== 'held' && k.state !== 'loose') continue;
    if (pc === k.c && pr === k.r + 1) {
      for (const d of ['left', 'right']) { const c = pc + DV[d][0]; if (c >= 0 && c < b.cols && !(b.hard && b.hard[pr * b.cols + c]) && !g.rocks.some((o) => o.state !== 'gone' && o.c === c && Math.round(o.y) === pr)) return { dir: d, pump: false }; }
    }
  }
  const goals = [];
  if (!opt.only) for (const k of g.rocks) {
    if (k.state !== 'held' || open(k.c, k.r + 1) || !open(k.c, k.r + 2)) continue;
    let bottom = k.r + 2; while (open(k.c, bottom + 1)) bottom++;
    if (alive.some((e) => Math.abs(e.x - k.c) < 0.45 && e.y > k.r + 1.5 && e.y < bottom + 0.5)) goals.push([k.c, k.r + 1]);
  }
  // 12/12（自走 187 回目）: 人のような岩の使い方。横の通路など、岩の下の土 1〜2 段の先の「落ちる道」に敵が歩いて入ったら、
  // 岩のすぐ下のセルを掘りに行く（近ければ。遠い岩は間に合わない）。岩の下に着いたら上の「真下にいるなら横へ」で退く
  if (opt.humanRocks) for (const k of g.rocks) if (rockOpportunity((c, r2) => open(c, r2), b.rows, k, alive)) goals.push([k.c, k.r + 1]);
  // 自走 187 回目（観点の切り替え）: 横切る敵は 0.8 秒の揺れの間に通り過ぎる（敵 2.6 セル/秒）。人は「追ってくる敵を岩の下へ誘う」。
  // 追ってくる敵が 4 セル以内にいたら、下が土の岩の真下を掘りに行き、着いたら横へ退いて、ついてきた敵の上に落とす
  if (opt.lure) for (const k of g.rocks) if (lureOpportunity(open, k, P, alive)) goals.push([k.c, k.r + 1]);
  if (!goals.length) return null;
  const r = route(g, goals);
  return r && r.cost <= 12 ? { dir: r.dir, pump: false } : null;
}

// 通しプレイ: 1 面から残機を引き継いで進む。全面クリア（done）かゲームオーバーで終わる。描画もデバッグキーも使わない
export function runThrough(difficulty, seed = 1, maxSec = 240 * 6) {
  const g = createGame2D({ difficulty, stageIndex: 0, score: makeScore(), seed });
  let tick = 0, pumpT = 0; const perStage = [];
  let stageT = 0;
  while (tick < maxSec / RULES.tick) {
    if (g.phase === 'clear') { perStage.push(Math.round(stageT * RULES.tick)); stageT = 0; if (!nextStage(g)) break; continue; }
    if (g.phase === 'over' || g.phase === 'overShown' || g.phase === 'done') break;
    const pl = g.phase === 'play' ? plan(g) : { dir: null, pump: false };
    pumpT++; step(g, { dir: pl.dir, pump: pl.pump && pumpT % 12 < 6 }); tick++; stageT++;
    if (g.events) g.events.length = 0;
  }
  return { done: g.phase === 'done', stageReached: g.stageIndex + 1, lives: g.lives, score: g.score.score, perStageSec: perStage, simSec: Math.round(tick * RULES.tick) };
}

// 反応の遅れつき 1 面: 判断は react 秒ごとにしか更新しない（その間は前の入力のまま）。ミスの平均（クリアできなければ +3）を返す
export function curveOne(diff, st, react, trials) {
  const K = Math.max(1, Math.round(react / RULES.tick)); let sum = 0;
  for (let t = 0; t < trials; t++) {
    const g = createGame2D({ difficulty: diff, stageIndex: st, score: makeScore(), seed: 300 + t * 31 });
    const lives0 = g.lives; let tick = 0, pumpT = 0, pl = { dir: null, pump: false };
    // 試行ごとに判断の時機をずらし、ときどき 1〜6 tick 迷う（12/8: 種を変えても全試行が同じ展開になり、平均が実は 1 回分だった）
    let rs = 977 + t * 7919; const rnd = () => (rs = (rs * 1103515245 + 12345) >>> 0) / 4294967296; let wait = 0;
    while (tick < 240 / RULES.tick && !['clear', 'over', 'overShown'].includes(g.phase)) {
      if (g.phase !== 'play') pl = { dir: null, pump: false };
      else if (wait > 0) wait--;
      else if ((tick + t) % K === 0) { pl = plan(g); if (rnd() < 0.04) wait = 1 + ((rnd() * 6) | 0); }
      pumpT++; step(g, { dir: pl.dir, pump: pl.pump && pumpT % 12 < 6 }); tick++;
    }
    sum += lives0 - g.lives + (g.phase === 'over' || g.phase === 'overShown' ? 1 : 0) + (g.phase === 'clear' ? 0 : 3);
  }
  return +(sum / trials).toFixed(1);
}

const isMain = import.meta.url === 'file://' + process.argv[1] || process.argv[1]?.endsWith('bot2d.js');
if (isMain && process.argv[2] === 'why') {
  // ミスの場面を書き出す: node tools/bot2d.js why <面 1-6> [easy|normal|hard]（理不尽なミスがないかを見る）
  const st = (+process.argv[3] || 1) - 1, diff = process.argv[4] || 'hard';
  for (const t of [0, 1, 2]) {
    const g = createGame2D({ difficulty: diff, stageIndex: st, score: makeScore(), seed: 100 + t * 17 });
    let tick = 0, pumpT = 0;
    while (tick < 240 / RULES.tick && !['clear', 'over', 'overShown'].includes(g.phase)) {
      const pl = g.phase === 'play' ? plan(g) : { dir: null, pump: false };
      pumpT++; step(g, { dir: pl.dir, pump: pl.pump && pumpT % 12 < 6 }); tick++;
      for (const e of g.events || []) if (['miss', 'rock-crush', 'rock-shake'].includes(e.type)) console.log(`試行${t}`, (tick * RULES.tick).toFixed(1) + 's', e.type, e.cause || '', '主人公', g.player.x.toFixed(1), g.player.y.toFixed(1), '敵', g.enemies.filter((x) => x.alive).map((x) => `${x.type[0]}:${x.state}@${x.x.toFixed(1)},${x.y.toFixed(1)}`).join(' '));
      if (g.events) g.events.length = 0;
    }
    console.log(`試行${t}`, '結果', g.phase, '残り敵', g.enemies.filter((x) => x.alive).length);
  }
} else if (isMain && process.argv[2] === 'curve') {
  // 難しさの曲線: node tools/bot2d.js curve [試行=6]。人らしい反応の遅れ（判断を K tick ごとにしか変えない）で、面ごとのミスの数を測る。
  // 面が進むほど少しずつ難しくなるのが良い曲線。前の面よりはっきり易しい面（谷）や、急に跳ね上がる面（崖）を探す。
  const trials = +(process.argv[3] || 6), rows = [];
  for (const diff of ['easy', 'normal', 'hard']) for (const react of (process.argv[4] || '0,0.1,0.2').split(',').map(Number)) {
    const row = { diff, react };
    for (let st = 0; st < 6; st++) row['面' + (st + 1)] = curveOne(diff, st, react, trials);
    rows.push(row);
  }
  console.table(rows);
} else if (isMain && process.argv[2] === 'tactics') {
  // 12/12 戦術性の計測: node tools/bot2d.js tactics [試行=8] [難易度=normal]。岩を使う作戦と使わない作戦の自動プレイヤーを
  // 同じ面・同じ乱数で比べ、岩という選択肢にどれだけ得（得点・時間・ミス）があるかを面ごとに数える。差が小さい面は「選ぶ意味のない」面
  const trials = +(process.argv[3] || 8), diff = process.argv[4] || 'normal', rows = [];
  for (let st = 0; st < 6; st++) {
    const R = {};
    for (const rocks of [true, false]) { const popt = { rocks, humanRocks: rocks && process.env.HUMAN_ROCKS === '1', lure: rocks && process.env.LURE === '1' }; let sc = 0, sec = 0, miss = 0, clr = 0, crush = 0, pops = 0;
      for (let t = 0; t < trials; t++) {
        const g = createGame2D({ difficulty: diff, stageIndex: st, score: makeScore(), seed: 300 + t * 31 }); const lives0 = g.lives; let tick = 0, pumpT = 0;
        while (tick < 240 / RULES.tick && !['clear', 'over', 'overShown'].includes(g.phase)) {
          const pl = g.phase === 'play' ? plan(g, popt) : { dir: null, pump: false };
          pumpT++; step(g, { dir: pl.dir, pump: pl.pump && pumpT % 12 < 6 }); tick++;
          if (g.events) g.events.length = 0;
        }
        crush += g.enemies.filter((e) => e.rock).length; if (g.phase === 'clear') { clr++; sec += tick * RULES.tick; } sc += g.score.score; miss += lives0 - g.lives + (g.phase === 'over' ? 1 : 0);
      }
      R[rocks ? '岩あり' : '岩なし'] = { score: Math.round(sc / trials), sec: clr ? Math.round(sec / clr) : '-', miss: +(miss / trials).toFixed(2), crush: +(crush / trials).toFixed(2), pop: +(pops / trials).toFixed(2) };
    }
    rows.push({ stage: st + 1, 得点_岩あり: R.岩あり.score, 得点_岩なし: R.岩なし.score, 秒_岩あり: R.岩あり.sec, 秒_岩なし: R.岩なし.sec, ミス_岩あり: R.岩あり.miss, ミス_岩なし: R.岩なし.miss, 岩で倒す: R.岩あり.crush });
  }
  console.table(rows);
} else if (isMain && process.argv[2] === 'run') {
  const out = [];
  for (const diff of ['easy', 'normal', 'hard']) for (const seed of [1, 2, 3]) out.push({ diff, seed, ...runThrough(diff, seed) });
  console.table(out.map((r) => ({ ...r, perStageSec: r.perStageSec.join(',') })));
} else if (isMain) {
const trials = +(process.argv[2] || 3);
  const rows = [];
  for (const diff of ['easy', 'normal', 'hard']) {
    for (let st = 0; st < 6; st++) {
      let clears = 0, timeSum = 0, livesLost = 0;
      for (let t = 0; t < trials; t++) {
        const g = createGame2D({ difficulty: diff, stageIndex: st, score: makeScore(), seed: 100 + t * 17 });
        const lives0 = g.lives; let tick = 0, pumpT = 0;
        while (tick < 240 / RULES.tick && !['clear', 'over', 'overShown'].includes(g.phase)) {
          const pl = g.phase === 'play' ? plan(g) : { dir: null, pump: false };
          pumpT++; step(g, { dir: pl.dir, pump: pl.pump && pumpT % 12 < 6 }); tick++;
        }
        if (g.phase === 'clear') { clears++; timeSum += g.playT || tick * RULES.tick; }
        livesLost += lives0 - g.lives + (g.phase === 'over' ? 1 : 0);
      }
      rows.push({ diff, stage: st + 1, clearRate: `${clears}/${trials}`, avgClearSec: clears ? Math.round(timeSum / clears) : '-', livesLostPerTry: +(livesLost / trials).toFixed(1) });
    }
  }
  console.table(rows);
}
