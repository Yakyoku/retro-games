// 鉄骨レスキュー — 入力だけで操作する自動プレイ（テストとデモ用）。座標を書き換えない＝通常操作で通れることの確認になる。
// ルートは命令の列: ['walk', x] ['climb', ±1] ['runJump', dir, edgeX] ['act'] ['waitLift', liftIndex, yLo, yHi] ['walkOff', dir]
import { liftCars, ventState } from './core.js';

export const ROUTES = {
  girders: [['walk', 13.0], ['climb', 1], ['walk', 9.4], ['climb', 1], ['walk', 11.8], ['climb', 1], ['runJump', -1, 8.0],
    ['walk', 2.6], ['climb', 1], ['walk', 6.2], ['climb', 1], ['walk', 8.4], ['climb', 1]],
  conveyors: [['walk', 2.2], ['climb', 1], ['walk', 6.2], ['climb', 1], ['walk', 2.0], ['climb', 1], ['walk', 5.0], ['climb', 1], ['walk', 8.0], ['climb', 1]],
  elevators: [['walk', 3.3], ['waitLift', 0, -0.25, 0.15], ['jumpTo', 5.0], ['walk', 5.4], ['waitLift', 0, 7.25, 7.6, 'ride'], ['jumpTo', 7.4],
    ['walk', 8.25], ['waitLift', 1, 6.2, 6.6], ['jumpTo', 10.0], ['waitLift', 1, 3.45, 3.75, 'ride'], ['jumpTo', 12.0], ['walk', 14.2], ['climb', 1],
    ['walk', 12.4], ['climb', 1], ['walk', 14.4], ['climb', 1], ['runJump', -1, 10.9], ['walk', 7.0], ['climb', 1]],
  summit: [['walk', 3.0], ['climb', 1], ['walk', 11.0], ['act'], ['walk', 8.0], ['climb', 1], ['walk', 3.6], ['act'], ['walk', 9.6], ['climb', 1],
    ['walk', 12.0], ['act'], ['walk', 13.6], ['climb', 1], ['walk', 11.6], ['act']],
  tutorial: [['walk', 5.4], ['runJump', 1, 5.75], ['walk', 9.0], ['climb', 1], ['walk', 9.4], ['jumpBarrel'], ['walk', 11.0], ['walk', 11.2], ['smash'], ['walk', 15.0], ['act']],
};

export class Bot {
  // dodge: true で危険をよける（近づく樽・木箱・ロボ・ボルトを跳ぶ、蒸気とはしごの樽を待つ）。入力だけで操作するのは同じ
  constructor(route, { dodge = false } = {}) {
    this.dodge = dodge; this.route = route.map((c) => c.slice()); this.i = 0; this.t = 0; this.prevJump = false; this.prevAct = false; this.phase = 0; }
  get done() { return this.i >= this.route.length; }
  next() { this.i++; this.t = 0; this.phase = 0; }
  input(g) {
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
      const l = p.ladder, endY = o.y > 0 ? l.y1 : l.y0, near = o.y > 0 ? endY - p.y < 1.1 : p.y - endY < 0.3;
      if (o.y && near) for (const t of this.threats(g)) {
        if (Math.abs(t.y - endY) > 0.5 && !(t.ladder && Math.abs(t.x - l.x) < 0.3)) continue;
        const dx = t.x - l.x, eta = t.v && -Math.sign(dx) * t.v > 0 ? Math.abs(dx) / Math.abs(t.v) : (Math.abs(dx) < 0.8 ? 0 : 99);
        if (eta < 1.6 || Math.abs(dx) < 0.8) { o.y = o.y > 0 && endY - p.y < 0.75 ? -1 : 0; break; }
      }
      return;
    }
    // 跳んでいる間は跳んだ向きを保つ（空中で止まると跳び越した物の上へ落ちる）
    if (p.state === 'air') { if (this.airDir) o.x = this.airDir; return; }
    this.airDir = 0;
    if (p.state !== 'ground') return;
    const vp = o.x * 3.0;
    for (const t of this.threats(g)) {
      if (t.ladder || t.fall) continue;
      if (Math.abs(t.y - p.y) > 0.45) continue;
      const dx = t.x - p.x, rel = t.v - vp;           // 近づく速さ（dx の符号と逆向きなら近づく）
      const closing = -Math.sign(dx) * rel;
      if (Math.abs(dx) < 0.55) continue;               // もう間に合わない・重なり（無敵中など）
      // 空中にいる約 0.79 秒の真ん中で真上を通るように、近づく速さから跳ぶ距離を決める
      const lead = t.crate ? Math.max(0.75, Math.max(0, closing) * 0.395 + 0.2) : 0.75 + Math.max(0, closing) * 0.17;   // 木箱（遅い）は滞空の真ん中で越える
      if (closing > 0.3 && Math.abs(dx) < lead) { o.jump = true; if (!o.x) o.x = Math.sign(dx); this.airDir = o.x; }
      else if (closing <= 0.3 && Math.abs(dx) < 1.0 && Math.sign(dx) === Math.sign(o.x)) { o.jump = true; this.airDir = o.x; }   // 止まっている物・同じ向きの物は跳び越して進む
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
    // はしご: 樽がはしごを下りている・上端に近いときは登り始めない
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
      if (this.phase === 0) { o.y = a; if (p.state === 'climb') this.phase = 1; else if (this.t > 0.5) { o.y = a; } }
      else { o.y = a; if (p.state === 'ground') this.next(); }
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
