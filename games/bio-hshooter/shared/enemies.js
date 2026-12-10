// VOIDBLOOM — 雑魚敵の定義（名前・造形はすべてオリジナル。設定資料は CLAUDE.md）
// 各定義: hp, r（当たり半径 u）, score, anchored（地形に固定）, color（爆発色）, init(e,s,sp), update(e,s), onDeath(e,s)
import { DT, FIELD_W, FIELD_H, aim, fireBullet, aimAngle, rand, floorAt, ceilAt, spawnEnemy } from './game-core.js';

// 舵取り: 望む速度へ、加速度の上限つきで近づく（速度が一瞬で変わらない → 動きが弧を描く）
function steer(e, dvx, dvy, maxAcc) {
  let ax = dvx - e.vx, ay = dvy - e.vy; const m = Math.hypot(ax, ay), lim = maxAcc * DT;
  if (m > lim) { ax *= lim / m; ay *= lim / m; }
  e.vx += ax; e.vy += ay;
}
// 公平さ: 自機から 4u 以内の敵は撃たない（至近距離の狙い撃ちは反応できない。2026-12-05 自走 22、人並みの反応の自動操作で第 3 面冒頭のミスの山から）
const fireOK = (s, e) => !e.quiet && s.player.alive && s.mode === 'play' && e.x > 3 && e.x < FIELD_W - 1 && Math.hypot(e.x - s.player.x, e.y - s.player.y) > (e.minD || 4);
// 地形に付いた砲台は、自機の後ろへ通り過ぎたら撃たない（見えない背後からの狙い撃ちを避ける。自走 23）
// 自走 99: スティルターも使う（自機の真下〜後ろで跳んで上へ扇を撃ち、第 4 面 scroll 110 台のミスの山になっていた）
const turretOK = (s, e) => fireOK(s, e) && e.x > s.player.x + 1;

