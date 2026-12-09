// 長く回す試験（描画なし・node tools/soak.mjs）: 全棟 × 全難易度 × 乱数の種を変えて、ゲームの中身だけを何百回も回す。
// 操作は 3 種類: (1) テスト用の自動登り (2) でたらめな操作（上下左右・斜めをランダムな長さで出す。人の変な操作の代わり） (3) 自動登りにでたらめな操作を混ぜる。
// 調べること: 得点が減らない・最高到達点が下がらない・残機がマイナスにならない・例外・数でない値（NaN）・建物の外へ出る・知らない状態・自動登りが 60 秒進まない（引っかかり）・1 回の処理の遅さ。
// 環境変数: SEEDS（種の数・既定 12）, LIMIT（1 回の上限秒・既定 420）
const root = new URL('../src/core/', import.meta.url).href;
const { Game } = await import(root + 'game.js');
const { classicBot } = await import(root + 'bot.js');
const { BUILDINGS, DIFFICULTY } = await import(root + 'config.js').then(async (c) => ({ DIFFICULTY: c.DIFFICULTY, BUILDINGS: (await import(root + 'stages.js')).BUILDINGS }));
const SEEDS = +(process.env.SEEDS || 12), LIMIT = +(process.env.LIMIT || 420), TICK = 1 / 60;
const STATES = new Set(['play', 'grace', 'fall', 'respawn', 'mantle', 'clear', 'over', 'ready', 'intro']);
function rng(seed) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
function monkey(seed) { const r = rng(seed); const st = { L: null, R: null, tL: 0, tR: 0 };
  const pick = () => { const v = r(); if (v < 0.25) return null; const a = r() * Math.PI * 2; return { x: Math.round(Math.cos(a) * 2) / 2, y: Math.round(Math.sin(a) * 2) / 2 + (r() < 0.5 ? 0.5 : 0) }; };
  return () => { for (const h of ['L', 'R']) { st['t' + h] -= TICK; if (st['t' + h] <= 0) { st[h] = pick(); st['t' + h] = 0.05 + r() * 0.6; } } return { L: st.L, R: st.R }; }; }
const fin = (v) => Number.isFinite(v);
const out = { runs: 0, ticks: 0, clear: 0, over: 0, timeout: 0, problems: [], slowestMs: 0, byBot: {} };
for (let bi = 0; bi < BUILDINGS.length; bi++) for (const diff of Object.keys(DIFFICULTY)) for (const botKind of ['auto', 'monkey', 'mixed']) for (let seed = 1; seed <= SEEDS; seed++) {
  const key = `${BUILDINGS[bi].id}/${diff}/${botKind}/${seed}`; let g;
  try { g = new Game({ stageId: BUILDINGS[bi].id, difficulty: diff, seed: seed * 7919 + bi }); } catch (e) { out.problems.push(key + ' 作成で例外: ' + e.message); continue; }
  const bot = botKind === 'auto' ? classicBot(g) : botKind === 'monkey' ? monkey(seed * 31 + bi) : (() => { /* 自動登りの途中に、でたらめな操作を 0.3〜2 秒ずつ混ぜる（高い所での落下・つかみ直し・やり直しを通す） */
    const a = classicBot(g), m = monkey(seed * 131 + bi), r = rng(seed * 977 + bi); let mode = 'a', t = 2; return () => { t -= TICK; if (t <= 0) { mode = mode === 'a' ? 'm' : 'a'; t = mode === 'a' ? 1 + r() * 5 : 0.3 + r() * 1.7; } return mode === 'a' ? a() : m(); }; })();
  let lastScore = g.run.score, lastMax = 0; let bestY = -1, bestT = 0, n = 0; const hw = g.b.halfW;
  const B = out.byBot[botKind] ||= { runs: 0, clear: 0, over: 0, timeout: 0, maxM: 0 }; out.runs++; B.runs++;
  try {
    while (g.time < LIMIT) { const t0 = performance.now(); g.step({ classic: bot() }); const evs = g.takeEvents(); const ms = performance.now() - t0; if (ms > out.slowestMs) out.slowestMs = +ms.toFixed(2); n++;
      if (botKind === 'auto') g.run.lives = 9;
      const c = g.climber, b = c.body;
      if (!fin(b.x) || !fin(b.y) || !fin(c.hands.L.x) || !fin(c.hands.L.y) || !fin(c.hands.R.x) || !fin(c.hands.R.y)) { out.problems.push(`${key} t=${g.time.toFixed(1)} 数でない位置`); break; }
      if (Math.abs(b.x) > hw + 1.2 || b.y < -1.5 || b.y > g.top + 4) { out.problems.push(`${key} t=${g.time.toFixed(1)} 建物の外 (${b.x.toFixed(2)}, ${b.y.toFixed(2)}) state=${g.state}`); break; }
      if (g.run.score < lastScore) out.problems.push(`${key} t=${g.time.toFixed(1)} 得点が減った ${lastScore}→${g.run.score}`); lastScore = g.run.score;
      if ((g.maxMeters || 0) < lastMax) out.problems.push(`${key} t=${g.time.toFixed(1)} 最高到達点が下がった`); lastMax = g.maxMeters || 0;
      if (g.run.lives < 0) out.problems.push(`${key} t=${g.time.toFixed(1)} 残機がマイナス`);
      if (!STATES.has(g.state)) { out.problems.push(`${key} 知らない状態 ${g.state}`); STATES.add(g.state); }
      for (const e of evs) if (!e || !e.type) { out.problems.push(`${key} 種類のない出来事`); break; }
      if (evs.some((e) => e.type === 'respawn')) { bestY = b.y; bestT = g.time; } /* 落ちてやり直したら数え直す（挑戦はビルの最初から） */
      if (b.y > bestY + 0.1) { bestY = b.y; bestT = g.time; }
      if (botKind === 'auto' && g.state === 'play' && g.time - bestT > 60) { out.problems.push(`${key} t=${g.time.toFixed(1)} 自動登りが 60 秒進まない (${b.x.toFixed(2)}, ${b.y.toFixed(2)})`); break; }
      if (g.state === 'clear' || g.state === 'over') break; }
  } catch (e) { out.problems.push(`${key} t=${g.time.toFixed(1)} 例外: ${e.stack.split('\n').slice(0, 2).join(' ')}`); }
  out.ticks += n; B.maxM = Math.max(B.maxM, g.maxMeters || 0);
  if (g.state === 'clear') { out.clear++; B.clear++; } else if (g.state === 'over') { out.over++; B.over++; } else { out.timeout++; B.timeout++; }
}
console.log(`回した回数 ${out.runs}・ゲーム内の時間 ${(out.ticks / 60 / 60).toFixed(1)} 分・クリア ${out.clear}・ゲームオーバー ${out.over}・時間切れ ${out.timeout}・1 回の処理の最大 ${out.slowestMs}ms`);
for (const [k, v] of Object.entries(out.byBot)) console.log(`  ${k}: ${JSON.stringify(v)}`);
console.log(`見つかった問題 ${out.problems.length} 件`); for (const p of out.problems.slice(0, 40)) console.log('  - ' + p);
process.exitCode = out.problems.length ? 1 : 0;
