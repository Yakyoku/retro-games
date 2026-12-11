// ツイン・ガーデン 2D — Canvas 2D の描画（すべてベクターで、実解像度に直接描く。拡大した画像は使わない）
// 盤面の論理座標（24×18）を、表示領域に収まる倍率 k（CSS px / 単位）× devicePixelRatio で描く。
import { BOARD, C } from '/shared/core/config.js';
import { MARKS } from '/shared/ui/marks.js';
import { makeRng } from '/shared/core/rng.js';
import { closePreview, previewCatch, previewHopeIds } from '/shared/core/preview.js';
import { motifSpots } from '/shared/core/motifs.js';
import { windAt, gustAt, LAND_KICK, stepWobble, makeWobble, LEAN, INERTIA_KICK } from '/shared/anim/wobble.js';
import { makeGait, advanceGait, tripodLeg, makeRoll, advanceRoll, strobeFade, struggle, burrBob } from '/shared/anim/gait.js';
import { makeGaze, stepGaze } from '/shared/anim/gaze.js';
import { capLift } from '/shared/anim/frame.js';
import { advanceHop, makeHopClock, hopPose, joyLevel, joySpin, joyDance, bestJoy } from '/shared/anim/hop.js';
import { hurtPose, HURT, knockDirs } from '/shared/anim/hurt.js';
import { makeBlink, stepBlink } from '/shared/anim/blink.js';
import { personaPose, PERSONA, makeStop, stepStop } from '/shared/anim/persona.js';
import { talkOpen, chantOpen, exhaleOpen } from '/shared/anim/mouth.js';
import { makeIdle, stepIdle, IDLE, yawnK } from '/shared/anim/idle.js';
import { ringOut, PEG_POP, SPRING_BOING, makePegs, stepPegs, PEG_TWANG, SPLASH, inStream, stepSplash } from '/shared/anim/react.js';
import { makeBump, stepBump, BUMP, makeReverse, stepReverse, REVERSE, makeStart, stepStart, START } from '/shared/anim/bump.js';
import { makeFright, stepFright, makeBackoff, stepBackoff } from '/shared/anim/crowd.js';
const FACE_BLEND_SEC = 0.15;

const TAU = Math.PI * 2;
const lerp = (a, b, t) => a + (b - a) * t;
const FRAME = 0.7; // 盤の縁（単位）

const THEME = {
  meadow: { g1: '#6dbb55', g2: '#4f9c42', g3: '#3c7f34', blade: ['#7fcf62', '#5daa48', '#94dc75'], frame1: '#8a5a34', frame2: '#5e3a1f', flowers: ['#ffffff', '#ffd3ea', '#ffe27a', '#c9e7ff'], sky: '#13241a', tint: null },
  dusk: { g1: '#5c9a6c', g2: '#457f58', g3: '#356748', blade: ['#6fae7b', '#4f8d60', '#86c08c'], frame1: '#6a4f6e', frame2: '#3e2c46', flowers: ['#ffd9a8', '#ffb3c1', '#fff2c2', '#d8c2ff'], sky: '#1d1624', tint: 'rgba(255,140,90,0.10)' },
  moon: { g1: '#3d6b62', g2: '#2f574f', g3: '#23443f', blade: ['#4d8277', '#3a6a60', '#5f9488'], frame1: '#36405e', frame2: '#1f2640', flowers: ['#e6f0ff', '#bfe3ff', '#fff6c8', '#d7c8ff'], sky: '#0a1020', tint: 'rgba(90,130,255,0.10)' },
};

const GHOST_SEC = 0.8; // 捕まえたもののお別れの長さ（秒）

export class Renderer2D {
  constructor(canvas) {
    this.cv = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.game = null;
    this.fx = [];       // 塗り・輪の演出
    this.parts = [];    // 粒子
    this.pops = [];     // 得点の文字
    this.ghosts = [];   // 捕まえた対象が跳ねて消える
    this.shake = 0;
    // OS の「視差効果を減らす／動きを減らす」設定（prefers-reduced-motion）では画面の揺れを止め、画面全体の光を薄くする（キャラクターの動きはそのまま）
    this.reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.mood = { happy: 0, phew: 0, puzzle: 0 }; // 捕獲の直後に笑顔になる残り時間・ほどいた直後の「ふう」の残り時間（秒）
    this.t = 0;
    this.scaleMul = 1;  // 自動画質のときだけ下げる
    this.bgKey = '';
    this.rect = { x: 0, y: 0, w: 1, h: 1 };
    this.stats = { w: 0, h: 0, dpr: 1 };
  }

  setGame(g) { this.game = g; this.fx.length = 0; this.parts.length = 0; this.pops.length = 0; this.ghosts.length = 0; }

  /** 表示領域（CSS px）を受け取り、描画バッファを実解像度にする */
  layout(area, dpr) {
    const cv = this.cv;
    const bw = BOARD.w + FRAME * 2, bh = BOARD.h + FRAME * 2;
    const k = Math.min(area.w / bw, area.h / bh);
    const w = bw * k, h = bh * k;
    this.cssRect = { x: area.x + (area.w - w) / 2, y: area.y + (area.h - h) / 2, w, h, k };
    cv.style.left = this.cssRect.x + 'px'; cv.style.top = this.cssRect.y + 'px';
    cv.style.width = w + 'px'; cv.style.height = h + 'px';
    const s = dpr * this.scaleMul;
    const pw = Math.max(1, Math.round(w * s)), ph = Math.max(1, Math.round(h * s));
    if (cv.width !== pw || cv.height !== ph) { cv.width = pw; cv.height = ph; this.bgKey = ''; }
    this.px = pw / bw; // 描画バッファの px / 単位
    this.stats = { cssW: Math.round(w), cssH: Math.round(h), w: pw, h: ph, dpr, scale: s };
  }

  /** 画面上の点（CSS px）→ 盤面座標 */
  toBoard(cx, cy) { const r = this.cssRect; return { x: (cx - r.x) / r.k - FRAME, y: (cy - r.y) / r.k - FRAME }; }

  onEvents(ev, g) {
    for (const e of ev) {
      if (e.type === 'capture') {
        if (e.items.length) { this.joy = joyLevel(e.items.length, g.chain) /* れんさで段々大きく */; this.mood.happy = this.joy.happy; } // 1 匹は少し、8 匹以上は大喜び
        this.fx.push({ kind: 'capture', poly: e.poly, t: 0, life: e.items.length ? 0.75 : 0.35, rich: e.items.length > 0 });
        for (const it of e.items) {
          const col = it.kind === 'mush' ? '#ffcf6b' : it.kind === 'plant' ? '#9cff8a' : it.kind === 'gem' ? MARKS[it.mark].color : it.kind === 'chest' ? '#ffe28a' : '#ff8a8a';
          this.burst(it.x, it.y, col, it.kind === 'chest' ? 40 : 14);
          if (it.kind === 'mush' || it.kind === 'patrol' || it.kind === 'chaser') this.ghosts.push({ ...it, t: 0 });
        }
        if (e.points > 0) {
          const c = centroid(e.poly);
          this.pops.push({ x: c.x, y: c.y, text: `+${e.points}`, sub: e.mult > 1 ? `×${e.mult.toFixed(2)}` : '', t: 0 });
        }
      } else if (e.type === 'chest') this.fx.push({ kind: 'pillar', x: e.x, y: e.y, t: 0, life: 1.6 });
      else if (e.type === 'hint') this.fx.push({ kind: 'hint', poly: e.poly, t: 0, life: 1.4, tooBig: !!e.tooBig });
      else if (e.type === 'miss') {
        this.shake = 0.5; this.knockDir = knockDirs(g, e);
        const p = e.who === 'blue' ? g.blue : g.red;
        this.burst(p.x, p.y, '#ff6b6b', 40);
        if (e.who === 'both') this.burst(g.blue.x, g.blue.y, '#ff6b6b', 30);
        this.fx.push({ kind: 'flash', t: 0, life: 0.5, color: 'rgba(255,60,60,' });
      } else if (e.type === 'power') {
        this.fx.push({ kind: 'flash', t: 0, life: 0.6, color: 'rgba(255,220,120,' });
        for (const p of [g.red, g.blue]) this.fx.push({ kind: 'ring', x: p.x, y: p.y, t: 0, life: 0.7, color: '255,215,110' });
        this.pops.push({ x: (g.red.x + g.blue.x) / 2, y: Math.min(g.red.y, g.blue.y) - 0.6, text: 'むてき！', sub: `${C.powerSec}びょう`, t: 0, color: '#ffe27a' });
      }
      else if (e.type === 'plant') { const p = g.plants[e.id]; this.pops.push({ x: p.x, y: p.y - 0.4, text: `+${e.heal}`, sub: 'エネルギー', t: 0, color: '#aaffaa' }); }
      else if (e.type === 'gemsOut') this.burst(g.chest.x, g.chest.y, '#fff6b0', 50);
      else if (e.type === 'tangleHint') { this.mood.puzzle = 2.4; this.pops.push({ x: Math.min(BOARD.w - 3, Math.max(3, e.x)), y: Math.max(1.6, e.y - 1.2), text: 'からまった？', sub: 'あかとあおを くっつけると ほどける', t: 0, life: 3.2, color: '#ffe9a8' }); } // 2 人は首をかしげる。長く掛けたまま囲めないときの案内（読めるよう 3.2 秒）
      else if (e.type === 'untangle') { this.mood.phew = 1.0; this.pops.push({ x: Math.min(BOARD.w - 2, Math.max(2, e.x)), y: Math.max(1.4, e.y - 1), text: 'ほどけた', sub: e.n === 1 ? 'くい1ぽんでは かこめない' : '', t: 0, color: '#d8f0ff' }); this.burst(e.x, e.y, '#d8f0ff', 8); } // からまったラインを両端をくっつけてほどいた
      else if (e.type === 'huddle') { const x = Math.min(BOARD.w - 2.6, Math.max(2.6, e.x)), y = Math.min(BOARD.h - 1.6, Math.max(1.6, e.y - 1)); this.pops.push({ x, y, text: 'あつまれ〜', sub: 'のこり ' + e.n, t: 0, color: '#ffd27a' }); this.burst(e.x, e.y, '#ffd27a', 12); } // なかまよび: 残りわずかが集まり始めた
      else if (e.type === 'corner') { const x = Math.min(BOARD.w - 2.4, Math.max(2.4, e.x)), y = Math.min(BOARD.h - 1.6, Math.max(1.6, e.y)); this.pops.push({ x, y, text: 'かど！', sub: '', t: 0, color: '#9fe8ff' }); this.burst(x, y, '#9fe8ff', 18); } // 角で閉じた: 角に「かど！」
      else if (e.type === 'chain') { this.pops.push({ x: e.x, y: e.y - 1, text: `${e.n}れんさ！`, sub: `+${e.extra}`, t: 0, color: ['#ffffff', '#ffe27a', '#ffb86b', '#ff8ad0', '#9fe8ff'][e.n - 1] }); this.burst(e.x, e.y, '#ffe27a', 10 + e.n * 6); }
      else if (e.type === 'freeze') { const b = g.blooms[e.id]; this.burst(b.x, b.y, '#bfe3ff', 40); this.pops.push({ x: b.x, y: b.y - 0.4, text: 'ストップ！', sub: `${C.freezeSec}びょう`, t: 0, color: '#bfe3ff' }); this.fx.push({ kind: 'flash', t: 0, life: 0.5, color: 'rgba(150,210,255,' }); }
      else if (e.type === 'bloom') { const b = g.blooms[e.id]; this.burst(b.x, b.y, '#dff0ff', 14); this.pops.push({ x: b.x, y: b.y - 0.5, text: 'さいた！', sub: '', t: 0, color: '#cfe8ff' }); } // 月光花がまた咲いた（また使える合図）
      else if (e.type === 'unfreeze') { this.unfreezeEl = 0; for (const en of g.enemies) if (en.alive) { this.burst(en.x, en.y, '#bfe3ff', 14); this.fx.push({ kind: 'ring', x: en.x, y: en.y, t: 0, life: 0.5, color: '200,232,255' }); } } // 止まっていた敵が動き出す（氷のかけらと割れる輪）
      else if (e.type === 'powerEnd') this.pops.push({ x: (g.red.x + g.blue.x) / 2, y: Math.min(g.red.y, g.blue.y) - 0.6, text: 'むてき おわり', sub: '', t: 0, color: '#ffe9b0' });
      else if (e.type === 'hurry') this.pops.push({ x: 12, y: 8, text: `あと ${C.hurrySec}びょう！`, sub: '', t: 0, color: '#ff9a7a' });
      else if (e.type === 'spring') { const s = g.springs[e.id]; this.burst(s.x, s.y, '#c8f57a', 16); this.pops.push({ x: s.x, y: s.y - 0.5, text: 'ぴょん！', sub: '', t: 0, color: '#d9ff9a' }); }
      else if (e.type === 'bonusHit') { this.burst(e.x, e.y, '#fff6b0', 40); this.pops.push({ x: e.x, y: e.y, text: `+${e.points}`, sub: '', t: 0 }); }
      else if (e.type === 'bonusEnd' && e.great) {
        // すごい！の花火（オリジナル）: 6 発が下から上がり、0.25 秒ずつ遅れて開く
        const r = makeRng((g.tick | 0) + 99);
        for (let i = 0; i < 6; i++) this.fx.push({ kind: 'rocket', x: 3 + (i / 5) * 18 + (r.next() - 0.5) * 2, y: 3 + r.next() * 6, t: -i * 0.25, rise: 0.5, life: 0.62, col: ['#ff8fc8', '#ffe27a', '#9ae8ff', '#c8f57a', '#ffb3a0', '#ffffff'][i] });
      }
      else if (e.type === 'clear') {
        this.fx.push({ kind: 'flash', t: 0, life: 0.8, color: 'rgba(255,255,220,' });
        // 盤いっぱいに花が咲く（オリジナルの演出）: 格子状に少しずつ遅らせて花を開かせる
        const r = makeRng(g.tick | 0);
        for (let i = 0; i < 46; i++) this.fx.push({ kind: 'bloomFx', x: 1 + r.next() * 22, y: 1 + r.next() * 16, t: -r.next() * 0.6, life: 1.8, col: ['#ff8fc8', '#ffe27a', '#ffffff', '#bfe3ff', '#ffb3a0'][i % 5] });
      }
    }
  }

