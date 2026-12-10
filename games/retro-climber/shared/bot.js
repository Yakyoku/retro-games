// 鉄骨レスキュー — 入力だけで操作する自動プレイ（テストとデモ用）。座標を書き換えない＝通常操作で通れることの確認になる。
// ルートは命令の列: ['walk', x] ['climb', ±1] ['runJump', dir, edgeX] ['act'] ['waitLift', liftIndex, yLo, yHi] ['walkOff', dir]
import { liftCars, ventState } from './core.js';
import { surfaceY } from './stages.js';

export const ROUTES = {
  girders: [['walk', 13.0], ['climb', 1], ['walk', 9.4], ['climb', 1], ['walk', 11.8], ['climb', 1], ['runJump', -1, 8.0],
    ['walk', 2.6], ['climb', 1], ['walk', 6.2], ['climb', 1], ['walk', 8.4], ['climb', 1]],
  conveyors: [['walk', 2.2], ['climb', 1], ['walk', 6.2], ['climb', 1], ['walk', 2.0], ['climb', 1], ['walk', 5.0], ['climb', 1], ['walk', 8.0], ['climb', 1]],
  elevators: [['walk', 3.3], ['waitLift', 0, -0.25, 0.15], ['jumpTo', 5.0], ['walk', 5.4], ['waitLift', 0, 7.25, 7.6, 'ride'], ['jumpTo', 7.4],
    ['walk', 8.25], ['waitLift', 1, 6.2, 6.6], ['jumpTo', 10.0], ['waitLift', 1, 3.45, 3.75, 'ride'], ['jumpTo', 12.0], ['walk', 14.2], ['climb', 1],
    ['walk', 12.4], ['climb', 1], ['walk', 14.4], ['climb', 1], ['runJump', -1, 10.9], ['walk', 7.0], ['climb', 1]],
  tower: [['walk', 12.6], ['climb', 1], ['walk', 3.4], ['climb', 1], ['walk', 12.0], ['climb', 1], ['walk', 3.0], ['climb', 1], ['walk', 11.6], ['climb', 1],
    ['walk', 4.0], ['climb', 1], ['walk', 12.4], ['climb', 1], ['walk', 3.2], ['climb', 1], ['walk', 11.0], ['climb', 1], ['walk', 8.4], ['climb', 1]],
  summit: [['walk', 3.0], ['climb', 1], ['walk', 11.0], ['act'], ['walk', 8.0], ['climb', 1], ['walk', 3.6], ['act'], ['walk', 9.6], ['climb', 1],
    ['walk', 12.0], ['act'], ['walk', 13.6], ['climb', 1], ['walk', 11.6], ['act']],
  tutorial: [['walk', 5.4], ['runJump', 1, 5.75], ['walk', 9.0], ['climb', 1], ['walk', 9.4], ['jumpBarrel'], ['walk', 11.0], ['walk', 11.2], ['smash'], ['walk', 15.0], ['act']],
};

