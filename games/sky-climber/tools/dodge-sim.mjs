// 障害の公平さを数える（描画なし・node tools/dodge-sim.mjs）: ゲームの中身だけを回し、(A) よけずに登り続ける操作 と (B) 予告を見て動く操作（気づくまで 0.3 秒おくれる。落下物は遠ざかる側へ、カモメは画面の案内どおり上か下へ、ゴンドラ・鉄骨は通り抜ける時間ぶん先を読んで待つ、ネオンは列の外へ）で、各棟 × 難易度 × 乱数 8 通りを登らせて命中・落下・クリア数を比べる。環境変数: ST=b3,b4 POL=careful DOWN_T=0.2 LAG=0.3
const root = new URL('../src/core/', import.meta.url).href;
const { Game } = await import(root + 'game.js'); { const { HZ } = await import(root + 'hazards.js'); if (process.env.BIRD_LO) HZ.birdY = [+process.env.BIRD_LO, +process.env.BIRD_HI]; } const { classicBot } = await import(root + 'bot.js');
const MARG = +(process.env.MARG ?? 0.3), SPD = +(process.env.SPD ?? 0.65); const DOWN_T = +(process.env.DOWN_T ?? 0.2); const LAG = +(process.env.LAG || 0.3);
const stats = { down: 0, downNone: 0 }; const last = { why: '' }; const zoneHits = {}; const adv = new Map(), advN = { stay: 0, down: 0, up: 0 }, birdHits = {}; const dropHits = {};
function careful(g) { let alt = 'L', hold = 0, settle = 0; const seen = new Map();
  return (dt) => { const c = g.climber, b = c.body, hz = g.hz, L = c.hands.L, R = c.hands.R, input = { L: null, R: null };
    /* 予告は、出てから LAG 秒たって初めて「気づく」 */
    for (const it of hz.items) if (!seen.has('i' + it.id)) seen.set('i' + it.id, g.time); for (const bd of hz.birds) if (!seen.has('b' + bd.id)) seen.set('b' + bd.id, g.time);
    hz.win.forEach((w, i) => { if (w.state === 'closing') { if (!seen.has('w' + i)) seen.set('w' + i, g.time); } else seen.delete('w' + i); });
    const aware = (k) => seen.has(k) && g.time - seen.get(k) >= LAG;
    /* 両手が離れた（つかみ直しの猶予中）: 近い手がかりへすぐ手を出す。人なら反射で押す場面 */
    if (g.state === 'grace' && !L.reach && !R.reach) { for (const hand of ['L', 'R']) for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0], [0.5, 1], [-0.5, 1]]) if (c.findTarget(hand, dx, dy)) { input[hand] = { x: dx, y: dy }; return input; } }
    if (g.state !== 'play' || L.reach || R.reach) return input;
    const t0 = c.bodyTarget(); if (t0 && Math.hypot(t0.x - b.x, t0.y - b.y) > 0.08 && ++settle < 60) return input; settle = 0;
    if (hold > 0) { hold -= dt; return input; }
    const s = L.hold == null ? 'L' : R.hold == null ? 'R' : (Math.abs(L.y - R.y) < 0.05 ? (alt = alt === 'L' ? 'R' : 'L') : (L.y < R.y ? 'L' : 'R'));
    const drop = (x) => hz.items.find((it) => aware('i' + it.id) && (it.phase === 'warn' || it.phase === 'fall') && Math.abs(it.x - x) < 0.84 && it.y > b.y - 0.8);
    const ok = (dx, dy) => { const t = c.findTarget(s, dx, dy); if (!t) return null; if (t.win >= 0) { const w = hz.win[t.win]; if (w.state === 'closed' || (w.state === 'closing' && aware('w' + t.win))) return null; }
      for (const z of hz.zones) { if (z.kind === 'neon') { if (z.state !== 'idle' && Math.abs(t.x - z.x) < z.w / 2 + 0.3 && t.y > z.y0 - 0.3 && t.y < z.y1 + 0.95) return null; continue; }
        /* ゴンドラ・鉄骨: 帯の下で待ち、通り抜ける時間ぶん先まで自分の列に来ないと読めたら入る。もう帯の中にいるなら止まらず抜ける */
        const inside = b.y + 0.15 > z.y0 - 0.05 && b.y - 0.7 < z.y1 + 0.1; if (inside) continue;
        if (!(t.y > z.y0 - 0.3 && b.y - 0.7 < z.y1)) continue;
        const need = (z.y1 + 0.85 - b.y) / SPD + 0.4; if (!zoneClear(z, (t.x + b.x) / 2, need)) return null; }
      return t; };
    const zoneClear = (z, px, T) => { let x = z.x, dir = z.dir, wait = z.wait; const lim = g.b.halfW - z.w / 2;
      for (let tt = 0; tt <= T; tt += 0.1) { if (z.kind === 'crane') x = z.amp * Math.sin((hz.t + tt) * 2 * Math.PI / z.period + z.phase);
        else if (tt > 0) { if (wait > 0) wait -= 0.1; else { x += dir * z.speed * 0.1; if (Math.abs(x) > lim) { x = Math.sign(x) * lim; dir *= -1; wait = 2.0; } } }
        if (Math.abs(px - x) < z.w / 2 + MARG) return false; } return true; };
    /* ネオン: 予告が出たとき帯電する列の中にいたら、外へ出る */
    { const nz = hz.zones.find((z) => z.kind === 'neon' && z.state !== 'idle' && Math.abs(b.x - z.x) < z.w / 2 + 0.3 && b.y + 0.6 > z.y0 && b.y - 0.7 < z.y1);
      if (nz) { const away = b.x >= nz.x ? 1 : -1; for (const hand of [away > 0 ? 'R' : 'L', away > 0 ? 'L' : 'R']) for (const dy of [0.3, 1, -0.6]) { const t = c.findTarget(hand, away, dy); if (t && (t.x - c.hands[hand].x) * away > 0.15) { input[hand] = { x: away, y: dy }; return input; } } } }
    const mine = drop(b.x); last.why = 'climb';
    if (mine) { last.why = 'sidestep-none'; const away = b.x >= mine.x ? 1 : -1; /* 1 手で抜け切れなくても、落下物から遠ざかる側へ続けて動く（どちらの手でもよい。真横 → 斜め上 → 斜め下の順に探す） */
      for (const hand of [away > 0 ? 'R' : 'L', away > 0 ? 'L' : 'R']) for (const dy of [0.3, 1, -0.6]) { const t = c.findTarget(hand, away, dy); if (t && (t.x - c.hands[hand].x) * away > 0.15 && !(t.win >= 0 && hz.win[t.win].state !== 'open')) { input[hand] = { x: away, y: dy }; last.why = 'sidestep'; return input; } }
      return input; }
    /* カモメ: 画面の案内（そのまま／下へ／上へ）と同じ式で判断し、そのとおりに動く */
    const inZone = hz.zones.some((z) => z.kind !== 'neon' && b.y + 0.75 > z.y0 && b.y - 0.7 < z.y1 + 0.1);
    if (!inZone) { const top = Math.max(L.y, R.y), by = b.y; for (const bd of hz.birds) { if (!aware('b' + bd.id)) continue; if (bd.phase !== 'warn' && (bd.x - b.x) * bd.dir > 0.6) continue;
        const safe = (bd.y - top > 0.62 && bd.y - (by + 0.15) > 0.7) || (by - 0.7) - bd.y > 0.7, down = bd.y - by > DOWN_T && !c.grounded();
        if (!adv.has(bd.id)) { adv.set(bd.id, (safe ? 'stay' : down ? 'down' : 'up') + ':' + (Math.round((bd.y - by) * 4) / 4)); advN[safe ? 'stay' : down ? 'down' : 'up']++; }
        if (safe) return input;
        if (down) { const hi = L.hold == null ? 'L' : R.hold == null ? 'R' : (L.y > R.y ? 'L' : 'R'); for (const dx of [0, 0.5, -0.5]) { if (c.findTarget(hi, dx, -1)) { input[hi] = { x: dx, y: -1 }; stats.down++; return input; } } stats.downNone++; return input; }
        break; } }
    for (const [dx, dy] of [[0, 1], [0.5, 1], [-0.5, 1], [1, 0.3], [-1, 0.3]]) { const t = ok(dx, dy); if (t && !drop((t.x + b.x) / 2)) { input[s] = { x: dx, y: dy }; hold = 0.12; return input; } }
    return input; }; }