  burst(x, y, color, n) {
    const r = makeRng((x * 1000 + y * 7 + this.parts.length) | 0);
    for (let i = 0; i < n; i++) {
      if (this.parts.length > 700) this.parts.shift();
      const a = r.next() * TAU, s = 1.5 + r.next() * 4.5;
      this.parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 1.5, life: 0, max: 0.5 + r.next() * 0.6, color, size: 0.05 + r.next() * 0.09 });
    }
  }

  // 花火の玉: 輪に広がる火花（重力は弱く、長めに残る）
  spark(x, y, color) {
    for (let i = 0; i < 48; i++) {
      if (this.parts.length > 700) this.parts.shift();
      const a = (i / 48) * TAU, s = 6 + (i % 3) * 1.2;
      this.parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0, max: 1.1 + (i % 4) * 0.12, color: i % 6 === 0 ? '#ffffff' : color, size: 0.11 });
    }
  }

  render(g, alpha, dt) {
    this.t += dt;
    this.lastDt = dt;
    const ctx = this.ctx, px = this.px;
    const theme = THEME[g ? g.def.theme : 'meadow'] || THEME.meadow;
    const key = `${this.cv.width}x${this.cv.height}:${g ? g.def.theme : 'meadow'}:${g ? (g.kind === 'bonus' ? 'b' : g.def.number) : 0}`;
    if (key !== this.bgKey) { this.bg = this.paintBackground(theme, g); this.bgKey = key; }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    let sx = 0, sy = 0;
    if (this.shake > 0) { this.shake = Math.max(0, this.shake - dt); const a = this.reduced ? 0 : this.shake * 0.25 * px; sx = Math.sin(this.t * 61) * a; sy = Math.cos(this.t * 47) * a; }
    ctx.drawImage(this.bg, sx, sy);
    ctx.setTransform(px, 0, 0, px, (FRAME * px) + sx, (FRAME * px) + sy);
    if (!g) { this.drawIdle(ctx); return; }

    const ip = (o) => ({ x: lerp(o.px, o.x, alpha), y: lerp(o.py, o.y, alpha) });
    const t = this.t;
    // 植物
    for (const p of g.plants) this.drawPlant(ctx, p, t);
    for (const b of g.blooms || []) this.drawBloom(ctx, b, t);
    for (const s of g.springs || []) this.drawSpring(ctx, s, t);
    for (const st of g.streams || []) this.drawStream(ctx, st, t);
    if (g.kind !== 'bonus' && !g.def.lesson) this.drawMotifLife(ctx, g, t);
    // ボーナスの目印
    if (g.kind === 'bonus') this.drawBonus(ctx, g, t);
    // 演出（塗り）
    for (const f of this.fx) if (f.kind !== 'flash') this.drawFx(ctx, f);
    // 杭
    const anchored = new Set(g.rope.anchors.map((a) => a.peg));
    if (this.pegSt && this.pegSt.g !== g.def) this.pegSt = null; // 面が変わったら作り直す
    this.pegSt = this.pegSt || Object.assign(makePegs(), { g: g.def }); const pel = stepPegs(this.pegSt, anchored, this.lastDt || 0.016); // ラインが掛かった杭はぷるんとふくらむ
    for (let i = 0; i < g.pegs.length; i++) this.drawPeg(ctx, g.pegs[i], anchored.has(i), t, 1 + ringOut(pel.get(i), PEG_POP), ringOut(this.pegSt.off.get(i), PEG_TWANG)); /* 外れた杭ははじかれて横に揺れる */
    // 宝箱・宝
    if (g.chest) this.drawChest(ctx, g.chest, t);
    const since = g.chest && g.chest.spawned ? (g.chest.t - 48) / 60 : 9; // 宝が出てからの秒数
    for (const gm of g.gems) if (gm.alive) { const q = ip(gm); if (since < 0.6) q.y -= Math.sin((since / 0.6) * Math.PI) * 1.4; this.drawGem(ctx, q, gm.mark, t + gm.id); }
    // 回収対象
    this.theme = g.def.theme;
    // 驚きは近い子から 0.15 秒遅れて仲間へ伝わる（shared/anim/crowd.js）
    this.fright = this.fright || makeFright();
    const fr = stepFright(this.fright, g.mush, (m) => !(g.huddleRole && g.huddleRole(m)) && Math.min(Math.hypot(g.red.x - m.x, g.red.y - m.y), Math.hypot(g.blue.x - m.x, g.blue.y - m.y)) < 2.2, dt);
    const hopeIds = (g.phase === 'play' || g.phase === 'bonus') ? previewHopeIds(g) : new Set(); // 予告の形に入った子は「つかまえて〜」と期待する
    for (const m of g.mush) {
      if (!m.alive) continue;
      const p = ip(m);
      const dr = Math.hypot(g.red.x - p.x, g.red.y - p.y), db = Math.hypot(g.blue.x - p.x, g.blue.y - p.y);
      const near = dr < db ? g.red : g.blue;
      const role = g.huddleRole ? g.huddleRole(m) : null; // なかまよび: 呼ぶ子は笑顔で ♪、寄る子は集まる先を見て速く跳ねる
      const lx = role === 'walk' ? Math.sign(g.huddleAt.x - p.x) : Math.sign(near.x - p.x);
      const hope = !role && hopeIds.has(m.id);
      const dd = role || hope ? 99 : fr.relayed.has(m.id) ? 0 : Math.min(dr, db);
      this.backoff = this.backoff || makeBackoff(); /* 驚いた子は自機と反対へ少し後ずさる（見た目だけ） */
      const bo = stepBackoff(this.backoff, m.id, dd < 2.2, p.x - near.x, p.y - near.y, dt);
      this.drawMush(ctx, { x: p.x + bo.x, y: p.y + bo.y }, m, t, { d: dd, lx, role, hope });
    }
    // 敵
    for (const e of g.enemies) if (e.alive) {
      const p = ip(e);
      if (e.kind === 'patrol') { this.gaits = this.gaits || new Map(); const gs = this.gaits.get(e.id) || makeGait(); this.gaits.set(e.id, gs); const lph = advanceGait(gs, p.x, p.y); this._legFade = strobeFade(gs.dph); const sg = struggle(this.unfreezeEl ?? 9); this.drawBeetle(ctx, p, e.h + sg.body, g.freezeT > 0 ? 0 : t + e.id, lph + sg.leg); /* 凍りが解けた直後は脚をばたつかせる */ this._legFade = 1; /* 遅い fps では脚の振れ幅を小さく（逆回りに見えないように） */ } else { this.rolls = this.rolls || new Map(); const rs = this.rolls.get(e.id) || makeRoll(); this.rolls.set(e.id, rs); advanceRoll(rs, p.x, p.y); const sg = struggle(this.unfreezeEl ?? 9); this.drawBurr(ctx, p, e.h, g.freezeT > 0 ? 0 : t + e.id, rs.a * rs.sd + sg.body * 2, rs.a); } // 転がりは進んだ距離で回す
      if (g.freezeT > 0) this.drawFrost(ctx, p, g.freezeT, t);
    }
    // 捕まえたもの（跳ねて消える）
    for (const gh of this.ghosts) this.drawGhost(ctx, gh, dt);
    this.ghosts = this.ghosts.filter((gh) => gh.t < GHOST_SEC);
    // ライン
    const red = ip(g.red), blue = ip(g.blue);
    // 動いているときの土ぼこり（見た目だけ。0.07 秒ごとに足もとへ小さな粒）
    this.dustT = (this.dustT || 0) + dt;
    if (this.dustT > 0.07) {
      this.dustT = 0;
      for (const o of [g.red, g.blue]) {
        const vx = o.x - o.px, vy = o.y - o.py;
        if (Math.hypot(vx, vy) < 1e-4 || this.parts.length > 650) continue;
        const l = Math.hypot(vx, vy);
        this.parts.push({ x: o.x - (vx / l) * 0.3 + (Math.random() - 0.5) * 0.2, y: o.y + 0.25, vx: -(vx / l) * 0.6, vy: -0.6, life: 0, max: 0.35, color: 'rgba(235,220,180,0.7)', size: 0.05 + Math.random() * 0.04 });
      }
    }
    this.drawRope(ctx, g, red, blue, t);
    // 自機
    const blink = g.invulnT > 0 && Math.floor(t * 12) % 2 === 0;
    const power = g.powerT > 0;
    const bj = bestJoy(g, this._seenBest); // 自己ベスト更新で 2 人が大喜び（向かい合って輪を描く）
    if (bj) { this._seenBest = g.newBest; this.joy = bj; this.mood.happy = bj.happy; }
    if (this.unfreezeEl != null) this.unfreezeEl += dt; this.mood.happy = Math.max(0, this.mood.happy - dt); this.mood.phew = Math.max(0, this.mood.phew - dt); this.mood.puzzle = Math.max(0, this.mood.puzzle - dt);
    const face = g.phase === 'miss' || g.phase === 'gameover' ? 'hurt' : this.mood.happy > 0 || g.phase === 'clear' || g.phase === 'complete' ? 'happy' : power ? 'happy' : this.mood.phew > 0 ? 'phew' : this.mood.puzzle > 0 ? 'puzzled' : 'normal';
    // ばね草で跳ねている間は体を弧の形に持ち上げる（影は地面に残す。見た目だけ）
    // ため（踏み切りで縮む）→ 伸びて飛ぶ → 着地でつぶれる（shared/anim/hop.js）
    this.hopClk = this.hopClk || [makeHopClock(), makeHopClock()];
    const hopN = Math.round(C.springSec * 60), hopDur = hopN / 60;
    const poses = [0, 1].map((k) => { const was = this.hopClk[k].el, ps = advanceHop(this.hopClk[k], g.hops && g.hops[k], hopN, dt), now = this.hopClk[k].el; if (was != null && was < hopDur && now != null && now >= hopDur) { this.landDust(k ? g.blue : g.red, 12, 1); (this.landKick = this.landKick || [0, 0])[k] = 1; } return ps.y === 0 && ps.sx === 1 && ps.sy === 1 && this.mood.happy > 0 && this.joy ? hopPose(this.joy.happy - this.mood.happy, this.joy.sec, this.joy.cheer) : ps; }); // 捕まえた瞬間は 2 人で小さく跳ねる（決めのポーズ） // 着地で土ぼこりが輪に広がる
    // ミス: ぶつかってつぶれる → はね上がる → 首振りが弱まる（shared/anim/hurt.js）
    this._hurtP = face === 'hurt' ? hurtPose(g.phase === 'miss' ? (g.phaseLen - g.phaseT) / 60 : 99, C.missSec) : null;
    this.bumpSt = this.bumpSt || [makeBump(), makeBump()]; const bumps = [g.red, g.blue].map((o, k) => { const b = stepBump(this.bumpSt[k], o, C.playerRadius, BOARD.w, BOARD.h, dt); if (this.bumpSt[k].el === 0) this.landDust(o, 6, 0.6, this.bumpSt[k]); return b; }); // 盤の端にぶつかるとつぶれて跳ね返る
    // 流れに入った瞬間: しぶきと、縦につぶれてぷるんと戻る（shared/anim/react.js の SPLASH、見た目だけ）
    this.splSt = this.splSt || [{}, {}]; const spl = [g.red, g.blue].map((o, k) => { if (stepSplash(this.splSt[k], g.phase === 'play' || g.phase === 'bonus' ? inStream(g.streams, o) : null, dt)) this.burst(o.x, o.y, '#a8dcff', 12); return ringOut(this.splSt[k].el, SPLASH); });
    const lift = (k) => { this._splash = spl[k]; this._pose = poses[k]; this._bump = bumps[k]; this._knock = this._hurtP && this.knockDir && this.knockDir[k] ? { x: this.knockDir[k].x * HURT.knock * this._hurtP.kb, y: this.knockDir[k].y * HURT.knock * this._hurtP.kb } : null; return capLift(poses[k].y + (this._hurtP ? this._hurtP.y : 0), (k ? g.blue : g.red).y); }; /* 盤の上の端では跳ねを低く見せて HUD の下に頭が入らない（tools/frame-audit.mjs） */
    // 待ちぼうけ: 遊んでいる最中に 2 人とも 4 秒動かないと、相手のほうをちらっと見る。7 秒を過ぎると交互にあくび（見た目だけ）
    const still = (o) => Math.hypot(o.x - o.px, o.y - o.py) < 1e-4;
    this.idleT = (g.phase === 'play' || g.phase === 'bonus') && still(g.red) && still(g.blue) ? (this.idleT || 0) + dt : 0;
    const idleFace = (k) => { if (face !== 'normal' || this.idleT < 4) return null; return yawnK(this.idleT, k ? 29 : 11) > 0.02 ? 'yawn' : 'look'; }; // あくびは種つきの乱数の予定（2 人別々）
    // こわがり: 動いている敵が 2.4 単位以内に来ると、その自機だけ目を見開いて敵のほうを見る・「お」の口・汗（危ないことを顔でも知らせる。見た目だけ）
    const threat = (o) => { if (face !== 'normal' || g.invulnT > 0 || g.freezeT > 0 || !(g.phase === 'play' || g.phase === 'bonus')) return null; let best = null; for (const e of g.enemies || []) { if (!e.alive) continue; const d = Math.hypot(e.x - o.x, e.y - o.y); if (d < 2.4 && (!best || d < best.d)) best = { d, x: (e.x - o.x) / (d || 1), y: (e.y - o.y) / (d || 1) }; } return best; };
    // 敵から離れる向きに動いているときは「むっ」とした顔（にらみ目・ふくれたほっぺ・への字の口・怒りの印）。止まっている・近づくときはこわがり
    const fearFace = (o, th) => { const vx = o.x - o.px, vy = o.y - o.py; return Math.hypot(vx, vy) > 1e-4 && vx * th.x + vy * th.y < 0 ? 'grumpy' : 'scared'; };
    this._threat = threat(g.red); this._idle = this._threat ? null : idleFace(0); this._partner = { x: blue.x - red.x, y: blue.y - red.y };
    this._lift = lift(0); this.drawRed(ctx, red, g.red, t, power, blink && face !== 'hurt', this._threat ? fearFace(g.red, this._threat) : face);
    this._threat = threat(g.blue); this._idle = this._threat ? null : idleFace(1); this._partner = { x: red.x - blue.x, y: red.y - blue.y };
    this._lift = lift(1); this.drawBlue(ctx, blue, g.blue, t, power, blink && face !== 'hurt', this._threat ? fearFace(g.blue, this._threat) : face);
    this._lift = 0; this._splash = 0; this._pose = null; this._hurtP = null; this._bump = null; this._knock = null; this._idle = null; this._threat = null;
    if (g.phase === 'play' || g.phase === 'bonus') this.drawClosePreview(ctx, g, red, blue, t); // 自機の上に重ねて見えるように
    if (g.def.lesson && g.def.index === 0 && g.phase === 'play') this.drawLessonGuide(ctx, g, red, blue, t);
    // テーマの生き物（飾り。判定には関わらない）: 月夜は蛍、春は蝶
    if (g.def.theme === 'moon') for (let i = 0; i < 14; i++) {
      const x = (i * 7.3 + Math.sin(t * 0.3 + i) * 1.5 + 24) % 24, y = (i * 4.1 + Math.cos(t * 0.37 + i * 1.7) * 1.2 + 18) % 18, a = 0.35 + 0.35 * Math.sin(t * 2.3 + i * 1.9);
      const gl = ctx.createRadialGradient(x, y, 0, x, y, 0.35); gl.addColorStop(0, `rgba(230,255,150,${a})`); gl.addColorStop(1, 'rgba(230,255,150,0)');
      ctx.fillStyle = gl; ctx.beginPath(); ctx.arc(x, y, 0.35, 0, TAU); ctx.fill();
    }
    if (g.def.theme === 'meadow') for (let i = 0; i < 3; i++) {
      const x = 4 + i * 8 + Math.sin(t * 0.5 + i * 2) * 3, y = 3 + i * 5 + Math.sin(t * 0.8 + i) * 1.5, f = Math.abs(Math.sin(t * 9 + i));
      ctx.save(); ctx.translate(x, y); ctx.fillStyle = ['#ffd34d', '#ffffff', '#ffb3d1'][i];
      for (const sd of [-1, 1]) { ctx.beginPath(); ctx.ellipse(sd * 0.1 * f, 0, 0.11 * f + 0.02, 0.14, sd * 0.4, 0, TAU); ctx.fill(); }
      ctx.fillStyle = '#4a3a2a'; ctx.fillRect(-0.015, -0.08, 0.03, 0.16); ctx.restore();
    }
    // 粒子・文字
    this.drawParticles(ctx, dt);
    this.drawPops(ctx, dt);
    // 強化中の縁の光
    if (power) {
      const a = 0.35 + 0.2 * Math.sin(t * 10);
      ctx.save(); ctx.lineWidth = 0.22; ctx.strokeStyle = `rgba(255,215,110,${a})`; ctx.strokeRect(0.1, 0.1, BOARD.w - 0.2, BOARD.h - 0.2); ctx.restore();
    }
    // 画面全体の光（ミス・強化・クリア）
    for (const f of this.fx) if (f.kind === 'flash') { ctx.fillStyle = f.color + ((this.reduced ? 0.1 : 0.28) * (1 - f.t / f.life)).toFixed(3) + ')'; ctx.fillRect(-FRAME, -FRAME, BOARD.w + 2 * FRAME, BOARD.h + 2 * FRAME); }
    for (const f of this.fx) f.t += dt;
    this.fx = this.fx.filter((f) => f.t < f.life);
  }

  // ───────── 背景（面ごとに 1 回、実解像度で焼く） ─────────
  paintBackground(th, g) {
    const W = this.cv.width, H = this.cv.height, px = this.px;
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const c = cv.getContext('2d');
    c.fillStyle = th.sky; c.fillRect(0, 0, W, H);
    c.setTransform(px, 0, 0, px, FRAME * px, FRAME * px);
    // 縁（木の枠）
    const fr = c.createLinearGradient(0, -FRAME, 0, BOARD.h + FRAME);
    fr.addColorStop(0, th.frame1); fr.addColorStop(1, th.frame2);
    c.fillStyle = fr; roundRect(c, -FRAME + 0.05, -FRAME + 0.05, BOARD.w + FRAME * 2 - 0.1, BOARD.h + FRAME * 2 - 0.1, 0.6); c.fill();
    c.strokeStyle = 'rgba(255,255,255,0.12)'; c.lineWidth = 0.05; roundRect(c, -FRAME + 0.15, -FRAME + 0.15, BOARD.w + FRAME * 2 - 0.3, BOARD.h + FRAME * 2 - 0.3, 0.5); c.stroke();
    // 木目
    const r = makeRng(g ? g.def.number * 31 + 7 : 3);
    c.save(); c.globalAlpha = 0.18; c.strokeStyle = '#000'; c.lineWidth = 0.025;
    for (let i = 0; i < 40; i++) { const y = -FRAME + r.next() * (BOARD.h + 2 * FRAME); c.beginPath(); c.moveTo(-FRAME, y); c.bezierCurveTo(6, y + r.range(-0.2, 0.2), 18, y + r.range(-0.2, 0.2), BOARD.w + FRAME, y); c.stroke(); }
    c.restore();
    // 芝
    c.save();
    roundRect(c, 0, 0, BOARD.w, BOARD.h, 0.25); c.clip();
    const gg = c.createRadialGradient(BOARD.w / 2, BOARD.h / 2, 2, BOARD.w / 2, BOARD.h / 2, 16);
    gg.addColorStop(0, th.g1); gg.addColorStop(0.7, th.g2); gg.addColorStop(1, th.g3);
    c.fillStyle = gg; c.fillRect(0, 0, BOARD.w, BOARD.h);
    // 芝刈りの縞
    c.globalAlpha = 0.06; c.fillStyle = '#fff';
    for (let x = 0; x < BOARD.w; x += 2) c.fillRect(x, 0, 1, BOARD.h);
    c.globalAlpha = 1;
    // 葉（細い線を多数）
    const n = Math.min(9000, Math.round(BOARD.w * BOARD.h * 14));
    c.lineCap = 'round';
    for (let i = 0; i < n; i++) {
      const x = r.next() * BOARD.w, y = r.next() * BOARD.h, l = 0.08 + r.next() * 0.16, a = -Math.PI / 2 + r.range(-0.6, 0.6);
      c.strokeStyle = th.blade[i % 3]; c.globalAlpha = 0.35 + r.next() * 0.4; c.lineWidth = 0.018 + r.next() * 0.02;
      c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + Math.cos(a) * l * 0.5 + 0.03, y + Math.sin(a) * l * 0.5, x + Math.cos(a) * l, y + Math.sin(a) * l); c.stroke();
    }
    c.globalAlpha = 1;
    // 小花とクローバー
    for (let i = 0; i < 70; i++) {
      const x = r.next() * BOARD.w, y = r.next() * BOARD.h, col = th.flowers[i % th.flowers.length];
      c.fillStyle = col; c.globalAlpha = 0.75;
      for (let k = 0; k < 5; k++) { const a = (k / 5) * TAU; c.beginPath(); c.arc(x + Math.cos(a) * 0.06, y + Math.sin(a) * 0.06, 0.045, 0, TAU); c.fill(); }
      c.fillStyle = '#ffd34d'; c.beginPath(); c.arc(x, y, 0.035, 0, TAU); c.fill();
    }
    c.globalAlpha = 1;
    // 面ごとの目印の小物（同じテーマの 4 面でも見分けられるように。杭と見まちがえない低い色・平たい形。宝の位置とは無関係）
    if (g && g.kind !== 'bonus' && !g.def.lesson) this.bakeMotifs(c, g);
    // 池（夕暮れ）・月明かり
    if (th === THEME.dusk) {
      c.fillStyle = 'rgba(60,120,160,0.16)'; for (const [x, y, rr] of [[3, 15.5, 1.6], [21.5, 2.2, 1.3]]) { c.beginPath(); c.ellipse(x, y, rr * 1.3, rr * 0.8, 0.3, 0, TAU); c.fill(); }
      // 池の睡蓮の葉（切れ込みのある丸）と蓮の花（このテーマだけの小物）
      for (const [x, y, rr, a] of [[2.2, 15.2, 0.42, 0.5], [3.8, 16.1, 0.32, 2.1], [3.4, 14.7, 0.26, 4], [20.8, 2.0, 0.38, 1.2], [22.2, 2.6, 0.28, 3.4]]) {
        c.fillStyle = 'rgba(70,140,80,0.85)'; c.beginPath(); c.moveTo(x, y); c.arc(x, y, rr, a, a + TAU - 0.5); c.closePath(); c.fill();
        c.strokeStyle = 'rgba(40,90,50,0.6)'; c.lineWidth = 0.02; c.stroke();
      }
      for (const [x, y] of [[2.3, 15.1], [20.9, 1.9]]) { for (let k = 0; k < 6; k++) { const a = (k / 6) * TAU; c.fillStyle = 'rgba(255,190,215,0.95)'; c.beginPath(); c.ellipse(x + Math.cos(a) * 0.09, y + Math.sin(a) * 0.09, 0.1, 0.05, a, 0, TAU); c.fill(); } c.fillStyle = '#ffe27a'; c.beginPath(); c.arc(x, y, 0.05, 0, TAU); c.fill(); }
    }
    if (th.tint) { c.fillStyle = th.tint; c.fillRect(0, 0, BOARD.w, BOARD.h); }
    if (th === THEME.moon) { const m = c.createRadialGradient(18, 3, 0, 18, 3, 14); m.addColorStop(0, 'rgba(200,220,255,0.18)'); m.addColorStop(1, 'rgba(200,220,255,0)'); c.fillStyle = m; c.fillRect(0, 0, BOARD.w, BOARD.h); }
    // 周辺減光
    const v = c.createRadialGradient(BOARD.w / 2, BOARD.h / 2, 8, BOARD.w / 2, BOARD.h / 2, 16);
    v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,0.28)');
    c.fillStyle = v; c.fillRect(0, 0, BOARD.w, BOARD.h);
    c.restore();
    // 内側の影
    c.strokeStyle = 'rgba(0,0,0,0.35)'; c.lineWidth = 0.12; roundRect(c, 0.04, 0.04, BOARD.w - 0.08, BOARD.h - 0.08, 0.25); c.stroke();
    return cv;
  }

  drawIdle(ctx) {
    // タイトル中: 赤と青がゆっくり回る
    const t = this.t;
    const red = { x: 12 + Math.cos(t * 0.6) * 5, y: 9 + Math.sin(t * 0.6) * 3.5 }, blue = { x: 12 - Math.cos(t * 0.6) * 5, y: 9 - Math.sin(t * 0.6) * 3.5 };
    ctx.save(); ctx.globalAlpha = 0.55;
    this.drawPeg(ctx, { x: 12, y: 9 }, false, t);
    ctx.lineWidth = 0.14; ctx.strokeStyle = this.ropeGrad(ctx, red, blue); ctx.beginPath(); ctx.moveTo(red.x, red.y); ctx.lineTo(blue.x, blue.y); ctx.stroke();
    this.drawRed(ctx, red, { px: red.x, py: red.y, x: red.x, y: red.y }, t, false, false);
    this.drawBlue(ctx, blue, { px: blue.x, py: blue.y, x: blue.x, y: blue.y }, t, false, false);
    ctx.restore();
  }

  // ───────── 部品 ─────────
  ropeGrad(ctx, a, b) {
    const gr = ctx.createLinearGradient(a.x, a.y, b.x + 1e-3, b.y + 1e-3);
    gr.addColorStop(0, '#ff6a6f'); gr.addColorStop(0.5, '#f4e6ff'); gr.addColorStop(1, '#5fb4ff');
    return gr;
  }

  // 閉じそうな形の予告（見た目だけ。判定は共通コア）: 端が自分のラインの離れた線分に 1.6 単位まで近づいたら、
  // そこへ触れたときに閉じる形を薄く塗り、触れる場所を光らせる
  drawClosePreview(ctx, g, red, blue, t) {
    const best = closePreview([red, ...g.rope.anchors.map((a) => g.pegs[a.peg]), blue], C.minLoopArea);
    if (!best) return;
    const a = 0.2 + 0.25 * (1 - best.d / 1.6) * (0.75 + 0.25 * Math.sin(t * 8));
    ctx.save();
    ctx.beginPath(); best.poly.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.closePath();
    ctx.fillStyle = `rgba(255,250,210,${a})`; ctx.fill();
    ctx.setLineDash([0.22, 0.14]); ctx.lineWidth = 0.08; ctx.strokeStyle = `rgba(255,255,255,${Math.min(1, a * 2.6)})`; ctx.stroke(); ctx.setLineDash([]);
    // 触れる場所: 広がる輪（自機の上でも見える）
    const pulse = (t * 1.6) % 1;
    ctx.strokeStyle = `rgba(255,236,120,${1 - pulse})`; ctx.lineWidth = 0.07; ctx.beginPath(); ctx.arc(best.c.x, best.c.y, 0.3 + pulse * 0.45, 0, TAU); ctx.stroke();
    // 今閉じたら捕まるもの: 金色の輪と、触れる場所の上に「×N」
    const got = previewCatch(g, best.poly);
    if (got.length) {
      const k = 0.5 + 0.5 * Math.sin(t * 8);
      ctx.lineWidth = 0.07; ctx.strokeStyle = `rgba(255,214,90,${0.6 + 0.4 * k})`;
      for (const p of got) { ctx.beginPath(); ctx.arc(p.x, p.y, 0.5 + 0.06 * k, 0, TAU); ctx.stroke(); }
      const bx = Math.min(BOARD.w - 0.8, Math.max(0.8, best.c.x)), by = Math.max(0.6, best.c.y - 1.5), txt = `×${got.length}`;
      ctx.font = '900 0.62px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const w = ctx.measureText(txt).width + 0.4;
      ctx.fillStyle = 'rgba(30,18,4,0.82)'; roundRect(ctx, bx - w / 2, by - 0.38, w, 0.76, 0.3); ctx.fill();
      ctx.fillStyle = '#ffd65a'; ctx.fillText(txt, bx, by + 0.03);
    }
    ctx.restore();
  }

  // 練習 1 の盤上の案内（ひらがなのみ）: 杭に掛ける前は杭を指し、掛けたら「横切る」ことを示す
  drawLessonGuide(ctx, g, red, blue, t) {
    const bob = Math.sin(t * 4) * 0.12;
    const label = (x, y, text) => {
      ctx.font = '800 0.5px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const w = ctx.measureText(text).width + 0.5;
      ctx.fillStyle = 'rgba(10,20,14,0.78)'; roundRect(ctx, x - w / 2, y - 0.38, w, 0.76, 0.3); ctx.fill();
      ctx.fillStyle = '#ffe9a8'; ctx.fillText(text, x, y + 0.02);
    };
    ctx.save();
    if (g.rope.anchors.length === 0) {
      for (const p of g.pegs) {
        ctx.strokeStyle = 'rgba(255,233,168,0.9)'; ctx.lineWidth = 0.08; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(p.x, p.y + 1.3 + bob); ctx.lineTo(p.x, p.y + 0.55 + bob); ctx.moveTo(p.x - 0.22, p.y + 0.8 + bob); ctx.lineTo(p.x, p.y + 0.55 + bob); ctx.lineTo(p.x + 0.22, p.y + 0.8 + bob); ctx.stroke();
      }
      const p = g.pegs[0]; label((g.pegs[0].x + g.pegs[g.pegs.length - 1].x) / 2, p.y + 2.1, 'ラインを くいに かけよう');
    } else {
      label((red.x + blue.x) / 2, Math.min(red.y, blue.y) - 1.4 + bob, 'じぶんの ラインを よこぎると かこめる');
    }
    ctx.restore();
  }

  drawRope(ctx, g, red, blue, t) {
    const pts = [red, ...g.rope.anchors.map((a) => g.pegs[a.peg]), blue];
    ctx.save();
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    const path = () => { ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y); for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y); };
    ctx.strokeStyle = 'rgba(0,0,0,0.28)'; ctx.lineWidth = 0.2; ctx.translate(0.08, 0.12); path(); ctx.stroke(); ctx.translate(-0.08, -0.12);
    ctx.globalAlpha = 0.35; ctx.lineWidth = 0.34; ctx.strokeStyle = this.ropeGrad(ctx, red, blue); path(); ctx.stroke();
    ctx.globalAlpha = 1; ctx.lineWidth = 0.13; path(); ctx.stroke();
    ctx.lineWidth = 0.045; ctx.strokeStyle = 'rgba(255,255,255,0.8)'; path(); ctx.stroke();
    // 流れる光の粒（ラインが生きている感じ）
    let total = 0; const seg = [];
    for (let i = 1; i < pts.length; i++) { const l = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y); seg.push(l); total += l; }
    if (total > 0.1) {
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      for (let k = 0; k < Math.min(24, Math.floor(total / 1.5)); k++) {
        let d = ((t * 2.2 + k * 1.5) % total), i = 0;
        while (i < seg.length - 1 && d > seg[i]) { d -= seg[i]; i++; }
        const u = seg[i] ? d / seg[i] : 0;
        const x = lerp(pts[i].x, pts[i + 1].x, u), y = lerp(pts[i].y, pts[i + 1].y, u);
        ctx.beginPath(); ctx.arc(x, y, 0.045, 0, TAU); ctx.fill();
      }
    }
    ctx.restore();
  }

  drawPeg(ctx, p, on, t, pop = 1, jig = 0) {
    ctx.save(); ctx.translate(p.x + jig * 0.6, p.y); ctx.scale(1.15 * pop, 1.15 * pop); // 盤に対して少し大きく（判定は点のまま）
    ctx.fillStyle = 'rgba(0,0,0,0.32)'; ctx.beginPath(); ctx.ellipse(0.12, 0.16, 0.34, 0.24, 0, 0, TAU); ctx.fill();
    if (on) { ctx.fillStyle = `rgba(255,240,200,${0.25 + 0.15 * Math.sin(t * 8)})`; ctx.beginPath(); ctx.arc(0, 0, 0.52, 0, TAU); ctx.fill(); }
    const gr = ctx.createRadialGradient(-0.09, -0.1, 0.02, 0, 0, 0.3);
    gr.addColorStop(0, '#f2e6cf'); gr.addColorStop(0.55, '#b89a74'); gr.addColorStop(1, '#6b5238');
    ctx.fillStyle = 'rgba(52,36,20,0.9)'; ctx.beginPath(); ctx.arc(0, 0, 0.35, 0, TAU); ctx.fill(); // 濃い縁: 杭も赤緑の色覚で芝に溶けやすい（ΔE 5〜8）ので明るさの差で浮かせる
    ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(0, 0, 0.28, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(60,40,20,0.7)'; ctx.lineWidth = 0.035; ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 0.03; ctx.beginPath(); ctx.arc(0, 0, 0.17, 0, TAU); ctx.stroke();
    ctx.fillStyle = '#5a442e'; ctx.beginPath(); ctx.arc(0, 0, 0.06, 0, TAU); ctx.fill();
    ctx.restore();
  }

  // 土ぼこりの輪（着地・壁にぶつかったとき。見た目だけ）。wall があれば壁と反対側の半円だけ
  landDust(o, n, sp, wall = null) {
    if (this.parts.length > 650) return;
    for (let i = 0; i < n; i++) {
      let a = (i / n) * Math.PI * 2 + Math.random() * 0.3;
      if (wall) a = Math.atan2(-wall.ny, -wall.nx) + (i / (n - 1) - 0.5) * Math.PI * 0.9;
      this.parts.push({ x: o.x + Math.cos(a) * 0.25, y: o.y + 0.25 + Math.sin(a) * 0.1, vx: Math.cos(a) * 1.6 * sp, vy: Math.sin(a) * 0.6 * sp - 0.3, life: 0, max: 0.4, color: 'rgba(235,220,180,0.75)', size: 0.06 + Math.random() * 0.04 });
    }
  }

  drawPlayerBase(ctx, p, o, t, power, blink, color, dark, shape, mark, face = 'normal') {
    const vx = o.x - o.px, vy = o.y - o.py, moving = Math.hypot(vx, vy) > 1e-4;
    // 性格のしぐさ: アカネ（丸）は元気に跳ねる、ソラ（四角）は落ち着いて左右に揺れる
    // 歩き方（shared/anim/persona.js）: 位相は進んだ距離から。アカネは 0.55 単位で 1 跳ね（高さ 0.14・着地でつぶれる）、ソラは 1.3 単位で 1 周すべって左右に傾く
    this.persSt = this.persSt || {}; const pph = advanceGait((this.persSt[shape] = this.persSt[shape] || makeGait()), o.x, o.y, PERSONA[shape]);
    const pp = moving ? personaPose(shape, pph, 0.14, strobeFade(this.persSt[shape].dph)) : null;
    this.stopSt = this.stopSt || {}; const so = face === 'hurt' ? { y: 0, ox: 0, oy: 0 } : stepStop((this.stopSt[shape] = this.stopSt[shape] || makeStop()), shape, vx, vy, this.lastDt || 0.016); /* 止まり方の性格: アカネはもう 1 回小さく跳ね、ソラはすっとすべり出して戻る */
    const bob = -so.y + (pp ? -pp.y : shape === 'round' ? -Math.abs(Math.sin(t * 3.2)) * 0.06 : Math.sin(t * 2.2 + 1.3) * 0.015);
    const sway = pp ? pp.roll : shape === 'round' ? 0 : Math.sin(t * 1.6) * 0.09;
    const dn = this.joy && this.mood.happy > 0 && this._partner ? joyDance(this.joy, this.joy.happy - this.mood.happy, Math.atan2(this._partner.y, this._partner.x), shape === 'round' ? 1 : -1) : { x: 0, y: 0 };
    ctx.save(); ctx.translate(p.x + so.ox + dn.x + (this._knock ? this._knock.x : 0), p.y + so.oy + dn.y + (this._knock ? this._knock.y : 0)); // ミスでは相手と反対へ飛ばされる（見た目だけ）
    ctx.scale(1.15, 1.15); // 自機を少し大きく（判定の半径は変えない）
    const sh = 1 / (1 + (this._lift || 0) * 0.9); // 高く跳ぶほど影は小さく薄く（地面に残す）
    ctx.fillStyle = `rgba(0,0,0,${0.3 * sh})`; ctx.beginPath(); ctx.ellipse(0.08, 0.3, 0.38 * sh, 0.17 * sh, 0, 0, TAU); ctx.fill();
    if (this._lift) ctx.translate(0, -this._lift);
    // 待機の重心移動: 止まって 1.2 秒たつと左右へ体重をかけ、1.4〜3.6 秒（乱数）ためて反対へ移す（足もとを軸に少し傾ける）
    this.idleSt = this.idleSt || {}; const iv = stepIdle((this.idleSt[shape] = this.idleSt[shape] || makeIdle(shape === 'round' ? 11 : 29)), moving || face !== 'normal', this.lastDt || 0.016);
    if (iv) { ctx.translate(iv * IDLE.shift, 0.3); ctx.rotate(iv * IDLE.tilt); ctx.translate(0, -0.3); }
    const bp = this._bump; if (bp && bp.k > 0) { const a = Math.atan2(bp.ny, bp.nx); ctx.translate(bp.nx * bp.off, bp.ny * bp.off); ctx.rotate(a); ctx.scale(1 - BUMP.squash * bp.k, 1 + BUMP.squash * 0.65 * bp.k); ctx.rotate(-a); } // 壁の向きにつぶれる
    if (this._splash) { ctx.translate(0, 0.3); ctx.scale(1 + 0.6 * this._splash, 1 - this._splash); ctx.translate(0, -0.3); } // 流れに入るとつぶれてぷるんと戻る
    const hp2 = this._hurtP; if (hp2 && (hp2.sx !== 1 || hp2.sy !== 1)) { ctx.translate(0, 0.3); ctx.scale(hp2.sx, hp2.sy); ctx.translate(0, -0.3); }
    const ps = this._pose; if (ps && (ps.sx !== 1 || ps.sy !== 1)) { ctx.translate(0, 0.3); ctx.scale(ps.sx, ps.sy); ctx.translate(0, -0.3); } // 足もとを軸に縮む・伸びる
    if (power) { const a = 0.4 + 0.25 * Math.sin(t * 12); ctx.fillStyle = `rgba(255,220,110,${a})`; ctx.beginPath(); ctx.arc(0, bob, 0.68, 0, TAU); ctx.fill(); }
    if (blink) ctx.globalAlpha = 0.35;
    ctx.translate(0, bob - 0.05);
    // 進む向きへ少し傾き、止まると減衰で起き上がる（見た目だけの加減速。速さ・判定は変えない）
    this.lean = this.lean || {};
    // ばね（LEAN）で追い、速さが変わった瞬間に角速度を足す: 走り出しは体が後ろに残り、止まるとつんのめってから起きる（判定の速さは 1 tick で切り替わるまま）
    // 曲がるときは内側へ少し傾ける（進む向きの角速度 × 0.03、±0.15。縦に進むときも曲がりが見える）
    this.head = this.head || {}; let turnRate = 0;
    if (moving) { const hd = Math.atan2(vy, vx), ph = this.head[shape]; if (ph != null) { let dh = hd - ph; dh = Math.atan2(Math.sin(dh), Math.cos(dh)); turnRate = dh / Math.max(this.lastDt || 0.016, 1e-3); } this.head[shape] = hd; } else this.head[shape] = null;
    const target = Math.max(-0.28, Math.min(0.28, vx * 3.2)) + Math.max(-0.15, Math.min(0.15, turnRate * 0.03));
    this.leanS = this.leanS || {}; const ls = (this.leanS[shape] = this.leanS[shape] || { ...makeWobble(), pv: vx * 60 });
    ls.w += -(vx * 60 - ls.pv) * INERTIA_KICK; ls.pv = vx * 60;
    const lean = (this.lean[shape] = stepWobble(ls, target, this.lastDt || 0.016, LEAN));
    // ミス: くるくる回って目を回す（見た目だけ）
    const spin = face === 'hurt' ? Math.sin(this.t * 14) * 0.55 * (this._hurtP ? this._hurtP.wig : 1) : face === 'scared' ? Math.sin(this.t * 38) * 0.05 : face === 'puzzled' ? (shape === 'round' ? 0.26 : -0.26) * Math.min(1, (2.4 - this.mood.puzzle) * 5, this.mood.puzzle * 4) : 0; // こわがりは小刻みに震える。首かしげは 2 人で反対へ傾ける
    const jspin = this.joy && this.mood.happy > 0 && !this.joy.big ? joySpin(this.joy, this.joy.happy - this.mood.happy) * (shape === 'round' ? 1 : -1) : 0; /* 大捕獲はその場で回らず、2 人で向かい合って輪を描く（joyDance） */ // 捕獲の決めのくるり（アカネは右回り・ソラは左回り）
    ctx.rotate(sway + lean + spin + (jspin % (2 * Math.PI)));
    // 表情が変わった瞬間に体を小さく伸ばす（0.15 秒。表情の重ね合わせと同じ時計）
    this.faceSt = this.faceSt || {}; const fIdle = moving ? null : this._idle, fKey = face + '/' + (fIdle === 'yawn' ? 'yawn' : '');
    const fst = (this.faceSt[shape] = this.faceSt[shape] || { key: fKey, face, idle: fIdle, prev: null, k: 1 });
    if (fst.key !== fKey) { fst.prev = { face: fst.face, idle: fst.idle }; fst.key = fKey; fst.k = 0; }
    fst.face = face; fst.idle = fIdle; fst.k = Math.min(1, fst.k + (this.lastDt || 0.016) / FACE_BLEND_SEC);
    const fpop = fst.prev && fst.k < 1 ? Math.sin(Math.PI * fst.k) * 0.06 : 0;
    this.sqs = this.sqs || {}; // 動き出し・止まり際のつぶれは 0↔0.06 を指数でつなぐ（前は 1 フレームで切り替わっていた）
    const sq = (this.sqs[shape] = (this.sqs[shape] || 0) + ((moving ? 0.06 : 0) - (this.sqs[shape] || 0)) * (1 - Math.exp(-(this.lastDt || 0.016) * 14)));
    this.revSt = this.revSt || {}; const kr = stepReverse((this.revSt[shape] = this.revSt[shape] || makeReverse()), vx, vy, this.lastDt || 0.016); // 急な切り返しで一瞬つぶれる
    this.startSt = this.startSt || {}; const ks = stepStart((this.startSt[shape] = this.startSt[shape] || makeStart()), vx, vy, this.lastDt || 0.016); // 走り出しのため
    ctx.scale((1 + sq) * (1 - fpop * 0.6) * (1 + REVERSE.squash * 0.7 * kr) * (1 + START.squash * 0.6 * ks) * (pp ? pp.sx : 1), (1 - sq) * (1 + fpop) * (1 - REVERSE.squash * kr) * (1 - START.squash * ks) * (pp ? pp.sy : 1)); // 歩き方のつぶれ（アカネの着地）
    const gr = ctx.createRadialGradient(-0.14, -0.16, 0.04, 0, 0, 0.5);
    gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.3, color); gr.addColorStop(1, dark);
    ctx.fillStyle = gr; ctx.lineWidth = 0.04;
    ctx.beginPath();
    if (shape === 'round') ctx.arc(0, 0, 0.42, 0, TAU); else roundRect(ctx, -0.39, -0.39, 0.78, 0.78, 0.2);
    // 明るい縁どり: 赤緑の色覚では赤と芝が同じ色に見える（tools/color-audit.mjs で ΔE 0.3）ので、明るさの違う縁で形を浮かせる
    ctx.strokeStyle = 'rgba(255,250,232,0.95)'; ctx.lineWidth = 0.13; ctx.stroke();
    ctx.strokeStyle = 'rgba(0,0,0,0.45)'; ctx.lineWidth = 0.04;
    ctx.fill(); ctx.stroke();
    if (this._hurtP && this._hurtP.flash > 0) { ctx.save(); ctx.globalAlpha = this._hurtP.flash * 0.85; ctx.fillStyle = '#ffffff'; ctx.fill(); ctx.restore(); } // ぶつかった瞬間は白く光って止まる（ヒットストップ）
    // 顔（オリジナルのキャラクター: 赤＝アカネ、青＝ソラ）。進む向きを見る・まばたき・笑顔・ミスで目を回す
    const idle = moving ? null : this._idle, pt = this._partner, pl = pt ? Math.hypot(pt.x, pt.y) || 1 : 1;
    const l = Math.hypot(vx, vy) || 1, ex0 = moving ? (vx / l) * 0.07 : idle === 'look' && pt ? (pt.x / pl) * 0.08 : 0, ey0 = moving ? (vy / l) * 0.05 : idle === 'look' && pt ? (pt.y / pl) * 0.05 : 0;
    this.gazeSt = this.gazeSt || {}; const gz = stepGaze((this.gazeSt[shape] = this.gazeSt[shape] || makeGaze()), ex0, ey0, this.lastDt || 0.016), ex = gz.x, ey = gz.y; /* 黒目は約 0.1 秒で見る先へ（体の傾きは約 0.4 秒なので顔が先に向く。前は 1 フレームで飛んだ） */
    this.blinkSt = this.blinkSt || {}; const wink = stepBlink((this.blinkSt[shape] = this.blinkSt[shape] || makeBlink(shape === 'round' ? 11 : 29)), t); // まばたきは 2〜6 秒でばらつき、ときどき 2 回続く
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    // ほっぺ
    ctx.fillStyle = shape === 'round' ? 'rgba(255,190,200,0.55)' : 'rgba(255,200,230,0.5)';
    for (const sd of [-1, 1]) { ctx.beginPath(); ctx.ellipse(sd * 0.25 + ex * 0.5, 0.04 + ey * 0.5, 0.07, 0.045, 0, 0, TAU); ctx.fill(); }
    // 表情は 0.15 秒かけて前の顔から重ねて入れ替える（前は 1 フレームで切り替わっていた。つなぎ）
    const drawFace = (face, idle) => {
      ctx.strokeStyle = '#1a1420'; ctx.fillStyle = '#1a1420'; ctx.lineWidth = 0.035;
      if (face === 'hurt') {
        for (const sd of [-1, 1]) { const cx = sd * 0.13, cy = -0.08; ctx.beginPath(); ctx.moveTo(cx - 0.05, cy - 0.05); ctx.lineTo(cx + 0.05, cy + 0.05); ctx.moveTo(cx + 0.05, cy - 0.05); ctx.lineTo(cx - 0.05, cy + 0.05); ctx.stroke(); }
        ctx.beginPath(); ctx.moveTo(-0.08, 0.06); for (let i = 1; i <= 4; i++) ctx.lineTo(-0.08 + i * 0.04, 0.06 + (i % 2 ? -0.025 : 0)); ctx.stroke();
      } else if (idle === 'yawn') {
        // あくび: 目を閉じて口を縦に大きく開け、少し上を向く
        const k = yawnK(this.idleT, shape === 'round' ? 11 : 29); // 動き出した後の表情のつなぎでは idleT が 0 に戻るので負にしない（楕円の半径が負になって描画が止まっていた）
        for (const sd of [-1, 1]) { ctx.beginPath(); ctx.arc(sd * 0.13, -0.1, 0.05, Math.PI * 0.15, Math.PI * 0.85); ctx.stroke(); }
        ctx.fillStyle = '#5a1020'; ctx.beginPath(); ctx.ellipse(0, 0.07, 0.05 + 0.02 * k, 0.03 + 0.07 * k, 0, 0, TAU); ctx.fill();
        ctx.fillStyle = '#ff8a9a'; ctx.beginPath(); ctx.ellipse(0, 0.07 + 0.045 * k, 0.03 * k, 0.02 * k, 0, 0, TAU); ctx.fill();
        if (k > 0.6) { ctx.fillStyle = 'rgba(160,210,255,0.85)'; ctx.beginPath(); ctx.arc(0.27, -0.12, 0.035 * k, 0, TAU); ctx.fill(); } // 涙のしずく
      } else if (face === 'scared') {
        // こわがり: 大きな白目に小さな黒目（敵のほう）、丸く開いた口、こめかみの汗
        const th = this._threat || { x: 0, y: 0 }, qx = th.x * 0.03, qy = th.y * 0.03;
        ctx.fillStyle = '#fff';
        for (const sd of [-1, 1]) { ctx.beginPath(); ctx.ellipse(sd * 0.135, -0.09, 0.09, 0.115, 0, 0, TAU); ctx.fill(); ctx.stroke(); }
        ctx.fillStyle = '#1a1420';
        for (const sd of [-1, 1]) { ctx.beginPath(); ctx.arc(sd * 0.135 + qx, -0.085 + qy, 0.03, 0, TAU); ctx.fill(); }
        ctx.fillStyle = '#5a1020'; ctx.beginPath(); ctx.ellipse(0, 0.075, 0.04, 0.05, 0, 0, TAU); ctx.fill();
        ctx.fillStyle = 'rgba(160,215,255,0.95)'; ctx.strokeStyle = 'rgba(40,90,150,0.7)'; ctx.lineWidth = 0.015;
        const sx = shape === 'round' ? 0.3 : 0.29, sy = -0.2 + ((t * 1.6) % 1) * 0.06;
        ctx.beginPath(); ctx.moveTo(sx, sy - 0.07); ctx.quadraticCurveTo(sx + 0.05, sy, sx, sy + 0.035); ctx.quadraticCurveTo(sx - 0.05, sy, sx, sy - 0.07); ctx.fill(); ctx.stroke();
      } else if (face === 'grumpy') {
        // むっとした顔（敵から逃げながら）: 上半分を伏せた目で敵のほうを横目でにらみ、眉は内側を下げ、ほっぺをふくらませてへの字の口、こめかみに怒りの印
        const th = this._threat || { x: 0, y: 0 }, qx = th.x * 0.035, qy = th.y * 0.02;
        for (const sd of [-1, 1]) { ctx.beginPath(); ctx.ellipse(sd * 0.13, -0.075, 0.06, 0.045, 0, 0, Math.PI); ctx.closePath(); ctx.fillStyle = '#fff'; ctx.fill(); ctx.stroke(); ctx.fillStyle = '#1a1420'; ctx.beginPath(); ctx.arc(sd * 0.13 + qx, -0.06 + qy, 0.026, 0, TAU); ctx.fill(); }
        ctx.lineWidth = 0.032; for (const sd of [-1, 1]) { ctx.beginPath(); ctx.moveTo(sd * 0.2, -0.17); ctx.lineTo(sd * 0.07, -0.12); ctx.stroke(); }
        ctx.fillStyle = shape === 'round' ? 'rgba(255,120,140,0.7)' : 'rgba(255,140,200,0.65)'; for (const sd of [-1, 1]) { ctx.beginPath(); ctx.ellipse(sd * 0.25, 0.04, 0.085, 0.06, 0, 0, TAU); ctx.fill(); }
        ctx.strokeStyle = '#1a1420'; ctx.lineWidth = 0.03; ctx.beginPath(); ctx.moveTo(-0.06, 0.1); ctx.quadraticCurveTo(0, 0.05, 0.06, 0.1); ctx.stroke();
        const vx = shape === 'round' ? -0.24 : -0.23, vy = -0.27, pu = 1 + 0.12 * Math.sin(t * 9); for (const [col, lw] of [['#fff', 0.05], ['#e8283c', 0.024]]) { ctx.strokeStyle = col; ctx.lineWidth = lw; /* 白で縁どり（赤いアカネの上でも見える） */
          for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4; ctx.beginPath(); ctx.arc(vx + Math.cos(a) * 0.05 * pu, vy + Math.sin(a) * 0.05 * pu, 0.032 * pu, a + Math.PI * 0.75, a + Math.PI * 1.25); ctx.stroke(); } }
      } else if (face === 'phew') {
        // ほっとした顔（ほどけた直後）: 目を閉じて相手を向き、すぼめた口から「ふう」の息が 3 つ出て流れる（見た目だけ）
        const k = this.mood.phew, px = pt ? pt.x / pl : 0, qx = px * 0.05;
        for (const sd of [-1, 1]) { ctx.beginPath(); ctx.arc(sd * 0.13 + qx, -0.09, 0.05, Math.PI * 0.15, Math.PI * 0.85); ctx.stroke(); }
        const xo = exhaleOpen(1 - k) / 0.6; /* 息の丸が出るたびに口をふくらませる（ふっ、ふっ、ふう） */ ctx.fillStyle = '#5a1020'; ctx.beginPath(); ctx.ellipse(qx + 0.02, 0.07, 0.03 * (0.8 + 0.2 * xo), 0.035 * xo, 0, 0, TAU); ctx.fill();
        const dir = px >= 0 ? -1 : 1; // 相手と反対へ息を吐く
        ctx.fillStyle = `rgba(255,255,255,${0.85 * Math.min(1, k * 2)})`;
        for (let i = 0; i < 3; i++) { const u = (1 - k) * 1.4 - i * 0.18; if (u <= 0) continue; ctx.beginPath(); ctx.arc(dir * (0.3 + u * 0.35), 0.06 - u * 0.12, 0.05 + u * 0.05, 0, TAU); ctx.fill(); }
      } else if (face === 'puzzled') {
        // 首かしげ（からまりの案内の間）: 目を上へ寄せ、片方の眉を上げ、口は小さく斜めの波
        const up = shape === 'round' ? 1 : -1;
        ctx.fillStyle = '#fff';
        for (const sd of [-1, 1]) { ctx.beginPath(); ctx.ellipse(sd * 0.13, -0.08, 0.075, 0.095, 0, 0, TAU); ctx.fill(); }
        ctx.fillStyle = '#1a1420';
        for (const sd of [-1, 1]) { ctx.beginPath(); ctx.arc(sd * 0.13 + up * 0.025, -0.115, 0.04, 0, TAU); ctx.fill(); }
        ctx.beginPath(); ctx.moveTo(up * 0.13 - 0.06, -0.22); ctx.quadraticCurveTo(up * 0.13, -0.27, up * 0.13 + 0.06, -0.23); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(-0.06, 0.06); ctx.quadraticCurveTo(-0.03, 0.03, 0, 0.055); ctx.quadraticCurveTo(0.03, 0.08, 0.06, 0.045); ctx.stroke();
      } else if (face === 'happy') {
        // スマホの大きさ（1 単位 15px）でも ふだん・あくび と見分けられるよう、∩ の目は太く、口は横に広く（face-audit で測る）
        ctx.lineWidth = 0.055; ctx.lineCap = 'round'; for (const sd of [-1, 1]) { ctx.beginPath(); ctx.arc(sd * 0.13 + ex, -0.06 + ey, 0.06, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke(); } ctx.lineCap = 'butt'; ctx.lineWidth = 0.035;
        const tm = this.joy && this.mood.happy > 0 ? talkOpen(this.joy.happy - this.mood.happy) : 1; // 「やった！」の 3 音節で口を開け閉め
        ctx.fillStyle = '#5a1020'; ctx.beginPath(); ctx.ellipse(ex, 0.03 + ey, 0.1, 0.085 * tm, 0, 0, Math.PI); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#ff8a9a'; ctx.beginPath(); ctx.ellipse(ex, 0.03 + 0.05 * tm + ey, 0.045, 0.035 * tm, 0, Math.PI, 0); ctx.fill();
      } else {
        if (wink || blink) { for (const sd of [-1, 1]) { ctx.beginPath(); ctx.moveTo(sd * 0.13 - 0.05 + ex, -0.07 + ey); ctx.lineTo(sd * 0.13 + 0.05 + ex, -0.07 + ey); ctx.stroke(); } }
        else {
          ctx.fillStyle = '#fff';
          for (const sd of [-1, 1]) { ctx.beginPath(); ctx.ellipse(sd * 0.13 + ex, -0.08 + ey, 0.075, 0.095, 0, 0, TAU); ctx.fill(); }
          ctx.fillStyle = '#1a1420';
          for (const sd of [-1, 1]) { ctx.beginPath(); ctx.arc(sd * 0.13 + ex * 1.5, -0.07 + ey * 1.5, 0.042, 0, TAU); ctx.fill(); }
          ctx.fillStyle = '#fff';
          for (const sd of [-1, 1]) { ctx.beginPath(); ctx.arc(sd * 0.13 + ex * 1.5 - 0.015, -0.085 + ey * 1.5, 0.014, 0, TAU); ctx.fill(); }
        }
        ctx.beginPath(); ctx.arc(ex, 0.02 + ey, 0.05, Math.PI * 0.15, Math.PI * 0.85); ctx.stroke();
      }
    };
    const fs = this.faceSt[shape];
    if (fs.prev && fs.k < 1) { const ga = ctx.globalAlpha; ctx.globalAlpha = ga * (1 - fs.k); drawFace(fs.prev.face, fs.prev.idle); ctx.globalAlpha = ga * fs.k; drawFace(face, idle); ctx.globalAlpha = ga; }
    else drawFace(face, idle);
    // 印（色だけでなく形で見分ける）
    ctx.fillStyle = 'rgba(255,255,255,0.95)'; ctx.strokeStyle = 'rgba(255,255,255,0.95)';
    if (mark === 'tri') { ctx.beginPath(); ctx.moveTo(0, 0.14); ctx.lineTo(0.1, 0.32); ctx.lineTo(-0.1, 0.32); ctx.closePath(); ctx.fill(); }
    else { ctx.lineWidth = 0.045; ctx.beginPath(); ctx.arc(0, 0.24, 0.07, 0, TAU); ctx.stroke(); }
    // ミスの頭上の星（3 つが回る）
    if (face === 'hurt') {
      ctx.save(); ctx.rotate(-(sway + lean + spin));
      for (let i = 0; i < 3; i++) {
        const a = this.t * 5 + (i / 3) * TAU, x = Math.cos(a) * 0.38, y = -0.62 + Math.sin(a) * 0.12;
        ctx.save(); ctx.translate(x, y); ctx.rotate(this.t * 6); ctx.fillStyle = '#ffe14d'; ctx.strokeStyle = 'rgba(80,60,0,0.6)'; ctx.lineWidth = 0.015;
        ctx.beginPath(); for (let k = 0; k < 10; k++) { const r = k % 2 ? 0.045 : 0.1, b = -Math.PI / 2 + (k / 10) * TAU; ctx.lineTo(Math.cos(b) * r, Math.sin(b) * r); } ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
      }
      ctx.restore();
    }
    // 大喜び（8 匹以上）: 頭のまわりを金と白のきらめき 5 つが回る
    if (face === 'happy' && this.joy && this.joy.big && this.mood.happy > 0) {
      ctx.save(); ctx.rotate(-(sway + lean + spin)); const kk = Math.min(1, this.mood.happy * 3);
      for (let i = 0; i < 5; i++) { const a = this.t * 4 + (i / 5) * TAU, x = Math.cos(a) * 0.62, y = -0.25 + Math.sin(a) * 0.32, r = (i % 2 ? 0.07 : 0.1) * kk;
        ctx.fillStyle = i % 2 ? '#ffffff' : '#ffe14d'; ctx.beginPath(); for (let q = 0; q < 8; q++) { const rr = q % 2 ? r * 0.35 : r, b = (q / 8) * TAU; ctx.lineTo(x + Math.cos(b) * rr, y + Math.sin(b) * rr); } ctx.closePath(); ctx.fill(); }
      ctx.restore();
    }
    // 首かしげの「？」（頭の上でゆれる。字は回さない）
    if (face === 'puzzled') {
      ctx.save(); ctx.rotate(-(sway + lean + spin));
      const k = Math.min(1, (2.4 - this.mood.puzzle) * 4), side = shape === 'round' ? 1 : -1;
      ctx.translate(side * 0.34, -0.8 + Math.sin(this.t * 5) * 0.04); ctx.scale(k, k);
      ctx.font = '900 0.6px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.lineWidth = 0.09; ctx.strokeStyle = 'rgba(40,25,10,0.85)'; ctx.fillStyle = '#ffe9a8';
      ctx.strokeText('？', 0, 0); ctx.fillText('？', 0, 0); ctx.restore();
    }
    // 頭の飾り（アカネの葉っぱ・ソラのアンテナ）: 根もとを軸に、ばねで遅れて揺れる。進むと後ろへなびき、止まると揺り戻して静まる（見た目だけ）
    this.wob = this.wob || {};
    const wb = (this.wob[shape] = this.wob[shape] || makeWobble());
    const hop = this._lift ? -Math.sign(vx || 1) * 0.25 : 0;
    const lk = this.landKick, ki = shape === 'round' ? 0 : 1; if (lk && lk[ki]) { wb.w += LAND_KICK * (vx < 0 ? -1 : 1); lk[ki] = 0; } // 着地で飾りが前へお辞儀して揺り戻す
    const wa = stepWobble(wb, -vx * 60 * 0.08 + hop - lean * 0.5 + windAt(this.t || t, this.theme, ki * 2.1), this.lastDt || 0.016); // 風でかすかにそよぐ
    ctx.save(); ctx.translate(0, -0.37); ctx.rotate(wa); ctx.translate(0, 0.37);
    if (shape === 'round') { ctx.fillStyle = '#4fbf5a'; ctx.beginPath(); ctx.ellipse(0.06, -0.47, 0.07, 0.15, 0.6, 0, TAU); ctx.fill(); }
    else { ctx.fillStyle = '#ffe48a'; ctx.beginPath(); ctx.arc(0, -0.45, 0.07, 0, TAU); ctx.fill(); ctx.fillRect(-0.015, -0.45, 0.03, 0.08); }
    ctx.restore();
    ctx.restore();
  }
  drawRed(ctx, p, o, t, pw, bl, face) { this.drawPlayerBase(ctx, p, o, t, pw, bl, '#ff5a5f', '#8e1c24', 'round', 'tri', face); }
  drawBlue(ctx, p, o, t, pw, bl, face) { this.drawPlayerBase(ctx, p, o, t, pw, bl, '#4aa8ff', '#13417e', 'square', 'ring', face); }

  drawMush(ctx, p, m, t, look = { d: 99, lx: 0 }) {
    const happy = !!look.happy, scared = !happy && look.d < 2.2, call = look.role === 'call', walk = look.role === 'walk', hope = !happy && !!look.hope;
    const fv = 0.82 + 0.36 * ((m.id * 0.618) % 1), av = 0.8 + 0.4 * ((m.id * 0.377 + 0.5) % 1); // 1 匹ずつ跳ねの速さ・高さを変える（全員そろって跳ねない）
    const hop = happy ? 0 : Math.abs(Math.sin(t * (scared || walk ? 7 : call ? 5 : hope ? 6 : 3.2 * fv) + m.id * 1.7)) * (scared || walk ? 0.16 : call ? 0.18 : hope ? 0.15 : 0.12 * av);
    const caps = [['#ff6b4a', '#9c2a1a'], ['#ffa94a', '#a5521a'], ['#e85d8c', '#86203f']];
    const [c1, c2] = caps[m.id % 3];
    ctx.save(); ctx.translate(p.x, p.y); ctx.scale(1.25, 1.25); // 通常の画面でも表情が読めるよう少し大きく（判定は変えない）
    if (!happy) { ctx.fillStyle = 'rgba(0,0,0,0.28)'; ctx.beginPath(); ctx.ellipse(0.04, 0.2, 0.26 - hop * 0.6, 0.1, 0, 0, TAU); ctx.fill(); } // お別れの跳ねる間は影を地面に別に描く
    ctx.translate(0, -hop);
    if (!happy) { const ga = gustAt(this.t || t, this.theme, p.x); ctx.translate(0, 0.21); ctx.rotate(ga); ctx.translate(0, -0.21); } // 庭を渡る風で足もとからそよぐ（植物と同じ風）
    const sq = 1 + (0.12 - hop) * 0.5;
    ctx.scale(sq, 2 - sq);
    ctx.fillStyle = '#fff1d6'; roundRect(ctx, -0.13, -0.05, 0.26, 0.26, 0.09); ctx.fill();
    const lx = look.lx * 0.02, wink = ((t * 0.8 + m.id * 0.37) % 2.9) < 0.1;
    if (happy || call) {
      // 捕まえてもらえてうれしい顔（なかまよびで呼ぶ子も同じ笑顔）: ∩ の目と大きく開いた口
      ctx.strokeStyle = '#2a1a14'; ctx.lineWidth = 0.02; ctx.lineCap = 'round';
      for (const sd of [-1, 1]) { ctx.beginPath(); ctx.arc(sd * 0.055, 0.08, 0.024, Math.PI, 0); ctx.stroke(); }
      const co = call ? chantOpen(t, m.id * 0.37) : 1; /* 呼ぶ子は「あつまれ〜」の 4 音節で口を開け閉め */ ctx.fillStyle = '#7a2a1e'; ctx.beginPath(); ctx.ellipse(0, 0.115, 0.035, 0.035 * co, 0, 0, Math.PI); ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(255,120,120,0.55)'; for (const sd of [-1, 1]) { ctx.beginPath(); ctx.ellipse(sd * 0.095, 0.12, 0.025, 0.016, 0, 0, TAU); ctx.fill(); }
    } else if (hope) {
      // 予告の形に入った子: きらきらの大きな黒目（白い光 2 つ）と、開いたにっこり口で「つかまえて〜」
      for (const sd of [-1, 1]) {
        ctx.fillStyle = '#2a1a14'; ctx.beginPath(); ctx.arc(sd * 0.055 + lx, 0.068, 0.034, 0, TAU); ctx.fill();
        ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(sd * 0.055 + lx - 0.011, 0.056, 0.012, 0, TAU); ctx.fill(); ctx.beginPath(); ctx.arc(sd * 0.055 + lx + 0.012, 0.08, 0.006, 0, TAU); ctx.fill();
      }
      ctx.fillStyle = '#7a2a1e'; ctx.beginPath(); ctx.ellipse(lx, 0.115, 0.03, 0.026, 0, 0, Math.PI); ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(255,120,120,0.55)'; for (const sd of [-1, 1]) { ctx.beginPath(); ctx.ellipse(sd * 0.095, 0.12, 0.025, 0.016, 0, 0, TAU); ctx.fill(); }
    } else if (scared) {
      ctx.fillStyle = '#fff'; for (const sd of [-1, 1]) { ctx.beginPath(); ctx.arc(sd * 0.055 + lx, 0.065, 0.04, 0, TAU); ctx.fill(); }
      ctx.fillStyle = '#2a1a14'; for (const sd of [-1, 1]) { ctx.beginPath(); ctx.arc(sd * 0.055 + lx * 1.6, 0.065, 0.018, 0, TAU); ctx.fill(); }
      ctx.beginPath(); ctx.ellipse(lx, 0.14, 0.022, 0.03, 0, 0, TAU); ctx.fill();
    } else if (wink) {
      ctx.strokeStyle = '#2a1a14'; ctx.lineWidth = 0.018; for (const sd of [-1, 1]) { ctx.beginPath(); ctx.moveTo(sd * 0.055 - 0.022, 0.07); ctx.lineTo(sd * 0.055 + 0.022, 0.07); ctx.stroke(); }
    } else {
      ctx.fillStyle = '#2a1a14'; for (const sd of [-1, 1]) { ctx.beginPath(); ctx.arc(sd * 0.055 + lx, 0.07, 0.026, 0, TAU); ctx.fill(); }
      ctx.strokeStyle = '#2a1a14'; ctx.lineWidth = 0.014; ctx.beginPath(); ctx.arc(lx, 0.11, 0.022, 0.2, Math.PI - 0.2); ctx.stroke();
    }
    const gr = ctx.createRadialGradient(-0.08, -0.18, 0.02, 0, -0.06, 0.32);
    gr.addColorStop(0, '#fff'); gr.addColorStop(0.25, c1); gr.addColorStop(1, c2);
    ctx.fillStyle = gr; ctx.beginPath(); ctx.ellipse(0, -0.06, 0.3, 0.22, 0, Math.PI, 0); ctx.closePath();
    // かさの濃い縁どり: 1・2 型の色覚では橙・黄のかさが芝と近い色になる（color-audit で ΔE 12〜15）ので、明るさの差で形を出す（3D と同じ考え）
    ctx.strokeStyle = this.theme === 'moon' ? 'rgba(200,215,240,0.9)' : 'rgba(58,36,20,0.9)'; ctx.lineWidth = 0.075; ctx.stroke();
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    for (const [x, y, r] of [[-0.14, -0.13, 0.045], [0.04, -0.2, 0.055], [0.17, -0.1, 0.04]]) { ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); }
    if (call || walk) { // 呼ぶ子は ♪ が 2 つ上がり、寄る子は進む向きのうしろに小さな ♪
      ctx.fillStyle = '#ffd27a'; ctx.strokeStyle = 'rgba(60,30,10,0.7)'; ctx.lineWidth = 0.04; ctx.font = 'bold 0.38px sans-serif'; ctx.textAlign = 'center';
      const notes = call ? [0, 0.5] : [0];
      for (const k of notes) { const u = (t * 0.9 + k + m.id * 0.13) % 1, x = (call ? 0.26 - k * 0.52 : -look.lx * 0.34) + Math.sin(u * 6) * 0.05, y = -0.34 - u * 0.4; ctx.globalAlpha = 1 - u * 0.75; ctx.strokeText('♪', x, y); ctx.fillText('♪', x, y); }
      ctx.globalAlpha = 1;
    }
    if (hope) { // かさの上で交互に光る 4 つ角のきらめき（顔が小さい画面でも「つかまえて〜」が分かるように）
      for (const [k, x, y] of [[0, -0.22, -0.34], [1, 0.24, -0.3]]) {
        const a = 0.5 + 0.5 * Math.sin(t * 9 + k * Math.PI + m.id), r = 0.06 + 0.06 * a;
        ctx.fillStyle = `rgba(255,236,140,${0.55 + 0.45 * a})`; ctx.beginPath();
        for (let q = 0; q < 8; q++) { const ang = q * Math.PI / 4, rr = q % 2 ? r * 0.3 : r; ctx.lineTo(x + Math.cos(ang) * rr, y + Math.sin(ang) * rr); }
        ctx.closePath(); ctx.fill();
      }
    }
    if (scared) { ctx.fillStyle = 'rgba(140,210,255,0.95)'; ctx.beginPath(); ctx.moveTo(0.25, -0.12); ctx.quadraticCurveTo(0.31, -0.02, 0.25, 0.0); ctx.quadraticCurveTo(0.19, -0.02, 0.25, -0.12); ctx.fill(); }
    ctx.restore();
  }

  drawBeetle(ctx, p, h, t, ph = 0) {
    ctx.save(); ctx.translate(p.x, p.y);
    ctx.fillStyle = 'rgba(0,0,0,0.32)'; ctx.beginPath(); ctx.ellipse(0.07, 0.18, 0.44, 0.24, 0, 0, TAU); ctx.fill();
    ctx.rotate(h + Math.PI / 2);
    // 脚
    ctx.strokeStyle = '#2a1636'; ctx.lineWidth = 0.05; ctx.lineCap = 'round';
    // 三脚歩行（shared/anim/gait.js）: 進んだ距離で 2 組が交互に動く。持ち上げた脚は少し内側へ縮め、地面に着いた脚は滑らずに後ろへ
    for (let i = 0; i < 3; i++) for (const s of [-1, 1]) { const l = tripodLeg(ph, i, s, undefined, this._legFade ?? 1); ctx.beginPath(); ctx.moveTo(s * 0.15, -0.12 + i * 0.13); ctx.lineTo(s * (0.4 - 0.07 * l.lift), -0.18 + i * 0.16 - l.pos); ctx.stroke(); }
    // とげ
    ctx.fillStyle = '#ffd1f0';
    for (let i = 0; i < 9; i++) { const a = (i / 9) * TAU; ctx.beginPath(); ctx.moveTo(Math.cos(a) * 0.26, Math.sin(a) * 0.33); ctx.lineTo(Math.cos(a + 0.18) * 0.4, Math.sin(a + 0.18) * 0.47); ctx.lineTo(Math.cos(a + 0.36) * 0.26, Math.sin(a + 0.36) * 0.33); ctx.fill(); }
    const gr = ctx.createRadialGradient(-0.08, -0.1, 0.03, 0, 0, 0.4);
    gr.addColorStop(0, '#d38cff'); gr.addColorStop(0.5, '#7a2fb0'); gr.addColorStop(1, '#311046');
    ctx.fillStyle = gr; ctx.beginPath(); ctx.ellipse(0, 0, 0.3, 0.37, 0, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.lineWidth = 0.03; ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.25)'; ctx.beginPath(); ctx.moveTo(0, -0.3); ctx.lineTo(0, 0.34); ctx.stroke();
    // 憎めない悪役の顔: 大きな白目・黒目・への字の眉（進む向きの先に顔）
    for (const sd of [-1, 1]) {
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.ellipse(sd * 0.1, -0.24, 0.075, 0.085, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = '#1a0a24'; ctx.beginPath(); ctx.arc(sd * 0.1, -0.27, 0.042, 0, TAU); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(sd * 0.1 - 0.013, -0.285, 0.013, 0, TAU); ctx.fill();
      ctx.strokeStyle = '#1a0a24'; ctx.lineWidth = 0.03; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(sd * 0.17, -0.35); ctx.lineTo(sd * 0.04, -0.32); ctx.stroke();
    }
    ctx.restore();
  }

  drawBurr(ctx, p, h, t, roll = t * 2.4, bobA = 0) {
    ctx.save(); ctx.translate(p.x, p.y);
    ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.beginPath(); ctx.ellipse(0.06, 0.24, 0.36, 0.16, 0, 0, TAU); ctx.fill();
    const fl = burrBob(t, bobA); /* 速く転がるほど速く揺れる */
    ctx.translate(0, -0.08 + fl);
    ctx.save(); ctx.rotate(roll);
    ctx.fillStyle = '#ff9a3c';
    for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; ctx.beginPath(); ctx.moveTo(Math.cos(a - 0.2) * 0.22, Math.sin(a - 0.2) * 0.22); ctx.lineTo(Math.cos(a) * 0.46, Math.sin(a) * 0.46); ctx.lineTo(Math.cos(a + 0.2) * 0.22, Math.sin(a + 0.2) * 0.22); ctx.fill(); }
    ctx.restore();
    const gr = ctx.createRadialGradient(-0.07, -0.08, 0.02, 0, 0, 0.3);
    gr.addColorStop(0, '#ffe08a'); gr.addColorStop(0.45, '#ff5a2a'); gr.addColorStop(1, '#7a1408');
    ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(0, 0, 0.27, 0, TAU); ctx.fill();
    // 怒った目（追ってくる向きを見る）
    const ex = Math.cos(h) * 0.05, ey = Math.sin(h) * 0.05;
    ctx.fillStyle = '#fff'; for (const s of [-1, 1]) { ctx.beginPath(); ctx.ellipse(s * 0.1 + ex, -0.02 + ey, 0.06, 0.05, 0, 0, TAU); ctx.fill(); }
    ctx.fillStyle = '#200'; for (const s of [-1, 1]) { ctx.beginPath(); ctx.arc(s * 0.1 + ex * 1.6, -0.01 + ey * 1.6, 0.03, 0, TAU); ctx.fill(); }
    ctx.strokeStyle = '#3a0800'; ctx.lineWidth = 0.035; for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(s * 0.18, -0.1); ctx.lineTo(s * 0.04, -0.06); ctx.stroke(); }
    ctx.restore();
  }

  drawPlant(ctx, p, t) {
    ctx.save(); ctx.translate(p.x, p.y);
    ctx.fillStyle = '#6b4a2e'; ctx.beginPath(); ctx.ellipse(0, 0.1, 0.36, 0.16, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.beginPath(); ctx.ellipse(-0.08, 0.05, 0.16, 0.05, 0, 0, TAU); ctx.fill();
    const sway = gustAt(this.t || t, this.theme, p.x) / 0.4; // 庭を渡る風（キノコの子と同じ向き。前は 1 本ずつ別々の sin）
    if (p.grow === 0) { ctx.fillStyle = '#c9a06a'; ctx.beginPath(); ctx.ellipse(0, 0.05, 0.06, 0.04, 0, 0, TAU); ctx.fill(); }
    else {
      const s = p.grow === 1 ? 0.6 : 1;
      ctx.rotate(sway * 0.4); ctx.scale(s, s);
      ctx.strokeStyle = '#2f7d32'; ctx.lineWidth = 0.06; ctx.beginPath(); ctx.moveTo(0, 0.08); ctx.quadraticCurveTo(0.05, -0.3, 0, -0.55); ctx.stroke();
      ctx.fillStyle = '#5ccf5a';
      for (const sd of [-1, 1]) { ctx.beginPath(); ctx.ellipse(sd * 0.17, -0.18, 0.18, 0.08, sd * -0.5, 0, TAU); ctx.fill(); }
      if (p.grow === 2) {
        const bloom = 1 + Math.sin(t * 3 + p.id) * 0.06;
        ctx.translate(0, -0.6); ctx.scale(bloom, bloom);
        ctx.fillStyle = '#ff8fc8';
        for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU + t * 0.3; ctx.beginPath(); ctx.ellipse(Math.cos(a) * 0.16, Math.sin(a) * 0.16, 0.13, 0.08, a, 0, TAU); ctx.fill(); }
        ctx.fillStyle = '#ffe14d'; ctx.beginPath(); ctx.arc(0, 0, 0.1, 0, TAU); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.beginPath(); ctx.arc(-0.03, -0.03, 0.035, 0, TAU); ctx.fill();
      } else { ctx.fillStyle = '#a6f58a'; ctx.beginPath(); ctx.ellipse(0, -0.6, 0.07, 0.11, 0, 0, TAU); ctx.fill(); }
    }
    ctx.restore();
  }

  // 月光花（この作品のオリジナル）: 青く光る 5 枚の花びらと三日月の芯。摘むと土だけ残る
  drawBloom(ctx, b, t) {
    ctx.save(); ctx.translate(b.x, b.y);
    ctx.fillStyle = '#4b3a5a'; ctx.beginPath(); ctx.ellipse(0, 0.12, 0.3, 0.13, 0, 0, TAU); ctx.fill();
    if (b.alive) {
      const pulse = 0.75 + 0.25 * Math.sin(t * 3);
      const gl = ctx.createRadialGradient(0, -0.2, 0, 0, -0.2, 0.9); gl.addColorStop(0, `rgba(140,200,255,${0.55 * pulse})`); gl.addColorStop(1, 'rgba(140,200,255,0)');
      ctx.fillStyle = gl; ctx.beginPath(); ctx.arc(0, -0.2, 0.9, 0, TAU); ctx.fill();
      ctx.strokeStyle = '#3d8a7a'; ctx.lineWidth = 0.05; ctx.beginPath(); ctx.moveTo(0, 0.1); ctx.lineTo(0, -0.2); ctx.stroke();
      ctx.translate(0, -0.25); ctx.rotate(t * 0.4);
      for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU; ctx.fillStyle = '#9fd4ff'; ctx.beginPath(); ctx.ellipse(Math.cos(a) * 0.15, Math.sin(a) * 0.15, 0.14, 0.075, a, 0, TAU); ctx.fill(); }
      ctx.fillStyle = '#fff6c8'; ctx.beginPath(); ctx.arc(0, 0, 0.085, 0, TAU); ctx.fill();
      ctx.fillStyle = '#9fd4ff'; ctx.beginPath(); ctx.arc(0.035, -0.02, 0.07, 0, TAU); ctx.fill(); // 三日月の芯
    }
    ctx.restore();
  }

  bakeMotifs(c, g) {
    const { spots, rng } = motifSpots(g.def);
    for (const m of spots) this.motif(c, m.kind, m.x, m.y, rng);
  }

  // 目印の小さな動き（見た目だけ。時刻から決まるので状態を持たない）: 綿毛が飛ぶ・花びらと落ち葉が舞う・
  // 葦と小石のまわりに水の輪・星の花がきらめく・クローバーをてんとう虫が歩く。苔の岩と飛び石は動かない
  drawMotifLife(ctx, g, t) {
    if (this._motifKey !== g.def.number) { this._motifKey = g.def.number; this._motifs = motifSpots(g.def).spots; }
    const S = 1.6;
    ctx.save();
    this._motifs.forEach((m, j) => {
      const ph = j * 1.37;
      if (m.kind === 'puffs') for (let i = 0; i < 4; i++) {
        const u = ((t + ph + i * 1.1) / 4.4) % 1, x = m.x + (i - 1.5) * 0.4 + u * 2.6, y = m.y - 0.2 - u * 1.4 + Math.sin(u * 9 + i) * 0.12;
        ctx.globalAlpha = Math.sin(u * Math.PI) * 0.9; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 0.018;
        for (let k = 0; k < 6; k++) { const a = (k / 6) * TAU; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * 0.09, y + Math.sin(a) * 0.09); ctx.stroke(); }
      } else if (m.kind === 'petals' || m.kind === 'leaves') for (let i = 0; i < 3; i++) {
        const u = ((t + ph + i * 1.6) / 4.8) % 1, x = m.x + (i - 1) * 0.7 + Math.sin(u * 7 + i) * 0.35, y = m.y - 1.2 + u * 1.6, a = u * 9 + i;
        ctx.globalAlpha = Math.sin(u * Math.PI); ctx.fillStyle = m.kind === 'petals' ? '#ffc4d8' : ['#e68c32', '#c85a28', '#e6be46'][i];
        ctx.beginPath(); ctx.ellipse(x, y, (m.kind === 'petals' ? 0.12 : 0.18) * Math.abs(Math.cos(a)) + 0.02, m.kind === 'petals' ? 0.07 : 0.09, a * 0.3, 0, TAU); ctx.fill();
      } else if (m.kind === 'reeds' || m.kind === 'pebbles') for (let i = 0; i < 2; i++) {
        const u = ((t + ph + i * 1.3) / 2.6) % 1, x = m.x + (i ? 0.5 : -0.4) * S, y = m.y + (i ? -0.2 : 0.35) * S;
        ctx.globalAlpha = (1 - u) * 0.6; ctx.strokeStyle = '#e8f6ff'; ctx.lineWidth = 0.035;
        ctx.beginPath(); ctx.ellipse(x, y, 0.1 + u * 0.6, (0.1 + u * 0.6) * 0.45, 0, 0, TAU); ctx.stroke();
      } else if (m.kind === 'star') for (let i = 0; i < 4; i++) {
        const u = ((t * 0.9 + ph + i * 0.7) % 2.8) / 0.7; if (u > 1) continue;
        const x = m.x + Math.cos(i * 2.1 + j) * 0.8, y = m.y + Math.sin(i * 2.1 + j) * 0.55, r = Math.sin(u * Math.PI) * 0.28;
        ctx.globalAlpha = Math.sin(u * Math.PI); ctx.fillStyle = '#fffbe0';
        ctx.beginPath(); for (let k = 0; k < 8; k++) { const a = (k / 8) * TAU, rr = k % 2 ? r * 0.18 : r; ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } ctx.closePath(); ctx.fill();
      } else if (m.kind === 'clover') {
        // てんとう虫が群れのまわりをゆっくり歩く
        const a = t * 0.35 + ph, x = m.x + Math.cos(a) * 0.9, y = m.y + Math.sin(a) * 0.6, h = a + Math.PI / 2;
        ctx.globalAlpha = 1; ctx.save(); ctx.translate(x, y); ctx.rotate(h);
        ctx.fillStyle = '#d8302a'; ctx.beginPath(); ctx.ellipse(0, 0, 0.12, 0.1, 0, 0, TAU); ctx.fill();
        ctx.fillStyle = '#1a1a1a'; ctx.beginPath(); ctx.arc(0.11, 0, 0.055, 0, TAU); ctx.fill();
        ctx.fillRect(-0.12, -0.006, 0.22, 0.012);
        for (const [dx, dy] of [[-0.04, -0.05], [-0.04, 0.05], [0.03, -0.045], [0.03, 0.045]]) { ctx.beginPath(); ctx.arc(dx, dy, 0.022, 0, TAU); ctx.fill(); }
        ctx.restore();
      }
    });
    ctx.restore();
  }

  motif(c, kind, x, y, r) {
    c.save(); c.translate(x, y); c.scale(1.6, 1.6); // 離れて見ても形がわかる大きさ
    const blob = (bx, by, rx, ry, a, col) => { c.fillStyle = col; c.beginPath(); c.ellipse(bx, by, rx, ry, a, 0, TAU); c.fill(); };
    if (kind === 'stones') { // 飛び石の小道（平たい灰色の楕円が弧に並ぶ）
      const a0 = r.next() * TAU;
      for (let i = 0; i < 5; i++) { const u = (i - 2) * 0.62, px = Math.cos(a0) * u + Math.sin(u) * 0.25, py = Math.sin(a0) * u; blob(px + 0.03, py + 0.05, 0.27, 0.17, a0, 'rgba(30,50,25,0.25)'); blob(px, py, 0.27, 0.17, a0, 'rgba(196,196,180,0.55)'); }
    } else if (kind === 'clover') { // クローバーの群れ（ひとつだけ四つ葉）
      for (let i = 0; i < 9; i++) { const px = (r.next() - 0.5) * 1.4, py = (r.next() - 0.5) * 1.0, n = i === 0 ? 4 : 3; for (let k = 0; k < n; k++) { const a = (k / n) * TAU + i; blob(px + Math.cos(a) * 0.07, py + Math.sin(a) * 0.07, 0.075, 0.06, a, i === 0 ? 'rgba(150,230,110,0.9)' : 'rgba(70,150,60,0.75)'); } }
    } else if (kind === 'puffs') { // たんぽぽの綿毛
      for (let i = 0; i < 4; i++) { const px = (r.next() - 0.5) * 1.6, py = (r.next() - 0.5) * 1.1; c.strokeStyle = 'rgba(70,120,50,0.6)'; c.lineWidth = 0.025; c.beginPath(); c.moveTo(px, py + 0.3); c.lineTo(px, py); c.stroke(); for (let k = 0; k < 12; k++) { const a = (k / 12) * TAU; c.strokeStyle = 'rgba(255,255,255,0.7)'; c.lineWidth = 0.012; c.beginPath(); c.moveTo(px, py); c.lineTo(px + Math.cos(a) * 0.14, py + Math.sin(a) * 0.14); c.stroke(); } blob(px, py, 0.03, 0.03, 0, 'rgba(255,255,240,0.9)'); }
    } else if (kind === 'petals') { // 散った桜の花びら
      for (let i = 0; i < 14; i++) { const px = (r.next() - 0.5) * 2, py = (r.next() - 0.5) * 1.4; blob(px, py, 0.08, 0.045, r.next() * TAU, 'rgba(255,190,210,0.8)'); }
    } else if (kind === 'reeds') { // 水辺の葦と蒲の穂
      for (let i = 0; i < 7; i++) { const px = (i - 3) * 0.13 + (r.next() - 0.5) * 0.06, h = 0.5 + r.next() * 0.35, lean = (r.next() - 0.5) * 0.25; c.strokeStyle = 'rgba(80,120,60,0.8)'; c.lineWidth = 0.03; c.beginPath(); c.moveTo(px, 0.2); c.quadraticCurveTo(px + lean * 0.5, 0.2 - h * 0.5, px + lean, 0.2 - h); c.stroke(); if (i % 2) blob(px + lean, 0.2 - h + 0.06, 0.035, 0.09, lean, 'rgba(130,80,40,0.9)'); }
    } else if (kind === 'pebbles') { // 小石の浅瀬
      for (let i = 0; i < 12; i++) { const px = (r.next() - 0.5) * 1.6, py = (r.next() - 0.5) * 1.0; blob(px, py, 0.06 + r.next() * 0.06, 0.04 + r.next() * 0.04, r.next() * TAU, ['rgba(170,175,185,0.6)', 'rgba(140,130,120,0.6)', 'rgba(200,200,190,0.6)'][i % 3]); }
    } else if (kind === 'leaves') { // 落ち葉
      for (let i = 0; i < 9; i++) { const px = (r.next() - 0.5) * 1.8, py = (r.next() - 0.5) * 1.2, a = r.next() * TAU; blob(px, py, 0.13, 0.065, a, ['rgba(230,140,50,0.75)', 'rgba(200,90,40,0.75)', 'rgba(230,190,70,0.75)'][i % 3]); c.strokeStyle = 'rgba(90,50,20,0.5)'; c.lineWidth = 0.012; c.beginPath(); c.moveTo(px - Math.cos(a) * 0.13, py - Math.sin(a) * 0.13); c.lineTo(px + Math.cos(a) * 0.13, py + Math.sin(a) * 0.13); c.stroke(); }
    } else if (kind === 'moss') { // 苔むした平たい岩
      blob(0.04, 0.06, 0.5, 0.26, 0.2, 'rgba(20,30,20,0.3)'); blob(0, 0, 0.5, 0.26, 0.2, 'rgba(120,125,130,0.6)'); for (let i = 0; i < 6; i++) blob((r.next() - 0.5) * 0.7, (r.next() - 0.6) * 0.3, 0.12, 0.06, 0.2, 'rgba(90,160,80,0.7)');
    } else if (kind === 'star') { // 星の形の小さな白い花（夜に咲く）
      for (let i = 0; i < 6; i++) { const px = (r.next() - 0.5) * 1.6, py = (r.next() - 0.5) * 1.1; c.fillStyle = 'rgba(255,255,230,0.85)'; c.beginPath(); for (let k = 0; k < 10; k++) { const a = (k / 10) * TAU - Math.PI / 2, rr = k % 2 ? 0.04 : 0.1; c.lineTo(px + Math.cos(a) * rr, py + Math.sin(a) * rr); } c.closePath(); c.fill(); }
    }
    c.restore();
  }

  // ばね草（この作品のオリジナル）: くるくる巻いた若草色のばねに双葉。踏まれると縮んで伸びる
  drawSpring(ctx, s, t) {
    const used = s.cool > 0 ? s.cool / Math.round(C.springCoolSec * 60) : 0; // 1 → 0
    const k = used > 0 ? 1 - ringOut((1 - used) * C.springCoolSec, SPRING_BOING) : 1 + Math.sin(t * 2.4 + s.id) * 0.04; // 乗ると縮んでから伸びて、ぼよんと戻る
    ctx.save(); ctx.translate(s.x, s.y);
    ctx.fillStyle = 'rgba(40,70,20,0.35)'; ctx.beginPath(); ctx.ellipse(0, 0.12, 0.42, 0.17, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#5c8f2e'; ctx.beginPath(); ctx.ellipse(0, 0.1, 0.32, 0.12, 0, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#9fe05a'; ctx.lineWidth = 0.075; ctx.lineCap = 'round';
    const top = -0.62 * k;
    ctx.beginPath();
    for (let i = 0; i <= 40; i++) { const u = i / 40, y = 0.08 + (top - 0.08) * u, x = Math.sin(u * TAU * 3) * 0.17; if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); }
    ctx.stroke();
    ctx.translate(0, top);
    ctx.fillStyle = '#c8f57a';
    for (const sd of [-1, 1]) { ctx.beginPath(); ctx.ellipse(sd * 0.17, -0.05, 0.19, 0.09, sd * -0.5, 0, TAU); ctx.fill(); }
    ctx.fillStyle = '#ffe27a'; ctx.beginPath(); ctx.arc(0, -0.03, 0.06, 0, TAU); ctx.fill();
    ctx.restore();
  }

  // 夕暮れの池の流れ（オリジナルの仕掛け）: 水の帯と、流れる向きへ動く「く」の字
  drawStream(ctx, st, t) {
    ctx.save();
    roundRect(ctx, st.x, st.y, st.w, st.h, 0.4);
    ctx.fillStyle = 'rgba(70,150,210,0.30)'; ctx.fill();
    ctx.strokeStyle = 'rgba(190,230,255,0.45)'; ctx.lineWidth = 0.05; ctx.stroke();
    ctx.clip();
    const along = st.dx !== 0, len = along ? st.w : st.h, cross = along ? st.h : st.w;
    const dir = (st.dx || st.dy) > 0 ? 1 : -1, ofs = ((t * 1.6) % 1.2) * dir;
    ctx.strokeStyle = 'rgba(225,245,255,0.6)'; ctx.lineWidth = 0.07; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (let a = -1.2; a < len + 1.2; a += 1.2) for (let c = 0.5; c < cross; c += 1.0) {
      const u = a + ofs, k = 0.22 * dir;
      ctx.beginPath();
      if (along) { const x = st.x + u, y = st.y + c; ctx.moveTo(x - k, y - 0.22); ctx.lineTo(x, y); ctx.lineTo(x - k, y + 0.22); }
      else { const x = st.x + c, y = st.y + u; ctx.moveTo(x - 0.22, y - k); ctx.lineTo(x, y); ctx.lineTo(x + 0.22, y - k); }
      ctx.stroke();
    }
    ctx.restore();
  }

  drawFrost(ctx, p, freezeT, t) {
    const a = Math.min(1, freezeT / 20);
    ctx.save(); ctx.translate(p.x, p.y);
    ctx.fillStyle = `rgba(170,220,255,${0.35 * a})`; ctx.strokeStyle = `rgba(230,245,255,${0.9 * a})`; ctx.lineWidth = 0.04;
    ctx.beginPath(); ctx.arc(0, -0.05, 0.5, 0, TAU); ctx.fill(); ctx.stroke();
    for (let i = 0; i < 6; i++) { const ang = (i / 6) * TAU + t * 0.5; ctx.beginPath(); ctx.moveTo(Math.cos(ang) * 0.38, -0.05 + Math.sin(ang) * 0.38); ctx.lineTo(Math.cos(ang) * 0.5, -0.05 + Math.sin(ang) * 0.5); ctx.stroke(); }
    ctx.restore();
  }

  drawChest(ctx, ch, t) {
    const open = Math.min(1, ch.t / 48);
    ctx.save(); ctx.translate(ch.x, ch.y);
    const hop = ch.t < 48 ? Math.abs(Math.sin((ch.t / 48) * Math.PI * 2)) * 0.25 * (1 - ch.t / 48) : 0; // 開く前に 2 回弾む
    const glow = ctx.createRadialGradient(0, -0.2, 0, 0, -0.2, 1.2);
    glow.addColorStop(0, `rgba(255,240,170,${0.55 * open})`); glow.addColorStop(1, 'rgba(255,240,170,0)');
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(0, -0.2, 1.2, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.beginPath(); ctx.ellipse(0.06, 0.32, 0.55, 0.18, 0, 0, TAU); ctx.fill();
    ctx.translate(0, -hop);
    const wood = ctx.createLinearGradient(0, -0.2, 0, 0.32); wood.addColorStop(0, '#b0733b'); wood.addColorStop(1, '#6a3d1a');
    ctx.fillStyle = wood; roundRect(ctx, -0.48, -0.12, 0.96, 0.44, 0.06); ctx.fill();
    ctx.fillStyle = '#ffd34d'; ctx.fillRect(-0.48, -0.02, 0.96, 0.06); ctx.fillRect(-0.06, -0.12, 0.12, 0.44);
    // ふた（開く）
    ctx.save(); ctx.translate(0, -0.12); ctx.scale(1, 1 - open * 1.7);
    ctx.fillStyle = '#c4874a'; ctx.beginPath(); ctx.moveTo(-0.48, 0); ctx.quadraticCurveTo(0, -0.42, 0.48, 0); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffd34d'; ctx.fillRect(-0.06, -0.3, 0.12, 0.3);
    ctx.restore();
    ctx.restore();
  }

  drawGem(ctx, p, mark, t) {
    const m = MARKS[mark];
    ctx.save(); ctx.translate(p.x, p.y - 0.1 + Math.sin(t * 4) * 0.06);
    ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.beginPath(); ctx.ellipse(0, 0.32, 0.22, 0.08, 0, 0, TAU); ctx.fill();
    const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, 0.6); glow.addColorStop(0, m.color + 'aa'); glow.addColorStop(1, m.color + '00');
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(0, 0, 0.6, 0, TAU); ctx.fill();
    ctx.scale(0.34, 0.34);
    ctx.beginPath(); m.pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath();
    ctx.fillStyle = m.color; ctx.fill(); ctx.lineWidth = 0.14; ctx.strokeStyle = '#fff'; ctx.stroke();
    ctx.restore();
  }

  drawBonus(ctx, g, t) {
    const b = g.bonus;
    if (b.type === 'memory' && b.showT > 0) {
      const s = b.spot, a = Math.min(1, b.showT / 30);
      ctx.save(); ctx.globalAlpha = a;
      const gl = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, 1.6); gl.addColorStop(0, 'rgba(255,245,170,0.9)'); gl.addColorStop(1, 'rgba(255,245,170,0)');
      ctx.fillStyle = gl; ctx.beginPath(); ctx.arc(s.x, s.y, 1.6, 0, TAU); ctx.fill();
      this.drawChest(ctx, { x: s.x, y: s.y, t: 0 }, t);
      ctx.restore();
    }
    if (b.type === 'precision' && b.k < b.def.targets.length) {
      const p = b.def.targets[b.k], r = Math.sqrt(b.def.maxArea / Math.PI);
      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.setLineDash([0.2, 0.15]); ctx.lineWidth = 0.05; ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
      ctx.restore();
      this.drawPlant(ctx, { x: p.x, y: p.y, grow: 2, id: b.k }, t);
    }
  }

  drawFx(ctx, f) {
    if (f.kind === 'bloomFx') { if (f.t < 0) return; const u = f.t / f.life, sc = Math.min(1, f.t / 0.35) * (u > 0.8 ? 1 - (u - 0.8) / 0.2 : 1); ctx.save(); ctx.translate(f.x, f.y); ctx.scale(sc, sc); ctx.rotate(f.t * 0.8); ctx.fillStyle = f.col; for (let k = 0; k < 5; k++) { const a = (k / 5) * TAU; ctx.beginPath(); ctx.ellipse(Math.cos(a) * 0.17, Math.sin(a) * 0.17, 0.15, 0.08, a, 0, TAU); ctx.fill(); } ctx.fillStyle = '#ffd34d'; ctx.beginPath(); ctx.arc(0, 0, 0.08, 0, TAU); ctx.fill(); ctx.restore(); return; }
    if (f.kind === 'rocket') {
      if (f.t < 0) return;
      const u = Math.min(1, f.t / f.rise), y = 18 + (f.y - 18) * (1 - (1 - u) * (1 - u));
      if (u < 1) { ctx.save(); ctx.strokeStyle = f.col; ctx.globalAlpha = 0.8; ctx.lineWidth = 0.09; ctx.beginPath(); ctx.moveTo(f.x, y); ctx.lineTo(f.x, y + 1.1); ctx.stroke(); ctx.restore(); }
      else if (!f.done) { f.done = true; this.spark(f.x, f.y, f.col); }
      return;
    }
    if (f.kind === 'ring') { const u = f.t / f.life; ctx.save(); ctx.strokeStyle = `rgba(${f.color},${1 - u})`; ctx.lineWidth = 0.18 * (1 - u) + 0.03; ctx.beginPath(); ctx.arc(f.x, f.y, 0.4 + u * 2.6, 0, TAU); ctx.stroke(); ctx.restore(); return; }
    if (f.kind === 'pillar') { const u = f.t / f.life; const a = u < 0.2 ? u / 0.2 : 1 - (u - 0.2) / 0.8; ctx.save(); const gr = ctx.createLinearGradient(0, f.y - 7, 0, f.y); gr.addColorStop(0, 'rgba(255,245,180,0)'); gr.addColorStop(1, `rgba(255,245,180,${0.55 * a})`); ctx.fillStyle = gr; ctx.fillRect(f.x - 0.55, f.y - 7, 1.1, 7); ctx.restore(); return; }
    const u = f.t / f.life;
    ctx.save();
    ctx.beginPath(); f.poly.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.closePath();
    if (f.kind === 'capture') {
      ctx.fillStyle = f.rich ? `rgba(255,248,200,${0.55 * (1 - u)})` : `rgba(255,255,255,${0.25 * (1 - u)})`; ctx.fill('evenodd');
      ctx.strokeStyle = `rgba(255,255,255,${1 - u})`; ctx.lineWidth = 0.08 + u * 0.3; ctx.lineJoin = 'round'; ctx.stroke();
    } else {
      // 宝が中にあるのに大きすぎる・ボーナスで大きすぎる: 形を点滅させ、白い点線で縁どり、縁どった「？／大」を出す
      const a = 0.5 * (1 - u) * (0.6 + 0.4 * Math.sin(f.t * 18));
      ctx.fillStyle = f.tooBig ? `rgba(255,170,90,${a})` : `rgba(90,220,255,${a})`; ctx.fill('evenodd');
      ctx.strokeStyle = `rgba(255,255,255,${0.9 * (1 - u)})`; ctx.lineWidth = 0.09; ctx.setLineDash([0.3, 0.22]); ctx.lineDashOffset = -f.t * 2; ctx.lineJoin = 'round'; ctx.stroke(); ctx.setLineDash([]);
      const c = centroid(f.poly);
      ctx.font = `800 1.5px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.lineWidth = 0.16; ctx.strokeStyle = `rgba(20,40,60,${0.8 * (1 - u)})`; ctx.strokeText(f.tooBig ? '大' : '？', c.x, c.y - u * 0.6);
      ctx.fillStyle = `rgba(255,255,255,${1 - u})`; ctx.fillText(f.tooBig ? '大' : '？', c.x, c.y - u * 0.6);
    }
    ctx.restore();
  }

  // 捕まえたもののお別れ（GHOST_SEC 秒、見た目だけ）: キノコの子はうれしい顔で 2 回跳ねてくるりと回り小さくなる。
  // 敵は目を回してぐるぐる回りながら縮んで消える。どちらも本物の絵で描く（以前は ★ の丸だった）
  drawGhost(ctx, gh, dt) {
    gh.t += dt;
    const u = Math.min(1, gh.t / GHOST_SEC);
    const shrink = u < 0.6 ? 1 : 1 - (u - 0.6) / 0.4;
    ctx.save(); ctx.globalAlpha = Math.min(1, shrink * 1.6);
    if (gh.kind === 'mush') {
      const hop = Math.abs(Math.sin(u * Math.PI * 2)) * 0.9 * (1 - u * 0.5) + u * 0.5;
      ctx.fillStyle = 'rgba(0,0,0,0.22)'; ctx.beginPath(); ctx.ellipse(gh.x + 0.05, gh.y + 0.25, 0.32 * shrink / (1 + hop), 0.12 * shrink / (1 + hop), 0, 0, TAU); ctx.fill(); // 影は地面に残し、高いほど小さく
      if (u < 0.7) { ctx.fillStyle = '#ff7a9a'; ctx.font = '800 0.3px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('♥', gh.x + 0.4, gh.y - hop - 0.55 - u * 0.4); }
      ctx.translate(gh.x, gh.y - hop); ctx.rotate(u > 0.5 ? (u - 0.5) * 2 * TAU : 0); ctx.scale(shrink, shrink);
      this.drawMush(ctx, { x: 0, y: 0 }, { id: gh.id }, 0, { d: 99, lx: 0, happy: true });
    } else {
      ctx.translate(gh.x, gh.y - u * 0.4); ctx.scale(shrink, shrink);
      const h = u * TAU * 3;
      if (gh.kind === 'patrol') this.drawBeetle(ctx, { x: 0, y: 0 }, h, 0); else this.drawBurr(ctx, { x: 0, y: 0 }, h, 0);
      // 目を回した印: 頭の上をまわる小さな渦
      ctx.strokeStyle = 'rgba(255,255,255,0.95)'; ctx.lineWidth = 0.04; ctx.lineCap = 'round';
      ctx.beginPath(); for (let i = 0; i <= 24; i++) { const a = i / 24 * TAU * 1.5 + u * 12, r = 0.04 + i * 0.006; const px = Math.cos(a) * r, py = -0.62 + Math.sin(a) * r * 0.6; i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); } ctx.stroke();
    }
    ctx.restore();
  }

  drawParticles(ctx, dt) {
    for (const p of this.parts) {
      p.life += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 6 * dt; p.vx *= 1 - dt * 2;
      const a = 1 - p.life / p.max;
      if (a <= 0) continue;
      ctx.globalAlpha = a; ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, TAU); ctx.fill();
    }
    ctx.globalAlpha = 1;
    this.parts = this.parts.filter((p) => p.life < p.max);
  }

  // 同じ場所に出たばかりの文字があれば、上へずらして重ねない
  stackPops() {
    for (let i = 1; i < this.pops.length; i++) {
      const p = this.pops[i];
      if (p.stacked) continue;
      p.stacked = true;
      for (let j = 0; j < i; j++) { const q = this.pops[j]; if (q.t < 0.8 && Math.abs(q.x - p.x) < 1.6 && Math.abs(q.y - p.y) < 0.9) p.y = q.y - 1.0; }
    }
  }

  drawPops(ctx, dt) {
    this.stackPops();
    ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const p of this.pops) {
      p.t += dt;
      const L = p.life || 1.2, u = p.t / L, a = u < 0.8 ? 1 : 1 - (u - 0.8) / 0.2;
      const y = p.y - 0.6 - Math.min(1, p.t / 1.2) * 0.8, s = 1 + Math.max(0, 0.3 - p.t) * 1.5;
      ctx.globalAlpha = Math.max(0, a);
      ctx.font = `900 ${0.75 * s}px system-ui, sans-serif`;
      ctx.lineWidth = 0.14; ctx.strokeStyle = 'rgba(20,10,0,0.75)'; ctx.strokeText(p.text, p.x, y);
      ctx.fillStyle = p.color || '#ffe27a'; ctx.fillText(p.text, p.x, y);
      if (p.sub) { ctx.font = `800 0.42px system-ui, sans-serif`; ctx.lineWidth = 0.1; ctx.strokeText(p.sub, p.x, y + 0.6); ctx.fillStyle = '#fff'; ctx.fillText(p.sub, p.x, y + 0.6); }
    }
    ctx.restore();
    this.pops = this.pops.filter((p) => p.t < (p.life || 1.2));
  }
}

function roundRect(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
export function centroid(poly) { let x = 0, y = 0; for (const p of poly) { x += p.x; y += p.y; } return { x: x / poly.length, y: y / poly.length }; }
export { FRAME };