export const DRIFT_WIND = 16;
export const SKIM_CUE = 3.2; // 自走 192: スキマーの急降下の予備動作（14u/s で約 0.23 秒）
export const HOOK_SPIT_V0 = 4.2, HOOK_SPIT_ACC = 1.03, HOOK_SPIT_VMAX = 10; // 動き 24 番（自走 188）: フックジョーの唾（初速・1 tick の加速・上限。上限は rank の倍率をかけた初速に比例）
export const HOOK_V = 11; // 動き 17 番（自走 182）: フックジョーの追い越しの速さ 12→11（体長に対する速さが目安の 1.94 倍で上限に近かった）
const COIL_SURGE = 0.85, COIL_SURGE_W = 0.07;
export const ENEMY = {
  // ドリフトリング: 群れで波打って飛ぶ小さな胞子殻
  drifter: {
    name: 'DRIFTLING', ja: 'ドリフトリング', hp: 1, r: 0.45, score: 100, color: 'bio',
    init(e, s, sp) { e.baseY = e.y; e.amp = sp.amp ?? 2.2; e.freq = sp.freq ?? 0.055; e.vx = -(sp.spd ?? 5.6); e.ph = sp.ph ?? 0; e.y = e.baseY + e.amp * Math.sin(e.ph); e.hy = e.amp * e.freq * Math.cos(e.ph) / DT; /* 自走 171: 描画の向きだけに使う最初の縦の速さ（vy は 0 のまま。以前は真横向きで生まれ、最大 49° ずれていた） */ /* 自走 152: 生まれた位置を最初の update の式にそろえる（ph のある群れが 1 コマで約 2u 跳んでいた） */ },
    update(e, s) {
      e.x += e.vx * DT;
      e.y = e.baseY + e.amp * Math.sin(e.t * e.freq + e.ph);
      // 自走 112: 撃つ前に 16 tick の予告（目がふくらむ）。以前は予告なしの不意打ちだった
      if (e.wind > 0) { if (--e.wind === 0 && fireOK(s, e)) aim(s, e, 7.5); }
      else if (fireOK(s, e) && rand(s) < 0.0025 * s.rank) e.wind = DRIFT_WIND;
    },
  },
  // フックジョー: 背後から現れ、追い越してから向きを変えて噛みつきに来る
  hookjaw: {
    name: 'HOOKJAW', ja: 'フックジョー', hp: 2, r: 0.5, score: 200, color: 'w',
    init(e, s, sp) { e.y = sp.y ?? (3 + rand(s) * (FIELD_H - 6)); e.vx = HOOK_V; e.vy = 0; e.turn = false; e.keep = true; },
    update(e, s) {
      const p = s.player;
      if (!e.turn && (e.x > Math.min(FIELD_W - 4, p.x + 6) || e.t > 110)) { e.turn = true; e.turnT = e.t; }
      // 動き 13 番（自走 178）: 前を行く仲間が U ターンを始めて同じ列の前（9u 以内）にいるなら、こちらも同時に曲がり始める（間隔を保ったまま折り返す）（狭い通路では上下に避けられず、正面からすれ違って重なっていた）
      if (!e.turn && s.enemies.some((o) => o !== e && o.sp === e.sp && o.turn && !o.dead && Math.abs(o.y - e.y) < 1.1 && o.x > e.x - 0.3 && o.x - e.x < 9)) { e.turn = true; e.turnT = e.t; }
      if (!e.turn) steer(e, HOOK_V, 0, 30);
      else {
        // 追い越したあと、減速しながら弧を描いて U ターン（上下は自機の高さへ寄せる）
        const off = ((e.i ?? 0) - ((e.sp && e.sp.n ? e.sp.n : 1) - 1) / 2) * 1.3; // 動き 13 番（自走 178）: 群れの何番目かで狙う高さをずらし、扇に広がって噛みに来る（以前は全員が自機の高さへ寄って重なった）
        // 自走 178: 1 列で来る後続と正面からすれ違わないよう、U ターンの間（1.2 秒）は来た列から 1.4u 以上離れた高さへ弧を描く（番号の偶奇で上下に分かれる）
        let ty = p.y + off; if (e.lineY == null) { e.lineY = e.y; e.side = Math.abs(ty - e.y) >= 1.4 ? Math.sign(ty - e.y) : ((e.i ?? 0) % 2 ? 1 : -1); }
        if (e.t - e.turnT < 72 && Math.abs(ty - e.lineY) < 1.4) ty = e.lineY + e.side * 1.4;
        steer(e, -11, Math.max(-8, Math.min(8, (ty - e.y) * 1.4)), 26);
        if (e.t - e.turnT === 26 && fireOK(s, e)) { const b = aim(s, e, HOOK_SPIT_V0); if (b) { b.accel = HOOK_SPIT_ACC; b.vmax = HOOK_SPIT_VMAX * (b.vx * b.vx + b.vy * b.vy) ** 0.5 / HOOK_SPIT_V0; } } /* 動き 24 番（自走 188）: 振り向きざまの唾は遅く出て加速する（狙い弾 1 発のドリフトリングと撃ち方が同じだった。0.5 秒で約 8u/s 相当の距離） */
      }
      e.x += e.vx * DT; e.y += e.vy * DT;
      if (e.turn && e.x < -2) e.dead = true;
      if (e.t > 900) e.dead = true;
    },
  },
  // ランタン: アイテムを抱えて漂う運び屋
  lantern: {
    name: 'LANTERN', ja: 'ランタン', hp: 3, r: 0.65, score: 300, color: 'am',
    init(e, s, sp) { e.baseY = e.y; e.vx = -(sp.spd ?? 3.2); e.drop = e.drop || 'C'; },
    update(e, s) {
      e.x += e.vx * DT; e.y = e.baseY + Math.sin(e.t * 0.035) * 0.9;
      e.minD = e.minD || 8; if (fireOK(s, e) && e.t % 110 === 60 && s.rank > 1) aim(s, e, 4.4, 0, 'big'); /* 動き 24 番（自走 187）: 撃ち方の個性。速い 1 発の狙い弾ではドリフトリングと見分けられなかった（tools/firepersona.mjs）→ 灯の塊のような遅く大きい弾。大きいので自機から 8u 以内では撃たない（第 3 面 scroll 210 で復帰直後の自機に当たり続けた） */
    },
  },
  // ノジュール: 床・天井にこびりついた砲台
  nodule: {
    name: 'NODULE', ja: 'ノジュール', hp: 4, r: 0.55, score: 200, anchored: true, color: 'w',
    init(e, s, sp) { e.cd = 80 + Math.floor(rand(s) * 90); e.ang = Math.PI; }, // 撃ち始めをばらす（並んだ砲台が入ってすぐ一斉に撃たない。自走 23）
    update(e, s) {
      const a = aimAngle(s, e.x, e.y);
      e.ang = a;
      // 真上・真下に近い向き（水平から 63° より急）には撃たない: 狭い通路で頭上から胞子と一緒に降ってくるのがミスの山だった（自走 39）
      const ok = (e.flip ? Math.sin(a) < 0.15 : Math.sin(a) > -0.15) && Math.abs(Math.cos(a)) > 0.45;
      if (--e.cd <= 0) { e.cd = Math.round(100 / s.rank); if (turretOK(s, e) && ok) { const b = aim(s, e, 7.4, 0, 'needle', Math.cos(a) * 0.5, Math.sin(a) * 0.5); if (b) { b.accel = 0.975; b.vmin = Math.hypot(b.vx, b.vy) * 4.4 / 7.4; } } } /* 動き 24 番（自走 187・188）: 目の砲台は細い針を吐き、針は勢いよく出て 0.35 秒で 6 割の速さまで落ちる（丸い狙い弾 1 発のドリフトリングと撃ち方が同じだった） */
    },
  },
  // スティルター: 床を歩き、ときどき跳ねて上へ 3 方向に撃つ
  stilter: {
    name: 'STILTER', ja: 'スティルター', hp: 6, r: 0.8, score: 400, anchored: true, color: 'w',
    init(e, s, sp) { e.vy = 0; e.air = false; e.cd = 90; e.wv = 0; e.crouch = 0; e.land = 0; },
    update(e, s) {
      const p = s.player;
      // 歩く速さは加速度つき（向きを変えるときに一度止まってから歩き出す）
      let want = e.crouch > 0 || e.land > 0 ? 0 : (p.x < e.x ? -1.6 : 1.6);
      // 動き 4 番（自走 150）: 坂では上りで遅く・下りで少し速く（足元の傾き＝進む向きへ 1u 先との高さの差。天井を歩く個体は上下が逆）
      if (want) { const wx0 = e.x + s.scrollX, dir = Math.sign(want), surf = e.flip ? (x) => -ceilAt(s.stage, x) : (x) => floorAt(s.stage, x);
        const rise = Math.max(-2, Math.min(2, surf(wx0 + dir) - surf(wx0))); if (Math.abs(rise) < 2) { e.slope = rise; want *= Math.max(0.55, Math.min(1.25, 1 - 0.45 * rise)); } }
      e.wv += Math.max(-0.07, Math.min(0.07, want - e.wv));
      e.x += e.wv * DT;
      const wx = e.x + s.scrollX;
      const fl = (e.flip ? ceilAt(s.stage, wx) - 0.9 : floorAt(s.stage, wx) + 0.9);
      if (e.land > 0) e.land--;
      if (e.air) {
        e.vy += (e.flip ? 22 : -22) * DT; e.y += e.vy * DT;
        if ((!e.flip && e.y <= fl) || (e.flip && e.y >= fl)) { e.landV = Math.abs(e.vy); e.y = fl; e.air = false; e.vy = 0; e.land = 12; /* 動き 5 番: 着地の速さを覚え、つぶれの深さに使う */ if (e.x > -1 && e.x < FIELD_W + 1) s.events.push({ t: 'sfx', id: 'stilterLand', tr: -Math.max(0, Math.min(5, Math.round((e.landV - 5) / 2))) }); /* 自走 160: 強く落ちるほど低く重い音 */ }
      } else e.y = fl;
      // 跳ぶ前に 12 tick しゃがむ（予備動作）。跳んだ瞬間に撃つ
      if (e.crouch > 0 && --e.crouch === 0) {
        e.air = true; e.vy = e.flip ? -9 : 9;
        if (turretOK(s, e)) for (const o of [-0.3, 0, 0.3]) aim(s, e, 6.5, o, 'orb', 0, e.flip ? -0.6 : 0.6);
      }
      if (--e.cd <= 0) {
        e.cd = Math.round(130 / s.rank);
        if (!e.air && rand(s) < 0.5) e.crouch = 12;
        else if (turretOK(s, e)) for (const o of [-0.3, 0, 0.3]) aim(s, e, 6.5, o, 'orb', 0, e.flip ? -0.6 : 0.6);
      }
    },
  },
  // パフ: ふくらんだ胞子袋。壊すと 4 つの小胞子に割れる
  puff: {
    name: 'PUFF', ja: 'パフ', hp: 8, r: 0.9, score: 300, color: 'bio',
    init(e, s, sp) { e.baseY = e.y; e.vx = -(sp.spd ?? 2.4); },
    update(e, s) { e.x += e.vx * DT; e.y = e.baseY + Math.sin(e.t * 0.02) * 1.4; },
    onDeath(e, s) {
      for (let k = 0; k < 4; k++) {
        const a = Math.PI / 4 + k * Math.PI / 2;
        const c = spawnEnemy(s, { type: 'spore' }, 0, { x: e.x, y: e.y });
        c.vx = Math.cos(a) * 6; c.vy = Math.sin(a) * 6;
      }
    },
  },
  spore: {
    name: 'SPORE', ja: '小胞子', hp: 1, r: 0.3, score: 50, color: 'bio',
    init(e) { e.vx = -4; e.vy = 0; },
    update(e, s) {
      const p = s.player;
      /* 自走 102: 追うのは 3.3 秒まで（以後はその向きへ流れる）。10 秒追い続け、第 1 面 scroll 120 台で孵化体の子・フックジョーと重なりミスの山 */ if (e.t > 20 && e.t < 200) { const a = Math.atan2(p.y - e.y, p.x - e.x); e.vx += Math.cos(a) * 0.12; e.vy += Math.sin(a) * 0.12; }
      const v = Math.hypot(e.vx, e.vy), m = 6.5; if (v > m) { e.vx *= m / v; e.vy *= m / v; }
      e.x += e.vx * DT; e.y += e.vy * DT;
      if (e.t > 600) e.dead = true;
    },
  },
  // コイルワーム: 9 節の体で蛇行する。頭だけが弱点、胴は弾を止める
  coilworm: {
    name: 'COILWORM', ja: 'コイルワーム', hp: 22, r: 0.7, score: 2000, color: 'bio',
    init(e, s, sp) {
      e.baseY = e.y; e.vx = -(sp.spd ?? 4.2); e.hist = []; e.keep = true;
      e.parts = [{ ox: 0, oy: 0, r: 0.72, kind: 'weak', active: true }];
      for (let k = 0; k < 9; k++) e.parts.push({ ox: 0, oy: 0, r: 0.6 - k * 0.025, kind: 'solid' });
    },
    update(e, s) {
      // 尺取り虫のように伸び縮みして進む（約 1.5 秒ごとに速さが 0.15〜1.85 倍。平均の速さは同じ。自走 159: 動きがドリフトリングと見分けにくかった）
      // 上下のうねりも同じ伸び縮みで進める（縮む間は頭がほぼ止まり、伸びる間に前へ出る）
      e.surge = 1 + COIL_SURGE * Math.sin(e.t * COIL_SURGE_W); e.wph = (e.wph ?? e.t * 0.04) + 0.04 * e.surge;
      e.x += e.vx * e.surge * DT; e.y = e.baseY + 3.2 * Math.sin(e.wph);
      e.hist.unshift(e.x, e.y); if (e.hist.length > 640) e.hist.length = 640; // 320 tick ぶん（縮む間も尾まで届く長さ）
      // 節は通り道に沿った長さで並べる（時間で並べると縮む間に節が重なる）。伸びる間は少し間隔が開き、縮む間は詰まる（±10%）
      const seg = 16 * Math.abs(e.vx) * DT * (1 + 0.12 * (e.surge - 1));
      let k = 1, acc = 0, px = e.x, py = e.y;
      for (let j = 2; j + 1 < e.hist.length && k < e.parts.length; j += 2) {
        const qx = e.hist[j], qy = e.hist[j + 1], d = Math.hypot(qx - px, qy - py);
        while (k < e.parts.length && acc + d >= k * seg) { const u = d > 1e-9 ? (k * seg - acc) / d : 0; e.parts[k].ox = px + (qx - px) * u - e.x; e.parts[k].oy = py + (qy - py) * u - e.y; k++; }
        acc += d; px = qx; py = qy;
      }
      for (; k < e.parts.length; k++) { e.parts[k].ox = px - e.x + (k * seg - acc); e.parts[k].oy = py - e.y; } // 出てきたばかりで通り道が足りない節は右へまっすぐ
      // 履歴はスクロールと独立（盤面座標）。頭の位置からの相対で持つ
      if (fireOK(s, e) && e.t % 80 === 40) aim(s, e, 7.5, 0, 'needle'); /* 動き 24 番（自走 188）: 口から細い針を吐く（丸い狙い弾 1 発ではドリフトリングと撃ち方が同じだった。速さの違う 2 発は第 2 面の自動操作 1.8→3.4） */
      const tail = e.parts[e.parts.length - 1];
      if (e.x + tail.ox < -3) e.dead = true;
    },
  },
  // ハッチャー: 壁の孵卵器。小さな飛蟲（ニット）を吐き出し続ける
  hatcher: {
    name: 'HATCHER', ja: 'ハッチャー', hp: 16, r: 1.1, score: 1200, anchored: true, color: 'bio',
    init(e, s, sp) { e.cd = 40; },
    update(e, s) {
      if (--e.cd <= 0) {
        e.cd = Math.round(75 / s.rank);
        if (e.x > s.player.x + 6.5 && e.x < FIELD_W + 0.5 && s.mode === 'play') { // 自機の真横・後ろでは産まない（すぐ脇から突進されてよけようがない。自走 40） 自走 105: 4→6.5u（降りて身震いしてから 4u 先から突進され、第 2 面 scroll 70 台のミスの山）
          const c = spawnEnemy(s, { type: 'nit' }, 0, { x: e.x, y: e.y + (e.flip ? -0.8 : 0.8) });
          c.vy = e.flip ? -5 : 5;
        }
      }
    },
  },
  nit: {
    name: 'NIT', ja: 'ニット', hp: 1, r: 0.32, score: 80, color: 'bio',
    init(e) { e.vx = -1; e.vy = 5; e.windup = 0; e.spd = 0; },
    update(e, s) {
      if (e.t < 24) { e.y += e.vy * DT; e.vy *= 0.92; e.x += e.vx * DT; }
      else if (e.t < 38) {
        // 予備動作: 止まって身震いし、狙いを定める
        e.vx *= 0.8; e.vy *= 0.8; e.x += e.vx * DT; e.y += e.vy * DT; e.windup = (e.t - 24) / 14;
        e.look = aimAngle(s, e.x, e.y); // 自走 171: 身震いの間に突進する向きへ振り向く（描画だけが使う。当たり判定・狙いは変えない）
        if (e.t === 37) e.ang = aimAngle(s, e.x, e.y);
      } else {
        // 突進: 0.25 秒かけて最高速へ
        e.windup = 0; e.look = null; e.spd = Math.min(8, e.spd + 0.55);
        e.vx = Math.cos(e.ang) * e.spd; e.vy = Math.sin(e.ang) * e.spd;
        e.x += e.vx * DT; e.y += e.vy * DT;
      }
    },
  },
  // バルワーク: 装甲殻。殻が開いた瞬間だけ核に弾が通る
  bulwark: {
    name: 'BULWARK', ja: 'バルワーク', hp: 14, r: 1.1, score: 800, color: 'w',
    init(e, s, sp) { e.stopX = sp.stopX ?? 24; e.vx = -3; e.armored = true; e.open = 0; e.keep = true; },
    update(e, s) {
      if (e.t < 900) {
        // 止まる位置へ減速しながら近づく（急停止しない）
        const d = e.x - e.stopX; e.vx = -Math.max(0, Math.min(3, d * 1.1));
        e.x += e.vx * DT; e.y += Math.sin(e.t * 0.02) * 0.02;
      } else { e.vx = Math.max(-6, e.vx - 0.08); e.x += e.vx * DT; if (e.x < -3) e.dead = true; }
      const c = e.t % 170;
      const want = c > 100 ? 1 : 0;
      e.open += (want - e.open) * 0.15;
      e.armored = e.open < 0.6;
      // 自走 76: 去るとき（e.t ≥ 900）は撃たない。自機の頭上を左へ抜けながら後ろから扇を撒き、第 2 面 194 付近のミスの山になっていた
      if (c === 112 && e.t < 900 && fireOK(s, e)) for (let k = -2; k <= 2; k++) aim(s, e, 6.8, k * 0.22, 'orb', -0.8, 0);
    },
  },
  // シスル: 漂う機雷。撃つか時間切れで針を輪に撒く
  thistle: {
    name: 'THISTLE', ja: 'シスル', hp: 2, r: 0.55, score: 150, color: 'am',
    init(e, s, sp) { e.vx = -(sp.spd ?? 2.2); e.fuse = sp.fuse ?? 9999; e.baseY = e.y; e.arm = 0; },
    update(e, s) {
      e.x += e.vx * DT; e.y = e.baseY + Math.sin(e.t * 0.03 + e.i) * 0.5;
      // 近づくと 0.4 秒「点滅して膨らむ」予告のあとで弾ける（いきなり弾けない）
      if (!e.arm && (e.t >= e.fuse || (s.player.alive && Math.hypot(s.player.x - e.x, s.player.y - e.y) < 3.0))) { e.arm = 24; s.events.push({ t: 'sfx', id: 'warnBeam' }); }
      if (e.arm) { e.vx *= 0.9; if (--e.arm === 0) { e.hp = 0; e.dead = true; ENEMY.thistle.onDeath(e, s); s.events.push({ t: 'fx', k: 'boom', x: e.x, y: e.y, s: 0.8, c: 'am' }); } }
    },
    onDeath(e, s) {
      if (!s.player.alive) return;
      const n = 10;
      for (let k = 0; k < n; k++) fireBullet(s, e.x, e.y, k * Math.PI * 2 / n + e.t * 0.01, 5.2, 'needle');
      s.events.push({ t: 'sfx', id: 'ring' });
    },
  },
  // スキマー: 上下の端を高速で抜けて急降下する
  skimmer: { // SKIM_CUE は下の定数
    name: 'SKIMMER', ja: 'スキマー', hp: 1, r: 0.45, score: 150, color: 'w',
    init(e, s, sp) { e.y = sp.top ? FIELD_H - 1.2 : 1.2; e.vx = -14; e.vy = 0; e.dove = false; e.keep = true; },
    update(e, s) {
      const p = s.player;
      // 動き 28 番（自走 192）: 予備動作の合図（描画だけ）。急降下の SKIM_CUE u 手前から e.cue が 0→1、向きは合図の始めに決めて急降下でも同じ向きを使う（動きと当たりは変えない）
      if (!e.dove && e.x < p.x + 7 + SKIM_CUE) { if (e.cueDir == null) e.cueDir = p.y > e.y ? 1 : -1; e.cue = Math.min(1, (p.x + 7 + SKIM_CUE - e.x) / SKIM_CUE); }
      if (!e.dove && e.x < p.x + 7) { e.dove = true; e.dir = e.cueDir ?? (p.y > e.y ? 1 : -1); e.cue = 1; }
      // 急降下は加速度の上限つきで曲がる（90° の折れ線ではなく弧）
      if (e.dove) steer(e, -9, e.dir * 9, 55); else steer(e, -14, 0, 55);
      e.x += e.vx * DT; e.y += e.vy * DT;
      if (e.x < -2 || e.y < -2 || e.y > FIELD_H + 2) e.dead = true;
    },
  },
  // 巨大艦の部品 ----------------------------------------------------
  // キャノン: 艦の砲塔。砲身を回して 3 連射
  cannon: {
    name: 'HULL CANNON', ja: '艦砲', hp: 14, r: 0.9, score: 700, anchored: true, color: 'w',
    init(e, s, sp) { e.cd = 60 + Math.floor(rand(s) * 50); e.ang = Math.PI; e.burst = 0; e.flip = sp.flip ?? e.flip; e.minD = e.minD || 6.5; /* 自走 101: 速い 3 連射（8.5）を 4〜6u から撃たれ第 3 面 scroll 120 台のミスの山 */ },
    update(e, s) {
      const a = aimAngle(s, e.x, e.y);
      e.ang += Math.atan2(Math.sin(a - e.ang), Math.cos(a - e.ang)) * 0.08;
      if (--e.cd <= 0) { e.cd = Math.round(120 / s.rank); e.burst = 3; }
      if (e.burst > 0 && e.t % 7 === 0) { e.burst--; if (turretOK(s, e)) { fireBullet(s, e.x + Math.cos(e.ang) * 1, e.y + Math.sin(e.ang) * 1, e.ang, 8.5); e.fireT = s.tick; e.fireAng = e.ang; } }
    },
  },
  // エンジン: 艦尾の推進器。噴射が後ろ（左）へ吹き出す。壊せば止まる
  engine: {
    name: 'STERN ENGINE', ja: '艦尾エンジン', hp: 40, r: 1.3, score: 3000, anchored: true, color: 'am',
    init(e, s, sp) { e.ph = sp.ph ?? 0; },
    update(e, s) {
      const c = (e.t + e.ph) % 160;
      e.burning = c < 70;
      if (e.burning && e.t % 3 === 0 && e.x < FIELD_W + 4 && s.mode !== 'bossdown') {
        const b = fireBullet(s, e.x - 1.2, e.y + (rand(s) - 0.5) * 0.8, Math.PI + (rand(s) - 0.5) * 0.25, 11, 'flame');
        if (b) b.life = 34;
      }
    },
  },
  // ベント: 艦のハッチ。追尾ダートを打ち上げる
  vent: {
    name: 'LAUNCH VENT', ja: '発進口', hp: 10, r: 0.8, score: 600, anchored: true, color: 'w',
    init(e) { e.cd = 30; },
    update(e, s) {
      if (--e.cd <= 0) { e.cd = Math.round(95 / s.rank); if (e.x > 4 && e.x < FIELD_W && s.mode === 'play' && e.x > s.player.x + 4) { /* 自機の真下・真上・後ろからは打ち上げない（自走 70: 以前は横 3u 以内だけ止めていたので、通り過ぎた発進口の誘導弾が真後ろから来て第 3 面 scroll 70 台のミスの山になっていた） */ const d = spawnEnemy(s, { type: 'dart' }, 0, { x: e.x, y: e.y + (e.flip ? -0.6 : 0.6) }); d.vy = e.flip ? -9 : 9; } }
    },
  },
  dart: {
    name: 'DART', ja: 'ダート', hp: 1, r: 0.35, score: 100, color: 'w',
    init(e) { e.vx = 0; e.vy = 9; e.spd = 3; },
    update(e, s) {
      if (e.t < 22) { e.y += e.vy * DT; e.vy *= 0.95; e.x -= 2 * DT; e.ang = Math.atan2(e.vy, -2); }
      else {
        // 誘導: 1 tick 最大 0.05rad しか曲がらず（60 tick で誘導終了）、推力は少しずつ上がる
        if (e.t < 82) { const want = aimAngle(s, e.x, e.y); const d = Math.atan2(Math.sin(want - e.ang), Math.cos(want - e.ang)); e.ang += Math.max(-0.05, Math.min(0.05, d)); }
        e.spd = Math.min(10, e.spd + 0.3);
        e.vx = Math.cos(e.ang) * e.spd; e.vy = Math.sin(e.ang) * e.spd;
        e.x += e.vx * DT; e.y += e.vy * DT;
        if (e.t > 400) e.dead = true;
      }
    },
  },
};
