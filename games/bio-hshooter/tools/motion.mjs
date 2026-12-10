// 「動き」の観点（2026-12-09）の計測。大画面版を headless Chromium で開き、アプリの描画ループを止めて、
// 自前のゲーム状態を step（60Hz の論理）＋ world.sync（描画側のアニメ）で 1 コマずつ進め、数値を記録する（描画はしないので速い）。
// 使い方（作品フォルダで、先にルートで build）: node tools/motion.mjs [FPS=60,120,30]  → 結果を JSON で標準出力
const pw = (await import(process.env.PW || '/opt/node-tools/node_modules/playwright/index.js')).default; const { chromium } = pw;
import fs from 'fs'; import path from 'path';
const DIST = process.env.DIST || new URL('../../../dist', import.meta.url).pathname;
const FPS = (process.env.FPS || '60,120,30').split(',').map(Number);
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/json', '.svg': 'image/svg+xml' };
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
const p = await b.newPage({ viewport: { width: 640, height: 360 } });
await p.route('http://g/**', (r) => { const u = new URL(r.request().url()); let f = path.join(DIST, decodeURIComponent(u.pathname)); if (f.endsWith('/')) f += 'index.html';
  if (!fs.existsSync(f)) return r.fulfill({ status: 404 }); r.fulfill({ body: fs.readFileSync(f), contentType: types[path.extname(f)] || 'application/octet-stream' }); });
// アプリの requestAnimationFrame を止められるようにする（止めている間は自前で world.sync を回す）
if (process.env.PUSH_KEEP) await p.addInitScript((v) => { globalThis.__PUSH_KEEP = v; }, process.env.PUSH_KEEP);
if (process.env.BAL_K) await p.addInitScript((v) => { globalThis.__BAL_K = v; }, process.env.BAL_K);
if (process.env.STEP_DEV) await p.addInitScript((v) => { globalThis.__STEP_DEV = v; }, process.env.STEP_DEV);
if (process.env.STIFF) await p.addInitScript((v) => { globalThis.__STIFF = v; }, process.env.STIFF);
if (process.env.TST) await p.addInitScript((v) => { globalThis.__TST = Number(v); }, process.env.TST);
if (process.env.JDBG) await p.addInitScript(() => { globalThis.__JDBG = 1; });
await p.addInitScript(() => { const raf = window.requestAnimationFrame.bind(window); window.__freeze = false;
  window.requestAnimationFrame = (cb) => raf((t) => { if (window.__freeze) window.requestAnimationFrame(cb); else cb(t); }); });
const errs = []; p.on('pageerror', (e) => errs.push(e.message));
await p.goto('http://g/experiments/01-bigscreen/?debug=1&inv');
await p.waitForFunction(() => window.__vb && window.__vb.world, null, { timeout: 90000 });
await p.waitForTimeout(3000);
await p.evaluate(() => { window.__freeze = true; });
await p.waitForTimeout(500);