const out = [];
for (const stage of (process.env.ST || 'b1,b2,b3,b4').split(',')) for (const diff of ['beginner', 'standard']) for (const pol of (process.env.POL || 'naive,careful').split(',')) {
  const acc = { stage, diff, pol, runs: 0, clear: 0, hits: 0, falls: 0, time: 0, kinds: {}, sp: { bird: 0, drop: 0 } };
  for (let seed = 1; seed <= +(process.env.N || 8); seed++) { adv.clear(); const g = new Game({ stageId: stage, difficulty: diff, seed: seed * 101 }); g.run.lives = 99; const bot = pol === 'naive' ? classicBot(g) : careful(g); const cb = pol === 'naive' ? () => bot() : () => bot(1 / 60);
    for (let i = 0; i < 60 * 900 && g.state !== 'clear' && g.state !== 'over'; i++) { g.step({ classic: cb() }); for (const e of g.hz.events) { if (e.type === 'birdWarn') acc.sp.bird++; if (e.type === 'dropWarn') acc.sp.drop++; } for (const e of g.takeEvents()) { if (e.type === 'hit') { acc.kinds[e.kind] = (acc.kinds[e.kind] || 0) + 1; if ((e.kind === 'crane' || e.kind === 'gondola') && pol === 'careful') { const k = e.kind + ':' + e.target + ':' + last.why; zoneHits[k] = (zoneHits[k] || 0) + 1; } if (e.kind === 'bird' && pol === 'careful') { const nb = g.hz.birds.slice().sort((p, q) => Math.abs((p.by ?? p.y) - e.y) - Math.abs((q.by ?? q.y) - e.y))[0]; const k = ((nb && adv.get(nb.id)) || 'unaware') + ':' + (e.target === 'body' ? 'body' : 'hand'); birdHits[k] = (birdHits[k] || 0) + 1; } if (e.kind === 'drop' && pol === 'careful') { const k = last.why + ':' + (e.target === 'body' ? 'body' : 'hand') + ':' + (g.climber.hands.L.reach || g.climber.hands.R.reach ? 'moving' : 'still'); dropHits[k] = (dropHits[k] || 0) + 1; } } } }
    acc.runs++; (acc.per = acc.per || []).push(g.falls ? 'F' : g.hits); if (g.state === 'clear') acc.clear++; acc.hits += g.hits; acc.falls += g.falls; acc.time += g.time; }
  out.push({ stage, diff, pol, per: acc.per.join(' '), clear: acc.clear + '/' + acc.runs, hits: +(acc.hits / acc.runs).toFixed(1), falls: +(acc.falls / acc.runs).toFixed(1), time: Math.round(acc.time / acc.runs), kinds: acc.kinds, birdRate: acc.sp.bird ? Math.round(100 * (acc.kinds.bird || 0) / acc.sp.bird) + '% of ' + acc.sp.bird : '-', dropRate: acc.sp.drop ? Math.round(100 * (acc.kinds.drop || 0) / acc.sp.drop) + '% of ' + acc.sp.drop : '-' });
}
for (const r of out) console.log(JSON.stringify(r)); console.log(JSON.stringify(stats), JSON.stringify(dropHits)); console.log(JSON.stringify(zoneHits)); console.log(JSON.stringify(advN), JSON.stringify(Object.fromEntries(Object.entries(birdHits).sort())));