export class Bot {
  static leap = true;   // はしごから横へ跳び降りる技を使う（clear-rate.mjs で使わない場合と比べるための切り替え）
  // dodge: true で危険をよける（近づく樽・木箱・ロボ・ボルトを跳ぶ、蒸気とはしごの樽を待つ）。入力だけで操作するのは同じ
  // retry: 何回目のやり直しか。復帰点は乱数ごと戻るので、毎回同じ入力だと同じ事故を繰り返す。人のように出だしの間合いを少し変える
  constructor(route, { dodge = false, retry = 0, leap = Bot.leap } = {}) {
    this.dodge = dodge; this.leap = leap; this.route = route.map((c) => c.slice()); this.i = 0; this.t = 0; this.prevJump = false; this.prevAct = false; this.phase = 0;
    this.baseLen = this.route.length;
    if (retry > 0) this.route.unshift(['wait', ((retry * 0.618) % 1) * 1.6]); }
  get done() { return this.i >= this.route.length; }
  next() { this.i++; this.t = 0; this.phase = 0; }
  // やり直し（復帰点へ戻った）のとき: 前の自動プレイが各命令を始めた位置の記録から、戻った位置に合う命令から続ける
  // （やさしいの中間地点などで、最初の命令からやり直すと足場の外へ歩いてしまうため）
  static resume(prev, route, g, opts = {}) {
    const bot = new Bot(route, opts), p = g.player, off = bot.route.length - route.length;
    let best = null;
    for (const m of prev.marks || []) if (Math.abs(m.y - p.y) < 0.3 && Math.abs(m.x - p.x) < 0.8 && (!best || m.k > best.k)) best = m;
    if (best) bot.i = best.k + off;
    bot.marks = prev.marks || [];
    return bot;
  }
  // 鏡写しの面（2 周目など）では、ルートの x と向きを左右反転して使う（最初の入力のときに 1 回だけ）
  static mirrorRoute(route, W = 16) {
    return route.map((c) => {
      const [cmd, a, b, ...rest] = c;
      if (cmd === 'walk' || cmd === 'jumpTo') return [cmd, W - a, b, ...rest].filter((v, i) => i < c.length);
      if (cmd === 'runJump') return [cmd, -a, W - b, ...rest];
      if (cmd === 'walkOff' || cmd === 'jumpNow') return [cmd, -a, b, ...rest].filter((v, i) => i < c.length);
      return c.slice();
    });
  }
  input(g) {
    if (g.stage && g.stage.mirror && !this.mirrored) { this.route = Bot.mirrorRoute(this.route, g.stage.width); this.mirrored = true; }
    this.marks = this.marks || [];
    const k = this.i - (this.route.length - (this.baseLen || this.route.length));
    if (g.phase === 'play' && this.markedI !== this.i) { this.markedI = this.i; if (k >= 0 && !this.marks.some((m) => m.k === k)) this.marks.push({ k, x: g.player.x, y: g.player.y }); }
    const o = this.plan(g);
    if (this.dodge && g.phase === 'play') this.avoid(g, o);
    return this.edge(o);
  }
  threats(g) {
    const p = g.player, out = [];
    for (const b of g.barrels) out.push({ x: b.x, y: b.y, v: b.state === 'roll' ? (b.dir || 0) * b.speed : 0, top: 0.56, ladder: b.state === 'ladder' || b.state === 'ladderWait', fall: b.state === 'fall' });
    for (const c of g.crates) if (!c.still) out.push({ x: c.x, y: c.y, v: c.state === 'ride' ? (g.stage.byId[c.plat].belt || 0) : 0, top: 0.5, crate: true });
    for (const b of g.bots) if (b.alive) out.push({ x: b.x, y: b.y, v: b.pause > 0 ? 0 : b.dir * 1.1, top: 0.6 });
    for (const b of g.bolts) out.push({ x: b.x, y: b.state === 'hop' ? g.stage.bolts.y : b.y, v: b.vx || 0, top: 0.9, bolt: true });
    void p; return out;
  }
  avoid(g, o) {
    const p = g.player;
    // はしごの途中: 上（下）の足場を危険が通る間は、端の手前で待つ
    if (p.state === 'climb' && p.ladder) {
      const l = p.ladder;
      // 同じはしごを樽が下りてくる（上端でためらっている）ときは、待たずに下りて降りる（待つと真上から当たる）
      const down = g.barrels.find((b) => (b.state === 'ladder' || b.state === 'ladderWait') && Math.abs(b.x - l.x) < 0.3 && b.y > p.y);
      // 技: 頭の上に余裕がある高さなら、横へ跳び降りて逃げる（下りきる前に追いつかれるのを防ぐ）。跳ぶ向きは下の足場の広い側で、転がってくる物のない側
      if (down && this.leap && down.y - p.y < 2.2) {
        const lo = g.stage.byId[l.lo], hi = g.stage.byId[l.hi];
        const head = hi ? surfaceY(hi, l.x) - (hi.thick ?? 0.4) - (p.y + 0.95) : 9;
        if (head > 0.3 && lo) {
          const room = (d) => (d > 0 ? lo.x1 - l.x : l.x - lo.x0);
          const danger = (d) => this.threats(g).some((t) => !t.ladder && Math.abs(t.y - lo.y0) < 0.6 && Math.sign(t.x - l.x) === d && Math.abs(t.x - l.x) < 3);
          const dirs = [1, -1].filter((d) => room(d) > 1.2).sort((a, b) => (danger(a) - danger(b)) || (room(b) - room(a)));
          if (dirs.length) { o.x = dirs[0]; o.y = 0; o.jump = true; this.airDir = dirs[0]; this.leapT = 0.6; return; }
        }
      }
      if (o.y > 0 && down) { o.y = -1; this.retreat = l; return; }
      const endY = o.y > 0 ? l.y1 : l.y0, near = o.y > 0 ? endY - p.y < 1.3 : p.y - endY < 0.3;
      if (o.y && near) for (const t of this.threats(g)) {
        if (Math.abs(t.y - endY) > 0.5 && !(t.ladder && Math.abs(t.x - l.x) < 0.3)) continue;
        const dx = t.x - l.x, eta = t.v && -Math.sign(dx) * t.v > 0 ? Math.abs(dx) / Math.abs(t.v) : (Math.abs(dx) < 0.8 ? 0 : 99);
        if (eta < 1.6 || Math.abs(dx) < 0.8) { o.y = o.y > 0 && endY - p.y < 0.95 ? -1 : 0; break; }   // 頭（当たりの高さ 約 0.84m）が上の足場に届かない所まで下がって待つ
      }
      return;
    }
    // 跳んでいる間は跳んだ向きを保つ（空中で止まると跳び越した物の上へ落ちる）
    if (p.state === 'air') {
      if (this.airDir) {
        o.x = this.airDir;
        // 危険を跳び越すジャンプで、踏み切った足場の端を越えそうなら空中で戻す（第3面の上段でボルトを跳び越して穴へ落ちていた）
        const q = this.airPlat;
        if (q && !q.goal && ((this.airDir < 0 && p.x < q.x0 + 0.7) || (this.airDir > 0 && p.x > q.x1 - 0.7))) o.x = -this.airDir;
      }
      return;
    }
    this.airDir = 0; this.airPlat = null;
    if (p.state !== 'ground') return;
    // はしごの下: 樽が下りてくるはしごの真下からは横へよける（着地した樽は跳び越す）
    for (const b of g.barrels) {
      if (!(b.state === 'ladder' || b.state === 'ladderWait') || b.y < p.y + 0.3 || b.y > p.y + 3.5) continue;
      const dx = p.x - b.x;
      if (Math.abs(dx) < 1.9) { o.x = Math.sign(dx) || 1; o.y = 0; this.ladderDodge = b; }
      else if (this.ladderDodge === b) { o.x = 0; o.y = 0; }   // 離れたら止まって待つ（着地して転がってきたら下の処理で跳ぶ）
    }
    const vp = o.x * 3.0;
    for (const t of this.threats(g)) {
      if (t.fall || (t.ladder && Math.abs(t.y - p.y) > 0.2)) continue;   // 同じ高さの上端でためらう樽は止まった物として扱う
      if (Math.abs(t.y - p.y) > 0.45) continue;
      const dx = t.x - p.x, rel = t.v - vp;           // 近づく速さ（dx の符号と逆向きなら近づく）
      const closing = -Math.sign(dx) * rel;
      if (Math.abs(dx) < 0.55) continue;               // もう間に合わない・重なり（無敵中など）
      // 空中にいる約 0.79 秒の真ん中で真上を通るように、近づく速さから跳ぶ距離を決める
      const lead = t.crate ? Math.max(0.75, Math.max(0, closing) * 0.395 + 0.2) : 0.75 + Math.max(0, closing) * 0.17;   // 木箱（遅い）は滞空の真ん中で越える
      if (closing > 0.3 && Math.abs(dx) < lead) { o.jump = true; if (!o.x) o.x = Math.sign(dx); this.airDir = o.x; this.airPlat = g.stage.byId[p.plat] || null; }
      else if (closing <= 0.3 && Math.abs(dx) < 1.0 && Math.sign(dx) === Math.sign(o.x)) { o.jump = true; this.airDir = o.x; this.airPlat = g.stage.byId[p.plat] || null; }   // 止まっている物・同じ向きの物は跳び越して進む
    }
    // 蒸気: 噴いている・予告中の噴き出し口の手前では待つ
    for (const v of g.stage.vents || []) {
      const s = ventState(g, v), vy = g.stage.byId[v.plat].y0;
      if (Math.abs(vy - p.y) > 0.3) continue;
      const dx = v.x - p.x;
      // ベルトに運ばれて噴き出し口へ近づく場合も待つ（止まっていてもベルトが運ぶので、逆向きにゆっくり歩いてその場にとどまる）
      const belt = g.stage.byId[p.plat] && g.stage.byId[p.plat].belt || 0;
      const toward = Math.sign(o.x) || Math.sign(belt);
      if (Math.sign(dx) === toward && Math.abs(dx) < 1.3 && (s.state !== 'off' || s.k > 0.7)) { o.x = belt ? -Math.sign(belt) * Math.min(1, Math.abs(belt) / 3 + 0.02) : 0; o.jump = false; }
    }
    // はしご: 登りきる前に上の足場の樽がはしごへ来るなら登り始めない（登る時間と樽の到着を比べる）
    if (o.y > 0 && p.state === 'ground') {
      const l = g.stage.ladders.find((q) => !q.broken && Math.abs(q.x - p.x) < 0.5 && Math.abs(q.y0 - p.y) < 0.4);
      if (l) {
        const T = (l.y1 - l.y0) / 1.4 + 0.5;
        for (const b of g.barrels) {
          if (b.state !== 'roll' || Math.abs(b.y - l.y1) > 0.6) continue;
          const dx = l.x - b.x, v = (b.dir || 0) * b.speed;
          if (Math.abs(dx) < 1.2 || (Math.sign(dx) === Math.sign(v) && Math.abs(dx) / Math.max(0.1, Math.abs(v)) < T)) o.y = 0;
        }
      }
    }
    if (o.y > 0 && p.state === 'ground') {
      for (const b of g.barrels) if (((b.state === 'ladder' || b.state === 'ladderWait') && Math.abs(b.x - p.x) < 0.5) || (b.state === 'roll' && b.y > p.y + 1 && b.y < p.y + 3.2 && Math.abs(b.x - p.x) < 4 && Math.sign(p.x - b.x) === Math.sign(b.dir || 0))) { o.y = 0; }
    }
  }
  plan(g) {
    const p = g.player, o = { x: 0, y: 0, jump: false, act: false, grab: false };
    const c = this.route[this.i];
    this.t += 1 / 60;
    if (!c || g.phase !== 'play') return o;
    const [cmd, a, b, d, e] = c;
    if (cmd === 'walk') {
      if (p.state !== 'ground') { return o; }
      const dx = a - p.x;
      if (Math.abs(dx) < 0.06) this.next(); else o.x = Math.sign(dx) * Math.min(1, Math.abs(dx) * 4 + 0.3);
    } else if (cmd === 'climb') {
      if (this.phase === 0) {
        // よけて離れたら、直前の walk の位置（はしご）へ戻ってから登る
        const prev = this.route[this.i - 1], lx = prev && prev[0] === 'walk' ? prev[1] : null;
        if (lx != null && p.state === 'ground' && Math.abs(lx - p.x) > 0.25) o.x = Math.sign(lx - p.x) * Math.min(1, Math.abs(lx - p.x) * 4 + 0.3);
        else o.y = a;
        if (p.state === 'climb') { this.phase = 1; this.y0 = p.y; }
      }
      else { o.y = a; if (p.state === 'ground') { if ((p.y - this.y0) * a > 0.5) this.next(); else { this.phase = 0; this.back = true; } } }
    } else if (cmd === 'runJump') {
      if (this.phase === 0) {
        if (p.state !== 'ground') return o;
        o.x = a;
        if ((a > 0 && p.x >= b - 0.2) || (a < 0 && p.x <= b + 0.2)) { o.jump = true; this.phase = 1; }
      } else { o.x = a; if (p.state === 'ground' && this.t > 0.2) this.next(); }
    } else if (cmd === 'jumpNow') {
      if (this.phase === 0) { o.x = a; o.jump = true; this.phase = 1; }
      else { o.x = a; if (p.state === 'ground' && this.t > 0.2) this.next(); }
    } else if (cmd === 'jumpTo') {
      // 目標 x の上へ跳ぶ（近づいたら方向入力を離して空中で減速する）
      const dx = a - p.x;
      if (this.phase === 0) { o.x = Math.sign(dx); o.jump = true; this.phase = 1; }
      else { o.x = Math.abs(dx) > 0.35 ? Math.sign(dx) : 0; if (p.state === 'ground' && this.t > 0.2) this.next(); }
    } else if (cmd === 'jumpBarrel') {
      // 近づいてくる樽を待って跳び越す
      if (this.phase === 0) {
        const b = g.barrels.find((q) => Math.abs(q.y - p.y) < 0.5 && Math.sign(q.x - p.x) === Math.sign(q.dir * -1) && Math.abs(q.x - p.x) < 1.3);
        if (b && p.state === 'ground') { o.jump = true; this.phase = 1; this.dir = Math.sign(b.x - p.x); }
      } else { o.x = this.dir; if (p.state === 'ground' && this.t > 0.3) this.next(); }
    } else if (cmd === 'smash') {
      const b = g.barrels.find((q) => Math.abs(q.y - p.y) < 0.5 && (q.x - p.x) * p.facing > 0 && Math.abs(q.x - p.x) < 0.85);
      if (this.phase === 0 && b) { o.act = true; this.phase = 1; this.t = 0; this.target = b; }
      else if (this.phase === 1 && !g.barrels.includes(this.target)) this.next();
      else if (this.phase === 1 && this.t > 0.6) { this.phase = 0; }
    } else if (cmd === 'walkOff') {
      o.x = a; if (p.state === 'air') this.phase = 1; if (this.phase === 1 && p.state === 'ground') this.next();
    } else if (cmd === 'waitLift') {
      // ['waitLift', idx, yLo, yHi, 'ride']: 指定の昇降機の、自分に近い籠の上面が範囲に入るまで待つ
      const cars = liftCars(g).filter((q) => q.lift === g.lifts[a]);
      const ys = cars.map((q) => q.y0);
      if (e === 'ride') { if (p.state === 'ground' && p.y >= b && p.y <= c[3]) this.next(); }
      else if (ys.some((y) => y >= b && y <= c[3])) this.next();
    } else if (cmd === 'act') {
      if (this.phase === 0) { o.act = true; this.phase = 1; } else if (this.t > 0.2) this.next();
    } else if (cmd === 'wait') {
      if (this.t >= a) this.next();
    }
    return o;
  }
  edge(o) {
    o.jumpPressed = o.jump && !this.prevJump; o.actPressed = o.act && !this.prevAct; o.grabPressed = false;
    this.prevJump = o.jump; this.prevAct = o.act;
    return o;
  }
}