const res = await p.evaluate(async (FPS) => {
  const gc = await import('/shared/game-core.js'); const { ENEMY } = await import('/shared/enemies.js');
  const W = window.__vb.world, DT = 1 / 60, out = {};
  const deg = (r) => r * 180 / Math.PI;
  // 自前の状態を fps で n コマ回す。each(s, frame, alpha) を毎コマ呼ぶ
  function run(s, fps, sec, inpFn, each) {
    const dt = 1 / fps; let acc = 0, f = 0;
    for (; f < sec * fps; f++) {
      acc += dt; while (acc >= DT - 1e-9) { gc.step(s, inpFn ? inpFn(s, f * dt) : {}); acc -= DT; s.events.length = 0; }
      const alpha = Math.max(0, Math.min(1, acc / DT)); W.sync(s, alpha, dt); each && each(s, f, alpha, dt);
    }
  }
  const fresh = (stage = 0, scroll = 0) => { const s = gc.createGame({ invincible: true, seed: 7 }); if (stage) gc.startStage(s, stage, 0, true); if (scroll) { s.scrollX = s.pscroll = scroll; } for (let k = 0; k < 60; k++) gc.step(s, {}); s.enemies = []; s.bullets = []; s.spawnIdx = s.stage.spawns.length; return s; };

  for (const fps of FPS) {
    const R = out[fps] = {};
    // 1) スティルターの足: 立っている足（t≥1・空中でない）の地面に対する位置の 1 コマの動き（u）と、歩幅÷1 歩の時間 と 歩く速さ（地面に対する）の比
    { const s = fresh(0, 70); s.player.x = 3; s.player.y = 12;
      const e = gc.spawnEnemy(s, { type: 'stilter', sx: 24, on: 'floor', x: 0 }); e.quiet = true; e.cd = 1e9; // 跳ばない・撃たない
      let worst = 0, slides = [], steps = [], hErr = [], downs = [], snd = [], prev = null, bodyPrev = null, dist = 0, time = 0;
      run(s, fps, 6, null, (s, f, alpha) => {
        const m = W.enemyObjs.get(e.id); if (!m || !m.legs) return;
        const scroll = s.pscroll + (s.scrollX - s.pscroll) * alpha; // 地形は盤面上で −scroll だけ動く
        const ground = m.legs.map((L) => (L.fwWorld != null ? L.fwWorld : L.fw + scroll));
        const stance = m.legs.map((L) => L.t >= 1);
        if (prev) for (let i = 0; i < 3; i++) if (stance[i] && prev.stance[i]) { const d = Math.abs(ground[i] - prev.ground[i]); slides.push(d); worst = Math.max(worst, d); }
        if (!e.air) m.legs.forEach((L, i) => { if (stance[i] && L.fwWorld != null && L.fy != null) { const err = Math.abs(m.obj.position.y + L.fy * m.obj.scale.y - gc.floorAt(s.stage, L.fwWorld)); hErr.push(err); } });
        m.legs.forEach((L, i) => { if (prev && L.t < 1 && prev.stance[i]) steps.push({ f, i, from: prev.ground[i] }); });
        if (prev) m.legs.forEach((L, i) => { if (stance[i] && !prev.stance[i]) downs.push(f); }); for (const o of W.sfxOut) if (String(o.id || o).startsWith('stilterStep')) { snd.push(f); (globalThis.__stepIds = globalThis.__stepIds || []).push(o.id + ':' + o.tr); }
        { const B = m.body && m.body.userData.bal; if (B && B.swing) { const mg = Math.min(B.com - B.lo, B.hi - B.com); (globalThis.__bal = globalThis.__bal || []).push(mg); } } // 重心の余裕（自走 161）: 脚を上げている間、体の中心と支えの端の距離
        const bx = m.obj.position.x + scroll; if (bodyPrev != null && f > fps) { dist += Math.abs(bx - bodyPrev); time += 1 / fps; } bodyPrev = bx;
        prev = { ground, stance };
      });
      { const a = (globalThis.__bal || []).sort((x, y) => x - y); R.balance = a.length ? { frames: a.length, minMarginU: +a[0].toFixed(3), p05MarginU: +a[Math.floor(a.length * 0.05)].toFixed(3), medMarginU: +a[Math.floor(a.length / 2)].toFixed(3), outside: a.filter((x) => x < 0).length } : null; globalThis.__bal = []; }
      { const c = {}; for (const k of globalThis.__stepIds || []) c[k] = (c[k] || 0) + 1; R.stepIds = c; globalThis.__stepIds = []; } // 足音の種類:移調 → 回数（自走 160）
      const n = slides.length, avg = slides.reduce((a, b) => a + b, 0) / Math.max(1, n);
      const per = steps.length / 3; // 1 本あたりの歩数
      const stepRate = steps.length / 6, speed = dist / Math.max(1e-6, time);
      R.stilterFeet = { worstSlideU: +worst.toFixed(4), avgSlideU: +avg.toFixed(4), slideOver: slides.filter((d) => d > 0.01).length /* 人の「1cm/コマ」を身長比に直すと、背の高さ約 1.7u のスティルターでは 0.01u */, frames: n,
        stepsPerSec: +stepRate.toFixed(2), groundSpeed: +speed.toFixed(2), stepSound: { touchdowns: downs.length, sounds: snd.length, offFrame: snd.filter((f) => !downs.includes(f)).length, silent: downs.filter((f) => !snd.includes(f)).length }, footHeightErrMax: hErr.length ? +Math.max(...hErr).toFixed(3) : null, footHeightErrAvg: hErr.length ? +(hErr.reduce((a, b) => a + b, 0) / hErr.length).toFixed(3) : null, footHeightOver2pct: hErr.length ? +(100 * hErr.filter((d) => d > 0.034).length / hErr.length).toFixed(2) : null /* 人の「±2cm」を身長比（1.7u）に直すと 0.034u */ };
    }
    // 2) 自機: 入力から動き出すまでの tick、傾き（ロール）の立ち上がりと戻り、行き過ぎ
    { const s = fresh(0); s.player.enter = 0; s.player.x = 10; s.player.y = 9; const pl = W.player;
      let startF = null, y0 = s.player.y, rolls = [];
      run(s, fps, 2, (s, t) => ({ y: t >= 0.5 && t < 1.0 ? 1 : 0 }), (s, f) => { if (startF == null && s.player.y !== y0) startF = f; rolls.push(+deg(pl.body.rotation.x - 0.32).toFixed(2)); });
      const on = Math.round(0.5 * fps), off = Math.round(1.0 * fps);
      const peak = Math.min(...rolls.slice(on, off)), after = rolls.slice(off);
      const t90 = rolls.slice(on).findIndex((r) => r <= peak * 0.9);
      R.player = { inputToMoveFrames: startF - on, rollPeakDeg: peak, rollRise90ms: Math.round(t90 * 1000 / fps), rollOvershootDeg: Math.max(...after), maxRollStepDeg: Math.max(...rolls.slice(1).map((r, i) => Math.abs(r - rolls[i]))) };
      // 前後の加速での機首の上下（°）: 0.5 秒目から前へ 0.5 秒押して離す
      { const s3 = fresh(0); s3.player.enter = 0; s3.player.x = 8; s3.player.y = 9; const pz = [];
        run(s3, fps, 1.6, (s, t) => ({ x: t >= 0.5 && t < 1.0 ? 1 : 0 }), () => pz.push(+deg(pl.body.rotation.z).toFixed(2)));
        const on = Math.round(0.5 * fps), off = Math.round(1.0 * fps);
        R.player.pitchAccelDeg = Math.max(...pz.slice(on, on + Math.round(0.3 * fps))); R.player.pitchBrakeDeg = Math.min(...pz.slice(off, off + Math.round(0.3 * fps))); R.player.pitchRestDeg = pz[pz.length - 1]; }
      // 自機の待機: 止まって 2 秒の浮き沈みの幅と、動き出してから浮き沈みが 0.01u 未満に収まるまでのコマ
      { const s4 = fresh(0); s4.player.enter = 0; s4.player.x = 8; s4.player.y = 9; const ys = [];
        run(s4, fps, 2.6, (s, t) => ({ y: t >= 2.0 ? 1 : 0 }), () => ys.push(pl.body.position.y));
        const still = ys.slice(Math.round(0.8 * fps), Math.round(2.0 * fps)), mv = ys.slice(Math.round(2.0 * fps));
        R.player.idleBobU = +(Math.max(...still) - Math.min(...still)).toFixed(3); R.player.idleFadeFrames = mv.findIndex((y) => Math.abs(y) < 0.01); }
      // 動き 11 番（自走 153）: 速さの段階ごとの手触り。上へ 0.45 秒押したときの傾きの最大（段階が上がるほど大きく、上限に張り付かない）と、斜めの速さ／まっすぐの速さ
      { const lv = [];
        for (let k = 0; k < 4; k++) { const s5 = fresh(0); s5.player.enter = 0; s5.player.x = 8; s5.player.y = 3; s5.player.speedLv = k; let pk = 0;
          run(s5, fps, 0.45, () => ({ y: 1 }), () => { pk = Math.max(pk, -deg(pl.body.rotation.x - 0.32)); });
          const s6 = fresh(0); s6.player.enter = 0; s6.player.x = 4; s6.player.y = 4; s6.player.speedLv = k; for (let i = 0; i < 10; i++) gc.step(s6, { x: 1, y: 1 });
          lv.push({ speed: [6.5, 8.5, 10.5, 12.5][k], rollPeakDeg: +pk.toFixed(1), diagRatio: +(Math.hypot(s6.player.vx, s6.player.vy) / [6.5, 8.5, 10.5, 12.5][k]).toFixed(3) }); }
        R.player.levels = lv; }
      // 動き 11 番（自走 176）: 描画された自機の反応（ms）と、コマの間隔がばらつくときの動きのなめらかさ。
      //  ・反応: 押した瞬間（コマの途中のどこで押しても）から、描画の自機が 0.002u 以上動いたコマの表示までの時間（16 通りの押す位相の平均・最大）
      //  ・なめらかさ: 最高速で上へ動き続ける間、コマの間隔を 0.6〜1.4 倍にばらつかせ、描画の速さ（動いた量÷間隔）の変動係数（0 ならむら無し）
      { const lat = [];
        for (let ph = 0; ph < 16; ph++) { const s7 = fresh(0); s7.player.enter = 0; s7.player.x = 8; s7.player.y = 4; const dt = 1 / fps; let acc = ph / 16 * DT, tt = 0, pressT = 0.3 + ph / 16 * dt, y0 = null, hit = null;
          for (let f = 0; f < fps; f++) { tt += dt; acc += dt; const held = tt >= pressT; while (acc >= DT - 1e-9) { gc.step(s7, held ? { y: 1 } : {}); acc -= DT; s7.events.length = 0; }
            W.sync(s7, Math.max(0, Math.min(1, acc / DT)), dt); const y = W.player.obj.position.y; if (!held) y0 = y; else if (hit == null && Math.abs(y - y0) > 0.002) hit = tt - pressT + dt; }
          lat.push(hit * 1000); }
        const s8 = fresh(0); s8.player.enter = 0; s8.player.x = 8; s8.player.y = 2; let acc = 0, py = null; const vs = []; let seed = 3;
        for (let f = 0; f < 0.9 * fps; f++) { seed = (seed * 16807) % 2147483647; const dt = (1 / fps) * (0.6 + 0.8 * (seed / 2147483647)); acc += dt;
          while (acc >= DT - 1e-9) { gc.step(s8, { y: 1 }); acc -= DT; s8.events.length = 0; } W.sync(s8, Math.max(0, Math.min(1, acc / DT)), dt);
          const y = W.player.obj.position.y; if (py != null && f > 0.25 * fps) vs.push(Math.abs(y - py) / dt); py = y; }
        const mean = vs.reduce((a, b) => a + b, 0) / vs.length, cv = Math.sqrt(vs.reduce((a, b) => a + (b - mean) ** 2, 0) / vs.length) / mean;
        R.player.renderLatencyMs = { mean: +(lat.reduce((a, b) => a + b, 0) / lat.length).toFixed(1), max: +Math.max(...lat).toFixed(1) }; R.player.jitterSpeedCV = +cv.toFixed(3); }
      // 自機の速度の立ち上がり（論理）: 押した最初の tick で最高速か
      const s2 = fresh(0); s2.player.enter = 0; s2.player.y = 9; const ys = []; for (let k = 0; k < 6; k++) { gc.step(s2, { y: 1 }); ys.push(s2.player.y); }
      R.player.speedTicks = ys.map((y, i) => +((i ? y - ys[i - 1] : y - 9) * 60).toFixed(2));
    }
    // 3) 飛ぶ敵の向き: 1 コマで 30° 以上回る（ポップ）回数と最大の回転、曲がるときの傾き（バンク）の最大
    { const r = {};
      for (const type of ['drifter', 'hookjaw', 'skimmer', 'nit', 'dart']) {
        const s = fresh(0); s.player.x = 6; s.player.y = 4;
        const e = gc.spawnEnemy(s, { type, y: 12, top: true, x: 0, sx: type === 'hookjaw' ? undefined : 28, fromLeft: type === 'hookjaw' }, 0, type === 'nit' || type === 'dart' ? { x: 20, y: 12 } : undefined); e.quiet = true;
        let prevA = null, pops = 0, maxStep = 0, maxBank = 0, n = 0, sat = 0; const lags = [];
        run(s, fps, 4, null, () => { const m = W.enemyObjs.get(e.id); if (!m || e.dead) return; const a = m.obj.rotation.z;
          if (prevA != null) { const d = Math.abs(Math.atan2(Math.sin(a - prevA), Math.cos(a - prevA))); maxStep = Math.max(maxStep, d); if (deg(d) >= 30) pops++; }
          { const sp = Math.hypot(m.vx, m.vy); if (sp > 2 && m.head != null) lags.push(deg(Math.abs(Math.atan2(Math.sin(m.head - Math.atan2(m.vy, m.vx)), Math.cos(m.head - Math.atan2(m.vy, m.vx)))))); } // 自走 171: 向きと進む向きのずれ（横滑りに見える）
          prevA = a; const bk = Math.abs(m.inner.rotation.x); maxBank = Math.max(maxBank, bk); n++; if (bk >= 0.85) sat++; });
        r[type] = { pops, maxStepDeg: +deg(maxStep).toFixed(1), maxBankDeg: +deg(maxBank).toFixed(1), lagMedDeg: lags.length ? +lags.sort((a, b) => a - b)[lags.length >> 1].toFixed(1) : null, lag90Deg: lags.length ? +lags[Math.floor(lags.length * 0.9)].toFixed(1) : null, lagMaxDeg: lags.length ? +lags[lags.length - 1].toFixed(1) : null, satPct: +(100 * sat / Math.max(1, n)).toFixed(1) /* 上限近く（0.85rad 以上）に張り付いたコマの割合 */ };
      }
      R.heading = r;
    }
    // 8) 揺れ物（動き 22 番、自走 156）: ドリフトリングの鞭毛。体を左へ 6u/s で 1 秒動かして急に止め、同じ位相で止まったままの双子との先端の差（体に対する位置）が
    //    0.1u 以下に落ち着くまでの秒数と、動いている間の最大の遅れ。体の円（半径 0.75r）の中へ入った節のコマ数。描画だけを回す（論理の update は使わず位置を直接置く）
    { const s = fresh(globalThis.__TST || 0); /* 自走 185: TST=面（媒質）を選べる */ const A = gc.spawnEnemy(s, { type: 'drifter', sx: 22, y: 6 }), B = gc.spawnEnemy(s, { type: 'drifter', sx: 22, y: 12 });
      for (const e of [A, B]) { e.quiet = true; e.vx = -0.0001; e.vy = 0; e.hy = 0; /* 自走 185: 生まれた向きの縦の速さ（自走 171）を消して双子を同じ向き（左）で始める。残すと止まったままの B だけ上を向き、比べられなかった */ } const T = [];
      let inside = 0, n = 0; const dt = 1 / fps;
      for (let f = 0; f < 4 * fps; f++) { const tt = f * dt; for (const e of [A, B]) { e.px = e.x; e.py = e.y; e.t++; } if (tt < 1) A.x = 22 - 6 * tt;
        W.sync(s, 1, dt); const ma = W.enemyObjs.get(A.id), mb = W.enemyObjs.get(B.id); if (!ma || !mb || !ma.cs || !mb.cs) continue;
        if (f === 0 || mb.phase !== ma.phase) { mb.phase = ma.phase; mb.cs = null; ma.cs = null; continue; }
        const rel = (m) => { const nodes = m.cs[0].n, tip = nodes[nodes.length - 1], [cx, cy] = W.toField(m, 0, 0); return [tip.x - cx, tip.y - cy, cx, cy]; };
        const a = rel(ma), b = rel(mb); T.push([tt, Math.hypot(a[0] - b[0], a[1] - b[1])]);
        for (const m of [ma, mb]) { const [cx, cy] = W.toField(m, 0, 0); for (const ch of m.cs) for (let i = 2; i < ch.n.length; i++) { n++; if (Math.hypot(ch.n[i].x - cx, ch.n[i].y - cy) < m.r * 0.75) inside++; } } }
      let settle = 0; for (const q of T) if (q[0] >= 1 && q[1] > 0.1) settle = q[0] - 1;
      R.tendril = { settleSec: +settle.toFixed(2), lagMaxU: +Math.max(...T.filter((q) => q[0] < 1).map((q) => q[1])).toFixed(3), insideNodeFrames: inside, nodeFrames: n,
        trace: T.filter((q, i) => i % Math.round(fps / 10) === 0).map((q) => [+q[0].toFixed(1), +q[1].toFixed(2)]) };
    }
    // 7) 切り替えの総点検（動き 9 番）: 各面を 25 秒、実際の出現のまま自機を動かして撃ちながら回し、画面のすべての敵・自機の描画の
    //    1 コマの位置の跳び（> 1.2u。生まれた最初のコマは除く）・向きの跳び（> 30°）・大きさの変わる速さ（> 16/秒＝0.06 秒で 0→1 より速い）を数える
    { const pops = { pos: [], rot: [], scale: [] }; let frames = 0, objs = 0, maxRate = 0, maxPop = 0, ghostF = 0, ghostIn = 0;
      // 自走 174: 道中（各面 25 秒）に加え、ボス戦（最後のやり直し地点から 45 秒、形態の切り替えを含む）と、無敵なしの道中（やられて復活する自機）も回す
      const plans = [0, 1, 2, 3].map((st) => ({ st, cp: 0, sec: 25, inv: true })).concat([0, 1, 2, 3].map((st) => ({ st, cp: 3, sec: 45, inv: true, boss: true })), [{ st: 0, cp: 1, sec: 30, inv: false, die: true }]);
      const bossInfo = [], dieInfo = { deaths: 0 };
      for (const pl of plans) { const st = pl.st;
        const s = gc.createGame({ invincible: pl.inv, seed: 11 }); if (st || pl.cp) gc.startStage(s, st, pl.cp, true); const prev = new Map(); const phases = new Set();
        if (pl.die) s.lives = 99;
        run(s, fps, pl.sec, pl.die ? (s, t) => ({ x: 0, y: 0, fire: false }) : (s, t) =>  { if (pl.boss && s.boss) { /* ボスの体力を途中で削り、形態の切り替え（半分）と撃破も通す */ if (t > 14 && !s.boss.hpCut1) { s.boss.hpCut1 = 1; s.boss.hp = Math.min(s.boss.hp, s.boss.maxHp * 0.52); } if (t > 30 && !s.boss.hpCut2) { s.boss.hpCut2 = 1; s.boss.hp = Math.min(s.boss.hp, s.boss.maxHp * 0.04); } } const p = s.player, ty = 9 + 6 * Math.sin(t * 0.43); return { x: p.x < 6 ? 1 : p.x > 8 ? -1 : 0, y: p.y < ty - 0.5 ? 1 : p.y > ty + 0.5 ? -1 : 0, fire: (t * 7.5 | 0) % 2 === 0, rapid: true }; }, () => {
          frames++; const seen = new Set();
          const list = [['player', W.player && W.player.obj]]; for (const [id, m] of W.enemyObjs) list.push([id, m.obj, m]);
          for (const [id, o, m] of list) { if (!o || !o.visible) continue; seen.add(id);
            const q = { x: o.position.x, y: o.position.y, r: o.rotation.z, sc: o.scale.x, n: (prev.get(id)?.n || 0) + 1 };
            const pq = prev.get(id);
            if (pq && q.n > 1) {
              const dp = Math.hypot(q.x - pq.x, q.y - pq.y); if (dp > 1.2) { const en = s.enemies.find((x) => x.id === id); pops.pos.push([st + 1, en ? en.type : String(id), q.n, +pq.x.toFixed(1), +pq.y.toFixed(1), +q.x.toFixed(1), +q.y.toFixed(1), en ? +en.x.toFixed(1) : null]); }
              const dr = Math.abs(Math.atan2(Math.sin(q.r - pq.r), Math.cos(q.r - pq.r))); if (dr * 180 / Math.PI > 30) { const en = s.enemies.find((x) => x.id === id); pops.rot.push([st + 1, en ? en.type : String(id), q.n, +(dr * 180 / Math.PI).toFixed(0), s.mode]); }
              const popIn = q.n / fps < 0.3 && !(s.enemies.find((x) => x.id === id) || {}).dead; /* 出現の 0.24 秒のふくらみ（設計どおり）は別に数える */ if (popIn) maxPop = Math.max(maxPop, Math.abs(q.sc - pq.sc) * fps); else maxRate = Math.max(maxRate, Math.abs(q.sc - pq.sc) * fps); if (!popIn && Math.abs(q.sc - pq.sc) * fps > 16) { const en = s.enemies.find((x) => x.id === id); pops.scale.push([st + 1, en ? en.type : String(id), +pq.sc.toFixed(2), +q.sc.toFixed(2), en ? !!en.dead : 'gone', q.n]); }
            }
            prev.set(id, q); }
          for (const id of [...prev.keys()]) if (!seen.has(id)) prev.delete(id);
          objs += seen.size; if (s.boss) phases.add(s.boss.phase2 ? 2 : 1);
          { const sc = s.scrollX; for (const g of W.ghosts) { const o = g.m.obj, wx = o.position.x + sc, rr = (g.m.r || 0.5) * o.scale.x * 0.6; ghostF++; if (o.position.y - rr < gc.floorAt(s.stage, wx) - 0.05 || o.position.y + rr > gc.ceilAt(s.stage, wx) + 0.05) ghostIn++; } } // 動き 15 番（自走 180）: 倒れた敵（縮みながら弾かれる間）が地形に入るコマ
        });
        if (pl.boss) bossInfo.push({ st: st + 1, boss: s.boss ? s.boss.type : 'none', phases: [...phases].length, cleared: !s.boss || s.boss.dead, mode: s.mode });
        if (pl.die) dieInfo.deaths = s.stats.deaths;
      }
      const typeOf = (id) => { const m = W.enemyObjs.get(Number(id)); return id; };
      R.transitions = { frames, objFrames: objs, maxScaleRate: +maxRate.toFixed(1), maxPopInRate: +maxPop.toFixed(1), posPops: pops.pos.length, rotPops: pops.rot.length, scalePops: pops.scale.length, boss: bossInfo, die: dieInfo, ghostFrames: ghostF, ghostInTerrain: ghostIn, sample: [...pops.pos.slice(0, 6), ...pops.rot.slice(0, 3), ...pops.scale.slice(0, 3)] };
    }
    // 6) 被弾のひるみの向き: 止めた敵に 8 方向から弾を当て、描画の押しの向きと弾の進む向きの角度差（°）
    { const diffs = [];
      for (let k = 0; k < 8; k++) {
        const s = fresh(0); s.player.x = 2; s.player.y = 2; const upd = ENEMY.puff.update; ENEMY.puff.update = () => {};
        const e = gc.spawnEnemy(s, { type: 'puff', y: 9, sx: 16, x: 0 }, 0, { x: 16, y: 9 }); e.hp = 1e6; e.maxHp = 1e6;
        const a = k * Math.PI / 4, vx = Math.cos(a) * 20, vy = Math.sin(a) * 20;
        let fired = false, best = 0, bestA = 0;
        run(s, fps, 0.6, null, (s2, f) => { if (!fired && f > 2) { fired = true; s.shots.push({ kind: 'pel', owner: 'p', x: 16 - Math.cos(a) * 1.4, y: 9 - Math.sin(a) * 1.4, vx, vy, dmg: 1, r: 0.22, id: 9e6 + k, px: 16, py: 9, t: 0, hits: null }); }
          const m = W.enemyObjs.get(e.id); if (m) { const d = Math.hypot(m.kx, m.ky); if (d > best) { best = d; bestA = Math.atan2(m.ky, m.kx); } } });
        ENEMY.puff.update = upd;
        diffs.push(+deg(Math.abs(Math.atan2(Math.sin(bestA - a), Math.cos(bestA - a)))).toFixed(1));
      }
      R.hitDir = { diffsDeg: diffs, maxDeg: Math.max(...diffs) };
    }
    // 4) スティルターの跳躍（論理）: しゃがみ・空中・着地の tick 数と、高さが放物線（一定の重力）に乗るか
    if (fps === 60) { const s = fresh(0, 70); s.player.x = 3;
      const e = gc.spawnEnemy(s, { type: 'stilter', sx: 20, on: 'floor', x: 0 }); e.quiet = true; e.cd = 1e9; e.crouch = 12;
      const log = []; for (let k = 0; k < 120; k++) { gc.step(s, {}); log.push({ c: e.crouch, a: e.air, l: e.land, y: e.y, vy: e.vy }); }
      const air = log.filter((o) => o.a), acc = air.slice(2).map((o, i) => ((o.y - air[i + 1].y) - (air[i + 1].y - air[i].y)) * 3600);
      R.stilterJump = { crouchTicks: 12, airTicks: air.length, landTicks: log.filter((o) => o.l > 0).length, accMin: +Math.min(...acc).toFixed(2), accMax: +Math.max(...acc).toFixed(2), peakU: +(Math.max(...air.map((o) => o.y)) - log[0].y).toFixed(2) };
    }
    // 4b) 着地のつぶれの深さ: 高さ h から落とし、体の縦の縮み（1−最小の scale.y）が落ちた速さで変わるか
    if (fps === 60) { const rows = [];
      for (const h of [0.6, 1.8, 3.6]) { const s = fresh(0, 70); s.player.x = 3;
        const e = gc.spawnEnemy(s, { type: 'stilter', sx: 20, on: 'floor', x: 0 }); e.quiet = true; e.cd = 1e9;
        gc.step(s, {}); e.y += h; e.air = true; e.vy = 0; let minY = 1, v = 0;
        run(s, fps, 1.4, null, () => { if (e.air) v = Math.abs(e.vy); const m = W.enemyObjs.get(e.id); if (m && m.body && e.land > 0) minY = Math.min(minY, m.body.scale.y); });
        rows.push({ h, landV: +v.toFixed(1), squash: +(1 - minY).toFixed(3) }); }
      R.landSquash = rows;
    }
    // 4c) 跳躍中の足の動き: しゃがみ→離陸→空中→着地で、足（体に対する位置）が 1 コマに動く最大の量と、着地の瞬間の足の高さ（地面からの浮き）
    { const s = fresh(0, 70); s.player.x = 3;
      const e = gc.spawnEnemy(s, { type: 'stilter', sx: 20, on: 'floor', x: 0 }); e.quiet = true; e.cd = 1e9; gc.step(s, {}); e.crouch = 12;
      let prev = null, maxStep = 0, wasAir = false, touchGap = null, lastGap = null, airFrames = 0, fr = 0; const steps = [];
      run(s, fps, 2.0, null, () => { const m = W.enemyObjs.get(e.id); if (!m || !m.legs) return;
        if (m.legs[0].fx == null || ++fr < 4) return; /* 出現の最初の数コマ（まだ小さい）は除く */ const cur = m.legs.map((L) => [L.fx, L.fy]);
        if (prev) { const d = Math.max(...cur.map((c, i) => Math.hypot(c[0] - prev[i][0], c[1] - prev[i][1]))); maxStep = Math.max(maxStep, d); steps.push([+d.toFixed(3), e.air ? 'A' : 'G', e.crouch, e.land, +((m.legs[0].fy ?? 0) - (m.legs[0].gy ?? 0)).toFixed(2)]); }
        if (e.air) { airFrames++; lastGap = Math.max(...m.legs.map((L) => (L.fy ?? 0) - (L.gy ?? L.fy ?? 0))); }
        if (wasAir && !e.air && touchGap == null) touchGap = lastGap;
        wasAir = e.air; prev = cur; });
      R.jumpFeet = { maxFootStepU: +maxStep.toFixed(3), airFrames, touchGapU: touchGap == null ? null : +touchGap.toFixed(3), top: [...steps].sort((a, b) => b[0] - a[0]).slice(0, 4), tail: globalThis.__JDBG ? steps : undefined };
    }
    // 5) SEED のまばたき: 60 秒の目の縦の大きさから、まばたきの間隔と長さ
    { const s = fresh(0); s.pod = { x: 11, y: 9, state: 'front', level: 0, color: 'P', vx: 0, vy: 0 };
      let closed = false, start = 0, last = null; const iv = [], du = [];
      try { run(s, fps, 60, null, (s, f) => { const y = W.pod.eye.scale.y / Math.max(1e-6, W.pod.eye.scale.x); const t = f / fps;
        if (!closed && y < 0.5) { closed = true; start = t; if (last != null) iv.push(t - last); last = t; } else if (closed && y >= 0.5) { closed = false; du.push(t - start); } });
        R.podBlink = { n: iv.length + 1, intervalMin: +Math.min(...iv).toFixed(2), intervalMax: +Math.max(...iv).toFixed(2), closedMs: Math.round(1000 * du.reduce((a, b) => a + b, 0) / du.length) };
      } catch (err) { R.podBlink = { err: String(err) }; }
    }
    // 6) 物とのやりとり（動き 23 番）: ①離れた SEED に自機が触れて付くとき、自機に対する SEED の描画位置の 1 コマの跳び
    //    ②アイテムを取るとき、描画のアイテムが消える瞬間の自機からの距離と 1 コマの跳び
    { const rows = [];
      for (const [dx, dy] of [[2.2, 0.5], [-2.2, -0.6], [1.6, 1.0]]) {
        const s = fresh(0); s.player.enter = 0; s.player.x = 10; s.player.y = 9;
        s.pod = { x: 10 + dx, y: 9 + dy, state: 'free', level: 0, color: 'P', vx: 0, vy: 0, cool: 0 };
        let prev = null, jump = 0, docked = -1;
        run(s, fps, 1.2, (s, t) => ({ x: Math.sign(dx) * (t < 0.6 ? 1 : 0), y: Math.sign(dy) * (t < 0.6 ? 0.4 : 0) }), (s, f) => {
          const rx = W.pod.obj.position.x - W.player.obj.position.x, ry = W.pod.obj.position.y - W.player.obj.position.y;
          if (prev) jump = Math.max(jump, Math.hypot(rx - prev[0], ry - prev[1])); prev = [rx, ry];
          if (docked < 0 && (s.pod.state === 'front' || s.pod.state === 'back')) docked = f; });
        rows.push({ dx, dy, docked: docked >= 0, podJumpU: +jump.toFixed(3) });
      }
      R.podDock = rows;
      const it = [];
      for (const [dx, dy] of [[2.4, 0], [-2.0, 1.2], [0.5, -2.3]]) {
        const s = fresh(0); s.player.enter = 0; s.player.x = 10; s.player.y = 9;
        s.items.push({ id: 900000 + it.length, kind: 'S', x: 10 + dx, y: 9 + dy, px: 10 + dx, py: 9 + dy, t: 0 });
        let prev = null, jump = 0, lastD = null, gone = false, gulp = 0, vol = 0;
        run(s, fps, 1.0, null, () => { const m = W.itemObjs.get(900000 + it.length);
          { const sc = W.player.body.scale; gulp = Math.max(gulp, sc.y - 1); vol = Math.max(vol, Math.abs(sc.x * sc.y * sc.z - 1)); }
          if (!m) { gone = true; return; }
          const x = m.position.x, y = m.position.y; if (prev) jump = Math.max(jump, Math.hypot(x - prev[0], y - prev[1])); prev = [x, y];
          if (m.scale.x > 0.05) lastD = Math.hypot(x - W.player.obj.position.x, y - W.player.obj.position.y); }); // 自走 186: 距離 0 を || で捨てていた
        it.push({ dx, dy, picked: gone, lastDistU: lastD == null ? null : +lastD.toFixed(2), itemJumpU: +jump.toFixed(3), gulpY: +gulp.toFixed(3), gulpVolErr: +vol.toFixed(4) });
      }
      R.itemPickup = it;
    }
  }
  return out;
}, FPS);
console.log(JSON.stringify(res, null, 1));
console.error('errs', errs.length, errs.slice(0, 3).join(' | '));
await b.close();
