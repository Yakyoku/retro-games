// 月影の魔城 — 2D 描画（Canvas 2D）。盤面は常に 16:9（縦 13.5u）で、余白は黒帯＋装飾。HUD とメニューは同じキャンバスに実画素で描く。
// 地形は「タイルの絵」をステージごとに 1 回だけ作り、毎フレームは見えるタイルだけを並べる（4K でも軽い）。
import { shakeK } from '../shared/save.js';
import { createGLQuant } from './glquant.js';
import { T as TT, tileAt } from '../shared/stages.js';
import { QUALITY } from '../shared/config.js';
import { setView, surfaceBelow, tile, floorMat, thumpY } from '../shared/core.js';
import { camFollow } from '../shared/camfollow.js';
import { CapeSim } from '../shared/cape.js';
import { WORLD_G, HELD, knightPose, knightJoints, smoothPose, heldItem, stepIndex, bossTell, knightStretch, BOSS_DROPS, ENEMY_DROPS, BOSS_TELL, bossIntro } from '../shared/anim.js';
import { UI } from '../shared/ui.js';
import { setOutlinePx, setPixelEnemies } from './figures.js';
import { bossBoard, pixelizeBoard, BOSS_PPU } from './pixelboss.js';
import { LM_STATS } from '../shared/landmarks.js';
import { hitFx } from '../shared/hitfx.js';
import { skyExtras, lightning, backExtras, frontExtras, bossTint, farMotion } from './ambience.js';
import { drawKnight, drawShot, drawBurn, drawEnemy, drawEShot, drawItem, drawBoss, fireBlob, PAL } from './art.js';

const TAU = Math.PI * 2;
const VW = 24, VH = 13.5;
function rng(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; }; }
const lin = (ctx, x0, y0, x1, y1, stops) => { const g = ctx.createLinearGradient(x0, y0, x1, y1); stops.forEach((c, i) => g.addColorStop(i / (stops.length - 1), c)); return g; };

export const THEMES = {
  graveyard: { sky: ['#070b24', '#17214f', '#3b3f72'], moon: [0.78, 0.2, 1.0], far: '#1a1f3f', mid: '#10142c', fog: 'rgba(150,170,220,0.10)',
    rock: ['#4a3b30', '#33281f', '#211913'], top: ['#3a5a48', '#24392e'], plat: ['#6a5034', '#3e2c1c'], tint: 'rgba(40,60,140,0.16)' },
  village: { sky: ['#140a24', '#3a1d48', '#7a3e52'], moon: [0.2, 0.24, 0.8], far: '#261632', mid: '#1a0f22', fog: 'rgba(220,150,170,0.07)',
    rock: ['#5a4c44', '#3c322c', '#26201c'], top: ['#6a5a4a', '#4a3e34'], plat: ['#7a5a3a', '#4a3420'], tint: 'rgba(90,40,90,0.14)' },
  cave: { sky: ['#03070e', '#0a1824', '#10283a'], moon: null, far: '#0c1a26', mid: '#08121c', fog: 'rgba(90,170,200,0.08)',
    rock: ['#41505e', '#2b3642', '#1a222c'], top: ['#55707a', '#3a4c56'], plat: ['#4a5a68', '#2a3642'], tint: 'rgba(20,80,110,0.18)' },
  tower: { sky: ['#0a0818', '#1c1834', '#2e2648'], moon: [0.5, 0.15, 0.7], far: '#1c1830', mid: '#141022', fog: 'rgba(170,150,220,0.06)',
    rock: ['#5c5868', '#3e3a4a', '#26232e'], top: ['#77728a', '#4c485a'], plat: ['#6a5034', '#3e2c1c'], tint: 'rgba(60,40,120,0.14)' },
  fortress: { sky: ['#1a0604', '#4a140a', '#8a3414'], moon: [0.85, 0.22, 0.9], far: '#2a0e0a', mid: '#1c0806', fog: 'rgba(255,120,60,0.08)',
    rock: ['#5a3430', '#3c2220', '#241412'], top: ['#7a4a3a', '#4a2a22'], plat: ['#5a4038', '#36241e'], tint: 'rgba(140,40,10,0.14)' },
  citadel: { sky: ['#06020e', '#1a0a2e', '#3a1446'], moon: [0.5, 0.18, 1.2], far: '#1a0c28', mid: '#10071a', fog: 'rgba(200,120,255,0.07)',
    rock: ['#3a3048', '#241e30', '#16121e'], top: ['#5a4a70', '#3a2e4a'], plat: ['#4a3a5a', '#2a2036'], tint: 'rgba(80,20,120,0.16)' },
};

export class Renderer2D {
  constructor(canvas, app) {
    this.cv = canvas; this.ctx = canvas.getContext('2d', { alpha: false }); this.app = app; this.ui = new UI(); app.drawZukanTell = (...a) => this.zukanTell(...a);
    this.parts = []; this.shake = 0; this.time = 0; this.quality = app.save.quality; this.reserve = { bottom: 0, right: 0 };
    this.fps = 60; this.frameMs = []; this.tiles = null; this.def = null; this.trails = new WeakMap(); this.faceAnim = new WeakMap(); this.born = new WeakMap();
    this.resize();
    addEventListener('resize', () => this.resize());
  }
  setQuality(q) { this.quality = q; this.resize(); }
  resize() {
    const dpr = window.devicePixelRatio || 1, cw = Math.max(1, this.cv.clientWidth), ch = Math.max(1, this.cv.clientHeight);
    let q = this.quality === 'auto' ? this.autoQ || 'ultra' : this.quality;
    const Q = QUALITY[q] || QUALITY.ultra;
    let scale = dpr * Q.scale;
    if (cw * ch * scale * scale > Q.maxPixels) scale = Math.sqrt(Q.maxPixels / (cw * ch));
    const W = Math.round(cw * scale), H = Math.round(ch * scale);
    if (this.cv.width !== W || this.cv.height !== H) { this.cv.width = W; this.cv.height = H; }
    this.W = W; this.H = H; this.pxScale = scale;
    // 画面いっぱいに使う。最低 24×13.5u は必ず見せ、横長・縦長の画面では見える範囲を広げる（最大 32×18u）
    const zoom = ch < 600 ? 0.85 : 1; // 背の低い画面（横向きのスマホ・タブレットの Safari）は 15% 寄せてキャラクターを大きく
    let T = Math.min(W / (VW * zoom), H / (VH * zoom));
    if (W / T > 32) T = W / 32;
    if (H / T > 18) T = H / 18;
    this.viewW = W / T; this.viewH = H / T;
    this.MW = W; this.MH = H;
    // アーケードのドット表示: 世界を「1 タイル ≒ 24 ドット」の低い解像度で描き、整数倍に拡大する（ドットがにじまない）
    this.pixel = (this.app.save.display || 'pixel') === 'pixel';
    const S = this.pixel ? Math.max(1, Math.round(T / 24)) : 1;
    this.S = S;
    const lw = Math.ceil(W / S), lh = Math.ceil(H / S);
    if (S > 1) {
      if (!this.lowCv) { if (this.glq === undefined) this.glq = /[?&]quant=cpu/.test(location.search) ? null : createGLQuant(); this.lowCv = document.createElement('canvas'); this.lowCtx = this.lowCv.getContext('2d', { willReadFrequently: !this.glq }); } // GPU で丸めるときは読み戻さないので、2D キャンバスを GPU に置いたままにする
      if (this.lowCv.width !== lw || this.lowCv.height !== lh) { this.lowCv.width = lw; this.lowCv.height = lh; }
      this.wctx = this.lowCtx;
    } else this.wctx = this.ctx;
    this.T = T / S; this.W = lw; this.H = lh;
    this.field = { x: 0, y: 0, w: lw, h: lh };
    setOutlinePx(this.pixel && S > 1 ? 1.05 / this.T : 0); // ドット表示では輪郭を最低 1 ドットに
    this.info = { css: `${cw}×${ch}`, dpr, internal: `${W}×${H}${S > 1 ? `（世界 ${lw}×${lh}×${S}）` : ''}`, field: `${this.viewW.toFixed(1)}×${this.viewH.toFixed(1)}u`, tilePx: this.T.toFixed(1), quality: q };
    if (this.def) this.buildStage(this.def);
  }
  setStage(g) { if (this.def !== g.def || !this.tiles) { this.def = g.def; this.buildStage(g.def); } this.parts = []; }
  // ---------------------------------------------------------------- ステージの準備（タイルの絵・背景）
  buildStage(def) {
    const th = THEMES[def.theme], T = Math.ceil(this.T);
    this.th = th; this.grassy = def.theme === 'graveyard' || def.theme === 'village';
    const mk = (fn) => { const c = document.createElement('canvas'); c.width = c.height = T; const x = c.getContext('2d'); x.scale(T, T); fn(x); return c; };
    const r = rng(def.id * 977);
    const solid = (top) => (x) => {
      x.fillStyle = lin(x, 0, 0, 0, 1, [th.rock[0], th.rock[1]]); x.fillRect(0, 0, 1, 1);
      // 石積み（テーマごとに形を変える）
      const brick = def.theme === 'tower' || def.theme === 'fortress' || def.theme === 'citadel' || def.theme === 'village';
      x.strokeStyle = 'rgba(0,0,0,0.45)'; x.lineWidth = 0.04;
      if (brick) { x.beginPath(); x.moveTo(0, 0.5); x.lineTo(1, 0.5); x.moveTo(0.5 + (r() - 0.5) * 0.1, 0); x.lineTo(0.5, 0.5); x.moveTo(0.15, 0.5); x.lineTo(0.15, 1); x.stroke(); x.strokeStyle = 'rgba(255,255,255,0.09)'; x.beginPath(); x.moveTo(0.02, 0.54); x.lineTo(0.98, 0.54); x.stroke(); }
      else for (let i = 0; i < 5; i++) { x.fillStyle = `rgba(${r() < 0.5 ? '0,0,0' : '255,255,255'},${0.05 + r() * 0.08})`; x.beginPath(); x.ellipse(r(), r(), 0.08 + r() * 0.14, 0.05 + r() * 0.08, r() * 3, 0, TAU); x.fill(); }
      if (def.theme === 'citadel') { x.fillStyle = 'rgba(216,178,90,0.25)'; x.fillRect(0, 0.96, 1, 0.04); }
      if (top) {
        x.fillStyle = lin(x, 0, 0, 0, 0.28, [th.top[0], th.top[1]]); x.fillRect(0, 0, 1, 0.24);
        x.fillStyle = 'rgba(200,220,255,0.28)'; x.fillRect(0, 0, 1, 0.035); // 月光の縁
        if (def.theme === 'graveyard') for (let i = 0; i < 6; i++) { x.fillStyle = r() < 0.5 ? '#2a4a38' : '#4a6a52'; const gx = r(); x.beginPath(); x.moveTo(gx - 0.04, 0.02); x.lineTo(gx, -0.12 - r() * 0.1); x.lineTo(gx + 0.04, 0.02); x.fill(); }
      }
    };
    this.tiles = {
      top: [0, 1, 2].map(() => mk(solid(true))), mid: [0, 1, 2].map(() => mk(solid(false))),
      plat: mk((x) => {
        x.fillStyle = lin(x, 0, 0, 0, 0.35, th.plat); x.fillRect(0, 0, 1, 0.32);
        x.strokeStyle = 'rgba(0,0,0,0.5)'; x.lineWidth = 0.04; x.strokeRect(0.02, 0.02, 0.96, 0.28);
        x.fillStyle = 'rgba(255,240,220,0.18)'; x.fillRect(0, 0, 1, 0.04);
        x.fillStyle = 'rgba(0,0,0,0.35)'; x.fillRect(0.1, 0.32, 0.08, 0.2); x.fillRect(0.82, 0.32, 0.08, 0.2);
      }),
      ladder: mk((x) => {
        x.fillStyle = '#6a4a2a'; x.fillRect(0.14, 0, 0.12, 1); x.fillRect(0.74, 0, 0.12, 1);
        x.fillStyle = '#8a6a40'; for (const y of [0.2, 0.7]) x.fillRect(0.14, y, 0.72, 0.09);
        x.fillStyle = 'rgba(255,255,255,0.15)'; x.fillRect(0.14, 0, 0.03, 1); x.fillRect(0.74, 0, 0.03, 1);
      }),
    };
    this.bg = this.buildBackground(def);
    // 墓石など、飾りの絵が地形の代わりになるタイル（地形の四角を描かない）
    this.skip = new Set();
    for (const d of def.deco || []) if (d.type === 'grave') for (let k = 0; k < (d.h || 1); k++) this.skip.add((d.y + k) * def.W + d.x);
  }
  buildBackground(def) {
    // 遠景・中景を「横に繰り返せる」1 枚ずつのキャンバスに焼く（高さは盤面の 1.6 倍で縦スクロールにも対応）
    const th = this.th, fw = this.field.w, fh = this.field.h;
    const W = Math.round(fw * 1.5), H = Math.round(fh * 1.6);
    const layer = (fn) => { const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'); fn(x, W, H); return c; };
    const r = rng(def.id * 131 + 7);
    const far = layer((x, W, H) => {
      x.fillStyle = th.far;
      const base = H * 0.72;
      x.beginPath(); x.moveTo(0, H);
      for (let i = 0; i <= 24; i++) { const px = (i / 24) * W; x.lineTo(px, base - (Math.sin(i * 0.9 + def.id) * 0.5 + 0.5) * H * 0.12 - (i % 5 === 2 ? H * 0.05 : 0)); }
      x.lineTo(W, H); x.closePath(); x.fill();
      // 遠くの魔城（どのステージからも見える目標）
      if (def.theme !== 'cave' && def.theme !== 'tower') {
        const cx = W * 0.68, cy = base - H * 0.1, s = H * 0.24;
        x.fillStyle = th.far;
        for (const [dx, w, h] of [[-0.35, 0.12, 0.7], [-0.15, 0.1, 1.0], [0, 0.16, 1.25], [0.18, 0.1, 0.85], [0.33, 0.12, 0.6]]) {
          x.fillRect(cx + dx * s - (w * s) / 2, cy - h * s, w * s, h * s + H * 0.1);
          x.beginPath(); x.moveTo(cx + dx * s - (w * s) / 2 - s * 0.02, cy - h * s); x.lineTo(cx + dx * s, cy - h * s - s * 0.25); x.lineTo(cx + dx * s + (w * s) / 2 + s * 0.02, cy - h * s); x.fill();
        }
        x.fillStyle = 'rgba(255,200,120,0.55)'; for (let i = 0; i < 9; i++) x.fillRect(cx + (r() - 0.5) * s * 0.7, cy - r() * s * 0.9, s * 0.012, s * 0.03);
      }
      if (def.theme === 'cave') { x.fillStyle = 'rgba(90,200,255,0.25)'; for (let i = 0; i < 30; i++) { const px = r() * W, py = H * (0.3 + r() * 0.5); x.beginPath(); x.moveTo(px, py); x.lineTo(px + 6, py - 18); x.lineTo(px + 12, py); x.fill(); } }
    });
    const mid = layer((x, W, H) => {
      x.fillStyle = th.mid;
      const base = H * 0.86, U = this.T;
      const t = def.theme;
      const wrap = (fn) => { for (const off of [-W, 0, W]) { x.save(); x.translate(off, 0); fn(); x.restore(); } };
      wrap(() => {
        const rr = rng(def.id * 53);
        if (t === 'graveyard') {
          for (let i = 0; i < 9; i++) { const px = rr() * W, h = U * (3 + rr() * 3); deadTree(x, px, base, h, rr); }
          for (let i = 0; i < 26; i++) { const px = rr() * W, h = U * (0.6 + rr() * 0.6); if (rr() < 0.5) { x.fillRect(px, base - h, U * 0.12, h); x.fillRect(px - U * 0.25, base - h * 0.75, U * 0.62, U * 0.12); } else { x.beginPath(); x.moveTo(px, base); x.lineTo(px, base - h); x.arc(px + U * 0.3, base - h, U * 0.3, Math.PI, 0); x.lineTo(px + U * 0.6, base); x.fill(); } }
        } else if (t === 'village') {
          for (let i = 0; i < 8; i++) { const px = rr() * W, w = U * (3 + rr() * 3), h = U * (3 + rr() * 3); x.fillRect(px, base - h, w, h); x.beginPath(); x.moveTo(px - U * 0.4, base - h); x.lineTo(px + w * 0.5, base - h - U * (1.5 + rr())); x.lineTo(px + w + U * 0.4, base - h); x.fill(); x.fillStyle = 'rgba(255,180,90,0.35)'; if (rr() < 0.6) x.fillRect(px + w * 0.3, base - h * 0.6, U * 0.4, U * 0.5); x.fillStyle = th.mid; }
        } else if (t === 'cave') {
          for (let i = 0; i < 16; i++) { const px = rr() * W, h = U * (2 + rr() * 5); x.beginPath(); x.moveTo(px - U, base); x.lineTo(px, base - h); x.lineTo(px + U, base); x.fill(); x.beginPath(); x.moveTo(px - U * 0.7, 0); x.lineTo(px + U * 0.3, h * 0.8); x.lineTo(px + U, 0); x.fill(); }
        } else if (t === 'tower') {
          x.fillStyle = '#1a1628'; x.fillRect(0, 0, W, H);
          x.strokeStyle = 'rgba(0,0,0,0.5)'; x.lineWidth = 2; for (let yy = 0; yy < H; yy += U * 0.8) { x.beginPath(); x.moveTo(0, yy); x.lineTo(W, yy); x.stroke(); }
          // 窓は壁の板をくり抜く（奥の夜空と、遠い塔の灯台の光が見える）。枠・十字の桟・窓台だけを手前に描く
          const arch = (px, py, hw, hh) => { x.beginPath(); x.moveTo(px - hw, py + hh); x.lineTo(px - hw, py); x.arc(px, py, hw, Math.PI, 0); x.lineTo(px + hw, py + hh); x.closePath(); };
          for (let i = 0; i < 6; i++) {
            const px = (i + 0.5) * (W / 6), py = H * (0.15 + (i % 3) * 0.28), hw = U * 0.75, hh = U * 1.9;
            x.save(); x.globalCompositeOperation = 'destination-out'; arch(px, py, hw, hh); x.fill(); x.restore();
            // 窓の奥: 夜空のグラデーション・星・遠い灯台の塔と、そこから伸びる光の帯（窓ごとに角度を変える）
            x.save(); arch(px, py, hw, hh); x.clip();
            { const gs = x.createLinearGradient(0, py - hw, 0, py + hh); gs.addColorStop(0, 'rgba(18,16,46,0.92)'); gs.addColorStop(1, 'rgba(58,48,96,0.92)'); x.fillStyle = gs; x.fillRect(px - hw, py - hw, hw * 2, hw + hh); }
            x.fillStyle = 'rgba(220,225,255,0.85)'; for (let k = 0; k < 4; k++) x.fillRect(Math.round(px - hw + rr() * hw * 2), Math.round(py - hw + rr() * hh), 1, 1);
            const lx = px + (rr() - 0.5) * hw, ly = py + hh * 0.55;
            x.fillStyle = 'rgba(12,10,24,0.95)'; x.fillRect(lx - U * 0.12, ly, U * 0.24, hh); x.beginPath(); x.moveTo(lx - U * 0.18, ly); x.lineTo(lx, ly - U * 0.3); x.lineTo(lx + U * 0.18, ly); x.fill(); // 遠い灯台の塔
            const ba = (i % 2 ? 1 : -1) * (0.15 + rr() * 0.25), bl = hw * 3;
            x.fillStyle = 'rgba(255,225,150,0.34)'; x.beginPath(); x.moveTo(lx, ly + U * 0.06); x.lineTo(lx + Math.cos(ba) * bl * (i % 2 ? 1 : -1), ly - bl * 0.35 + Math.sin(ba) * bl); x.lineTo(lx + Math.cos(ba) * bl * (i % 2 ? 1 : -1), ly + bl * 0.15 + Math.sin(ba) * bl); x.closePath(); x.fill(); // 光の帯
            x.fillStyle = 'rgba(255,240,190,0.95)'; x.fillRect(Math.round(lx) - 1, Math.round(ly + U * 0.04), 2, 2); // 灯
            x.restore();
            x.strokeStyle = '#3a3450'; x.lineWidth = Math.max(2, U * 0.14); arch(px, py, hw, hh); x.stroke(); // 石の枠
            x.lineWidth = Math.max(1, U * 0.07); x.beginPath(); x.moveTo(px, py - hw); x.lineTo(px, py + hh); x.moveTo(px - hw, py + hh * 0.35); x.lineTo(px + hw, py + hh * 0.35); x.stroke(); // 十字の桟
            x.fillStyle = '#4a4462'; x.fillRect(px - hw - U * 0.15, py + hh, hw * 2 + U * 0.3, U * 0.18); // 窓台
            x.fillStyle = 'rgba(175,200,255,0.5)'; x.fillRect(px - hw - U * 0.15, py + hh, hw * 2 + U * 0.3, Math.max(1, U * 0.04)); // 窓台の上の月光
          }
        } else if (t === 'fortress') {
          for (let i = 0; i < 7; i++) { const px = rr() * W, w = U * (3 + rr() * 4), h = U * (4 + rr() * 4); x.fillRect(px, base - h, w, h); for (let k = 0; k < w / U; k += 1) x.fillRect(px + k * U, base - h - U * 0.6, U * 0.55, U * 0.6); x.fillStyle = 'rgba(255,120,40,0.4)'; x.fillRect(px + w * 0.4, base - h * 0.5, U * 0.3, U * 0.6); x.fillStyle = th.mid; }
        } else if (t === 'citadel') {
          for (let i = 0; i < 7; i++) { const px = (i / 7) * W, w = U * 1.4, h = H * 0.8; x.fillRect(px, base - h, w, h); x.beginPath(); x.arc(px + W / 14 + w / 2, base - h, W / 14, Math.PI, 0); x.lineWidth = U * 0.6; x.strokeStyle = th.mid; x.stroke(); }
          x.fillStyle = 'rgba(200,120,255,0.25)'; for (let i = 0; i < 14; i++) x.fillRect(rr() * W, base - rr() * H * 0.6, U * 0.08, U * 0.3);
        }
      });
    });
    // 遠景・中景の影絵の上の縁に月光（上に何もない画素だけを細く明るく）
    for (const [cv, a] of [[far, 0.35], [mid, 0.5]]) {
      const rim = document.createElement('canvas'); rim.width = W; rim.height = H; const x = rim.getContext('2d');
      x.drawImage(cv, 0, 0); x.globalCompositeOperation = 'destination-out'; x.drawImage(cv, 0, Math.max(2, Math.round(this.T * 0.08)));
      x.globalCompositeOperation = 'source-in'; x.fillStyle = `rgba(175,200,255,${a})`; x.fillRect(0, 0, W, H);
      cv.getContext('2d').drawImage(rim, 0, 0);
    }
    // 近景の層: 中景を 1.4 倍にして、霧の色で暗く塗り直す（大気の遠近: 近いほど濃く暗い）
    const near = document.createElement('canvas'); near.width = W; near.height = H;
    { const x = near.getContext('2d'); x.save(); x.translate(0, H); x.scale(1.4, 1.4); x.translate(0, -H); x.drawImage(mid, 0, 0); x.drawImage(mid, -W / 1.4 * 0.6, 0); x.restore();
      x.globalCompositeOperation = 'source-in'; x.fillStyle = 'rgba(4,4,12,0.96)'; x.fillRect(0, 0, W, H); }
    return { far, mid, near, W, H };
  }

  // ---------------------------------------------------------------- 毎フレーム
  render(g, alpha, dt) {
    const t0 = performance.now();
    setPixelEnemies(this.app.save.knightArt !== 'vector'); // 魔物も騎士と同じ設定でドット絵に
    this._lm0 = LM_STATS.redraws;
    this.time += dt; this.lastDt = dt; this.alpha = alpha;
    const ctx = this.wctx, F = this.field;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#05050a'; ctx.fillRect(0, 0, this.W, this.H);
    if (!g || !this.def) { this.drawTitleBack(ctx); if (this.app.screen === 'zukan') this.drawZukan(ctx); }
    else {
      if (!g.view || Math.abs(g.view.w - this.viewW) > 0.01 || Math.abs(g.view.h - this.viewH) > 0.01) setView(g, this.viewW, this.viewH);
      let cx = g.pcam.x + (g.cam.x - g.pcam.x) * alpha, cy = g.pcam.y + (g.cam.y - g.pcam.y) * alpha;
      // カメラのばね（臨界減衰）: 論理カメラを追うが、急な動きは丸める。プレイヤーが画面外に出ない範囲で
      this.cam = camFollow(this.cam, cx, cy, dt); cx = this.cam.rx; cy = this.cam.ry; // shared/camfollow.js（3D と同じ）
      cy -= thumpY(g.fx) * shakeK(this.app.save); // 高い所からの着地で画面が一度沈んで戻る（設定「画面の揺れ」に従う）
      this.shake = Math.max(0, this.shake - dt);
      const sh = this.shake > 0 ? Math.pow(this.shake, 1.5) * 0.7 * shakeK(this.app.save) : 0; // 設定「画面の揺れ」（端末の動きを減らす設定にも従う）
      const T = this.T;
      ctx.save(); ctx.beginPath(); ctx.rect(F.x, F.y, F.w, F.h); ctx.clip();
      this.skyMask = this.wctx !== this.ctx && this.app.save.dither !== false;
      this.drawSky(ctx, cx, cy);
      this.skyMask = false;
      const nz = (a) => Math.sin(this.time * a) * 0.6 + Math.sin(this.time * a * 1.73 + 1.3) * 0.4; // 揺れは周期の違う正弦の和（ガタつかない）
      const ox = Math.round(F.x + F.w / 2 - cx * T + nz(47) * sh * T * 0.3), oy = Math.round(F.y + F.h / 2 + cy * T + nz(53) * sh * T * 0.3);
      this.view = { ox, oy, T, x0: cx - this.viewW / 2 - 1, x1: cx + this.viewW / 2 + 1, y0: cy - this.viewH / 2 - 1, y1: cy + this.viewH / 2 + 1 };
      this.drawWorld(ctx, g, alpha);
      ctx.restore();
    }
    // ドット表示: 色を段階に丸め（4×4 の網点で中間色を表す）、整数倍で画面へ拡大
    const mctx = this.ctx;
    if (this.wctx !== this.ctx) {
      let src = this.lowCv;
      if (this.app.save.dither !== false) {
        // GPU で丸める（?quant=cpu で従来の CPU。WebGL が無い・失われたら CPU に戻る）
        if (this.glq && this.glq.run(this.lowCv, this.W, this.H)) { src = this.glq.canvas; this.quantMode = 'gpu'; }
        else { this.quantize(this.lowCtx, this.W, this.H); this.quantMode = 'cpu'; }
      }
      mctx.setTransform(1, 0, 0, 1, 0, 0); mctx.imageSmoothingEnabled = false;
      mctx.drawImage(src, 0, 0, this.W * this.S, this.H * this.S);
      if (this.app.save.scanlines) this.scanlines(mctx);
    }
    // HUD・メニュー（実画素の画面に描く。文字はにじまない）
    const rect = { x: 0, y: 0, w: this.MW, h: this.MH };
    this.ui.draw(mctx, this.app, rect, { cssPx: this.pxScale, reserveBottom: this.reserve.bottom * this.pxScale, reserveRight: (this.reserve.right || 0) * this.pxScale, debugText: this.debugText(g) });
    const ms = performance.now() - t0;
    this.frameMs.push(ms); if (this.frameMs.length > 120) this.frameMs.shift();
  }
  // 各色を 11 段階へ丸める。4×4 の Bayer 網点で境目をならす（当時の基板の限られた色数の質感）
  // 不透明度 254 未満の画素（空の印）は網点を SKY_AMP に弱め、不透明に戻す
  quantize(ctx, w, h) {
    if (!this.qLut) {
      const L = 11, B = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5]; // 11 段階・網点は弱め（画面全体のざらつきを抑える）
      this.qLut = new Uint8Array(256 * 32); // 前半 16 行: 通常の網点（0.7）、後半 16 行: 空の網点（0.15）
      for (let k = 0; k < 2; k++) for (let t = 0; t < 16; t++) for (let v = 0; v < 256; v++) { const d = (B[t] / 16 - 0.5) * (255 / (L - 1)) * (k ? 0.15 : 0.7); this.qLut[(k * 16 + t) * 256 + v] = Math.round(Math.min(L - 1, Math.max(0, Math.round(((v + d) / 255) * (L - 1))))) * (255 / (L - 1)); }
    }
    const img = ctx.getImageData(0, 0, w, h), a = img.data, lut = this.qLut;
    for (let y = 0; y < h; y++) {
      const row = (y & 3) << 2;
      for (let x = 0, i = y * w * 4; x < w; x++, i += 4) { const o = ((a[i + 3] < 254 ? 16 : 0) | row | (x & 3)) << 8; a[i] = lut[o | a[i]]; a[i + 1] = lut[o | a[i + 1]]; a[i + 2] = lut[o | a[i + 2]]; a[i + 3] = 255; }
    }
    ctx.putImageData(img, 0, 0);
  }
  // 走査線（任意）: 拡大後のドットの段ごとに薄い暗い線
  scanlines(ctx) {
    if (!this.scanPat || this.scanS !== this.S) { const c = document.createElement('canvas'); c.width = 1; c.height = this.S; const x = c.getContext('2d'); x.fillStyle = 'rgba(0,0,0,0.22)'; x.fillRect(0, this.S - 1, 1, 1); this.scanPat = ctx.createPattern(c, 'repeat'); this.scanS = this.S; }
    ctx.fillStyle = this.scanPat; ctx.fillRect(0, 0, this.MW, this.MH);
  }
  debugText(g) {
    if (!this.app.debug) return '';
    const avg = this.frameMs.reduce((a, b) => a + b, 0) / (this.frameMs.length || 1);
    return `FPS ${this.fps.toFixed(0)}  描画 ${avg.toFixed(1)}ms 丸め ${this.quantMode || '-'}\n画面 ${this.info.css}(css) dpr ${this.info.dpr} → 内部 ${this.info.internal}  盤面 ${this.info.field}  1u=${this.info.tilePx}px  ${this.info.quality}` +
      (g ? `\n敵 ${g.enemies.length} 弾 ${g.eshots.length} 粒子 ${this.parts.length} x ${g.player.x.toFixed(2)} y ${g.player.y.toFixed(2)} ${g.player.state}` : '');
  }
  // 空（グラデーション・月・暈）と、手前の霧・夜の色味・周辺減光は、盤面の大きさの絵に 1 回だけ焼く（毎フレームの全画面塗りを減らす）
  bakeSky() {
    const F = this.field, th = this.th, c = document.createElement('canvas'); c.width = F.w; c.height = F.h;
    const ctx = c.getContext('2d');
    ctx.fillStyle = lin(ctx, 0, 0, 0, F.h, th.sky); ctx.fillRect(0, 0, F.w, F.h);
    if (th.moon) {
      const [mx, my, ms] = th.moon, R = F.h * 0.09 * ms, x = F.w * mx, y = F.h * my;
      const halo = ctx.createRadialGradient(x, y, R * 0.8, x, y, R * 4); halo.addColorStop(0, 'rgba(200,220,255,0.35)'); halo.addColorStop(1, 'rgba(200,220,255,0)');
      ctx.fillStyle = halo; ctx.beginPath(); ctx.arc(x, y, R * 4, 0, TAU); ctx.fill();
      const mg = ctx.createRadialGradient(x - R * 0.3, y - R * 0.3, R * 0.1, x, y, R); mg.addColorStop(0, '#fffdf2'); mg.addColorStop(1, this.def.theme === 'fortress' ? '#ff9a6a' : '#c8d4f0');
      ctx.fillStyle = mg; ctx.beginPath(); ctx.arc(x, y, R, 0, TAU); ctx.fill();
      ctx.fillStyle = 'rgba(120,130,170,0.25)'; for (const [a, b, r] of [[0.3, -0.2, 0.2], [-0.35, 0.25, 0.14], [0.1, 0.4, 0.1]]) { ctx.beginPath(); ctx.arc(x + a * R, y + b * R, r * R, 0, TAU); ctx.fill(); }
    }
    this.skyImg = c;
    const o = document.createElement('canvas'); o.width = F.w; o.height = F.h; const x = o.getContext('2d');
    const fg = x.createLinearGradient(0, F.h * 0.45, 0, F.h); fg.addColorStop(0, 'rgba(0,0,0,0)'); fg.addColorStop(1, th.fog);
    x.fillStyle = fg; x.fillRect(0, F.h * 0.45, F.w, F.h * 0.55);
    this.fogImg = o;
    const v = document.createElement('canvas'); v.width = F.w; v.height = F.h; const y2 = v.getContext('2d');
    y2.fillStyle = th.tint; y2.fillRect(0, 0, F.w, F.h);
    { const cg = y2.createLinearGradient(0, 0, 0, F.h); cg.addColorStop(0, 'rgba(40,70,160,0.10)'); cg.addColorStop(0.55, 'rgba(0,0,0,0)'); cg.addColorStop(1, 'rgba(120,60,30,0.08)'); y2.fillStyle = cg; y2.fillRect(0, 0, F.w, F.h); }
    const vg = y2.createRadialGradient(F.w / 2, F.h / 2, F.h * 0.45, F.w / 2, F.h / 2, F.w * 0.65); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,10,0.5)');
    y2.fillStyle = vg; y2.fillRect(0, 0, F.w, F.h);
    this.tintImg = v;
  }
  drawSky(ctx, cx, cy) {
    const F = this.field, th = this.th, bg = this.bg;
    if (!this.skyImg || this.skyImg.width !== F.w || this.skyTheme !== th) { this.bakeSky(); this.skyTheme = th; }
    // ドット表示で網点ありのときは空を不透明度 0.9 で描いて「空の印」にする（重ねた霧や雲は印を保ち、地形・キャラクターの不透明な絵で消える）。
    // 色の段に丸めるとき、印の残る画素だけ網点を弱くする（空はなめらか、キャラクターの陰影には網点が効く）
    if (this.skyMask) { ctx.clearRect(F.x, F.y, F.w, F.h); ctx.globalAlpha = 0.9; ctx.drawImage(this.skyImg, F.x, F.y); ctx.globalAlpha = 1; }
    else ctx.drawImage(this.skyImg, F.x, F.y);
    skyExtras(this, ctx, cx, cy);
    // 雲（ゆっくり流れる）
    ctx.fillStyle = 'rgba(160,170,210,0.07)';
    for (let i = 0; i < 5; i++) { const w = F.w * 0.4, x = F.x + ((((i * 0.31 + this.time * 0.004 - cx * 0.002) % 1) + 1) % 1) * (F.w + w) - w, y = F.y + F.h * (0.12 + i * 0.07); ctx.beginPath(); ctx.ellipse(x + w / 2, y, w / 2, F.h * 0.02, 0, 0, TAU); ctx.fill(); }
    const T = this.T, vert = this.def.vertical;
    const par = (img, k, ky) => {
      const off = ((-(cx * T * k) % bg.W) + bg.W) % bg.W;
      const yy = F.y + F.h - bg.H + (vert ? ((cy * T * ky) % (bg.H * 0.375)) : (cy - this.viewH / 2) * T * ky) + bg.H * 0.32;
      for (let x = F.x + off - bg.W; x < F.x + F.w; x += bg.W) ctx.drawImage(img, Math.round(x), Math.round(yy));
    };
    // 月の光の筋（ゆっくり回る）と、月の前を流れる雲
    if (th.moon) {
      const [mx, my, ms] = th.moon, R = F.h * 0.09 * ms, x = F.x + F.w * mx, y = F.y + F.h * my;
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 9; i++) { const a = this.time * 0.02 + i * 0.7, w = 0.05 + (i % 3) * 0.025, L = F.h * (0.9 + (i % 2) * 0.4);
        ctx.fillStyle = `rgba(190,210,255,${0.025 + (i % 3) * 0.01})`; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a - w) * L, y + Math.sin(a - w) * L); ctx.lineTo(x + Math.cos(a + w) * L, y + Math.sin(a + w) * L); ctx.closePath(); ctx.fill(); }
      ctx.restore();
      for (let i = 0; i < 3; i++) { const cw = R * (3 + i), cx2 = x + ((((this.time * (6 + i * 3) + i * 400) % (F.w + cw * 2)) + F.w + cw * 2) % (F.w + cw * 2)) - F.w / 2 - cw, cy2 = y + R * (0.3 - i * 0.45);
        const gr = ctx.createRadialGradient(cx2, cy2, 0, cx2, cy2, cw); gr.addColorStop(0, `rgba(10,12,30,${0.55 - i * 0.12})`); gr.addColorStop(1, 'rgba(10,12,30,0)');
        ctx.fillStyle = gr; ctx.save(); ctx.translate(cx2, cy2); ctx.scale(1, 0.22); ctx.translate(-cx2, -cy2); ctx.beginPath(); ctx.arc(cx2, cy2, cw, 0, TAU); ctx.fill(); ctx.restore(); }
    }
    par(bg.far, 0.12, 0.05);
    farMotion(this, ctx, cx); // 遠景の動き（ステージ固有）
    { const hz = ctx.createLinearGradient(0, F.y + F.h * 0.45, 0, F.y + F.h * 0.85); hz.addColorStop(0, 'rgba(0,0,0,0)'); hz.addColorStop(0.6, th.fog.replace(/[\d.]+\)$/, '0.22)')); hz.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = hz; ctx.fillRect(F.x, F.y + F.h * 0.45, F.w, F.h * 0.4); }
    par(bg.mid, 0.35, vert ? 0.35 : 0.15);
    if (bg.near && ['graveyard', 'cave', 'fortress'].includes(this.def.theme)) { ctx.globalAlpha = 0.72; par(bg.near, 0.58, vert ? 0.55 : 0.25); ctx.globalAlpha = 1; } // 壁で埋まる中景（塔・魔城・村）には使わない
    ctx.drawImage(this.fogImg, F.x, F.y);
  }
  // ワールド座標（u）→ 画面の変換を設定。face で左右反転
  at(ctx, x, y, face = 1, s = 1) { const v = this.view; ctx.setTransform(v.T * face * s, 0, 0, -v.T * s, v.ox + x * v.T, v.oy - y * v.T); }
  drawWorld(ctx, g, alpha) {
    const v = this.view, def = g.def, time = this.time;
    const lerpP = (o) => [o.px + (o.x - o.px) * alpha, o.py + (o.y - o.py) * alpha];
    // 背景側の飾り（地下墓所の壁・塔の柱など）
    for (const d of def.deco) if (d.x + (d.w || 3) > v.x0 - 3 && d.x < v.x1 + 3) this.decoBack(ctx, d, g);
    backExtras(this, ctx, g);
    for (const sc of g.secrets || []) if (sc.open) this.secretRoom(ctx, sc); // 開いた隠し部屋の奥（暗い石壁と小さな燭台の灯り）
    this.drawTiles(ctx, g);
    for (const sc of g.secrets || []) if (!sc.open) this.secretCrack(ctx, sc, time); // 隠し部屋の壁のひび（当てるほど増える）
    this.drawLiquids(ctx, g);
    for (const d of def.deco) if (d.x + (d.w || 3) > v.x0 - 3 && d.x < v.x1 + 3) this.decoFront(ctx, d, g);
    // 移動床
    for (const m of g.movers) { const x = m.pcx + (m.cx - m.pcx) * alpha, y = m.pcy + (m.cy - m.pcy) * alpha; this.at(ctx, x, y); this.moverArt(ctx, m); }
    // 炎の柱
    for (const j of g.jets) this.jetArt(ctx, j, time);
    // アイテム
    for (const it of g.items) { const q = Math.min(1, (it.t || 1) / 0.3), pop = q < 1 ? 1 + Math.sin(q * Math.PI) * 0.35 : 1; this.at(ctx, it.x, it.y); ctx.scale(pop, pop); drawItem(ctx, it, time); }
    // 燃える火
    for (const f of g.burns) { this.at(ctx, f.x, f.y); drawBurn(ctx, f, time); }
    // 接地の影（キャラクターの足元。空中にいると小さく薄く）
    this.shadow(ctx, g, ...lerpP(g.player), 0.42);
    for (const e of g.enemies) if (e.type !== 'imp' && e.type !== 'turret' && !(e.type === 'hopper' && e.water) && !(e.type === 'caster' && e.st === 'hidden')) this.shadow(ctx, g, ...lerpP(e), e.w * 0.55);
    if (g.boss && g.boss.st !== 'submerged' && g.boss.st !== 'ripple' && g.boss.st !== 'geyserWind') this.shadow(ctx, g, ...lerpP(g.boss), g.boss.w * 0.6);
    // 敵
    for (const e of g.enemies) {
      const [x, y] = lerpP(e);
      if (e.type === 'hopper' && e.st === 'hop' && e.landX != null) { this.at(ctx, e.landX, Math.round(e.home ? e.home.y : y)); ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.beginPath(); ctx.ellipse(0, 0.02, 0.5, 0.1, 0, 0, TAU); ctx.fill(); ctx.strokeStyle = 'rgba(255,120,80,0.6)'; ctx.lineWidth = 0.03; ctx.stroke(); }
      // 出現は小さく弾むように（0.25 秒の行き過ぎて戻る拡大）、振り向きは横幅をつぶして返す
      let fa = this.faceAnim.get(e); fa = fa == null ? (e.face || 1) : fa + ((e.face || 1) - fa) * Math.min(1, (this.lastDt || 0.016) * 18); this.faceAnim.set(e, fa);
      const born = this.born.get(e) ?? (this.born.set(e, this.time), this.time), age = this.time - born;
      const pop = age < 0.25 && e.type !== 'ghoul' ? (() => { const q = age / 0.25; return 1 + 2.2 * Math.pow(q - 1, 3) + 1.2 * Math.pow(q - 1, 2); })() : 1;
      const sx2 = Math.max(0.2, Math.abs(fa)) * pop, f2 = Math.sign(fa) || 1;
      if (e.hitT > 0 && !e.dead) this.drawFlashed(ctx, x, y, f2, sx2, pop, e.hitT / 0.12, (c) => drawEnemy(c, e, time));
      else { this.at(ctx, x, y, f2); ctx.scale(sx2, pop); drawEnemy(ctx, e, time); }
    }
    // ボス
    const b = g.boss;
    if (b) {
      if (b.type === 'riverbeast' && b.st === 'ripple') { this.at(ctx, b.wx, 2); for (let i = 0; i < 3; i++) { const k = ((time * 1.5 + i / 3) % 1); ctx.strokeStyle = `rgba(200,240,255,${1 - k})`; ctx.lineWidth = 0.05; ctx.beginPath(); ctx.ellipse(0, 0, 0.3 + k * 1.2, 0.08 + k * 0.2, 0, 0, TAU); ctx.stroke(); } for (let i = 0; i < 5; i++) { const k = (time * 2 + i * 0.2) % 1; ctx.fillStyle = 'rgba(220,250,255,0.8)'; ctx.beginPath(); ctx.arc((i - 2) * 0.3, k * 1.2, 0.06 * (1 - k) + 0.02, 0, TAU); ctx.fill(); } }
      const [x, y] = lerpP(b); this.drawBossLit(ctx, b, x, y, time);
    }
    if (g.amb) this.ambushWalls(ctx, g.amb, time); // 待ち伏せの霧の壁
    // プレイヤー
    const p = g.player;
    {
      const [x, y] = lerpP(p);
      const fx = this.knightFX(g, p, x, y);
      if (!(p.inv > 0 && g.mode === 'play' && Math.floor(time * 20) % 2 === 0)) {
        const sy = knightStretch(p), sx = 1 / Math.sqrt(sy); // 踏み切りで縦に伸び、着地でつぶれる（体積はほぼ一定）
        // 振り向きは一瞬で反転せず、横幅をつぶして返す（0.08 秒）
        this.kf = this.kf == null ? p.face : this.kf + (p.face - this.kf) * Math.min(1, (this.lastDt || 0.016) * 26);
        const fs = Math.abs(this.kf) < 0.2 ? 0.2 : Math.abs(this.kf);
        this.at(ctx, x, y, Math.sign(this.kf) || p.face); ctx.scale(sx * fs, sy); drawKnight(ctx, p, time, { weapon: g.weapon, time, pixel: this.app.save.knightArt !== 'vector', ...fx });
        const H = heldItem(p); // 拾った物を前の手へ寄せて持つ
        if (H && fx.pose) { const J = knightJoints(fx.pose, 1), f = Math.sign(this.kf) || p.face, hx = J.armF[1][0] * sx * fs, hy = J.armF[1][1] * sy;
          this.at(ctx, x + f * (H.ox + (hx - H.ox) * H.e), y + H.oy + (hy - HELD.c * H.s - H.oy) * H.e); ctx.scale(H.s, H.s); drawItem(ctx, H.item, time); }
      }
      this.knightEmote(ctx, fx.pose.mood, x, y + (p.state === 'crouch' ? 1.5 : 2.15));
    }
    // 弾
    for (const s of g.shots) {
      const [x, y] = lerpP(s);
      // 軌跡（回る斧・火炎は弧、槍と短剣は直線の残像）
      const tr = this.trails.get(s) || []; tr.push([x, y]); if (tr.length > 8) tr.shift(); this.trails.set(s, tr);
      if (tr.length > 2) { this.at(ctx, 0, 0); ctx.lineCap = 'round'; for (let i = 1; i < tr.length; i++) { const k = i / tr.length; ctx.strokeStyle = s.kind === 'torch' ? `rgba(255,150,50,${k * 0.5})` : `rgba(200,225,255,${k * 0.45})`; ctx.lineWidth = (s.kind === 'axe' || s.kind === 'torch' ? 0.22 : 0.09) * k; ctx.beginPath(); ctx.moveTo(...tr[i - 1]); ctx.lineTo(...tr[i]); ctx.stroke(); } }
      this.at(ctx, x, y, s.face); drawShot(ctx, s, time);
    }
    for (const s of g.eshots) { const [x, y] = lerpP(s); this.at(ctx, x, y, s.kind === 'beam' || s.kind === 'wave' ? 1 : 1); drawEShot(ctx, s, time); }
    // 粒子と得点
    this.drawParticles(ctx, alpha);
    for (const f of g.fx) if (f.kind === 'score') { const q = 1 - f.t / 0.9, up = 1 - Math.pow(1 - q, 3), sc = q < 0.15 ? 0.6 + (q / 0.15) * 0.7 : 1.3 - Math.min(0.3, (q - 0.15) * 1.5); this.at(ctx, f.x, f.y + up * 1.0); ctx.scale(sc, -sc); ctx.globalAlpha = Math.min(1, f.t * 3); ctx.font = '700 0.42px ui-monospace,Consolas,monospace'; ctx.textAlign = 'center'; ctx.fillStyle = '#000'; ctx.fillText(f.n, 0.03, 0.03); ctx.fillStyle = '#ffe9a0'; ctx.fillText(f.n, 0, 0); ctx.globalAlpha = 1; }
    else if (f.kind === 'shake') this.shake = Math.max(this.shake, f.t);
    frontExtras(this, ctx, g);
    this.drawLights(ctx, g);
    this.drawAmbient(ctx, g);
    this.drawForeground(ctx, g);
    // 夜の色味と周辺減光
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const F = this.field;
    ctx.drawImage(this.tintImg, F.x, F.y);
    bossTint(this, ctx, g); lightning(this, ctx);
    if (g.mode === 'dying' && g.player.deadT > 0.5) { ctx.fillStyle = `rgba(0,0,0,${Math.min(0.85, (g.player.deadT - 0.5) * 1.8)})`; ctx.fillRect(F.x, F.y, F.w, F.h); }
    // 暗転からの明転（ステージ開始・復活）と、クリア後の暗転
    if (g.mode === 'ready') { const k = Math.max(0, Math.min(1, (g.modeT - (g.cp >= 0 ? 0.6 : 2.0)) / 0.4)); if (k > 0) { ctx.fillStyle = `rgba(0,0,0,${k})`; ctx.fillRect(F.x, F.y, F.w, F.h); } }
    if (g.mode === 'clear' && g.tally && g.tally.doneT && g.tally.phase > g.tally.doneT + 1.6) { ctx.fillStyle = `rgba(0,0,0,${Math.min(1, (g.tally.phase - g.tally.doneT - 1.6) / 0.6)})`; ctx.fillRect(F.x, F.y, F.w, F.h); }
  }
  // ---------------------------------------------------------------- 地形（6×6 タイルの区画ごとに「描いた地面」を焼いて使い回す）
  secretRoom(ctx, sc) {
    const lo = Math.min(sc.x0, sc.wallX), hi = Math.max(sc.x1, sc.wallX + 1), w = hi - lo;
    this.at(ctx, lo, sc.y);
    ctx.fillStyle = '#120c1c'; ctx.fillRect(0, 0, w, 2);
    ctx.fillStyle = 'rgba(70,58,96,0.5)'; for (let r = 0; r < 4; r++) for (let k = 0; k < w * 2; k++) ctx.fillRect(k * 0.5 + (r % 2) * 0.25, r * 0.5 + 0.47, 0.46, 0.03); // 奥の石積みの目地
    const cx = (sc.x0 + sc.x1) / 2 - lo, gr = ctx.createRadialGradient(cx, 1.3, 0, cx, 1.3, 1.4); gr.addColorStop(0, 'rgba(255,190,110,0.35)'); gr.addColorStop(1, 'rgba(255,190,110,0)');
    ctx.fillStyle = gr; ctx.fillRect(0, 0, w, 2);
    ctx.fillStyle = '#d8c8a0'; ctx.fillRect(cx - 0.04, 1.55, 0.08, 0.16); ctx.fillStyle = '#ffd27a'; ctx.fillRect(cx - 0.025, 1.71, 0.05, 0.07); // 燭台
  }
  secretCrack(ctx, sc, time) {
    // 最初から細いひび（よく見ると分かる）。当てるたびに枝が増え、最後の 1 回の前は縁から小石がこぼれる
    const dmg = 3 - sc.hp, x = sc.wallX;
    this.at(ctx, x, sc.y);
    const lines = [[[0.55, 2], [0.42, 1.55], [0.6, 1.1], [0.38, 0.6], [0.52, 0]], [[0.42, 1.55], [0.12, 1.4]], [[0.6, 1.1], [0.9, 0.95]], [[0.38, 0.6], [0.1, 0.45]], [[0.52, 0.3], [0.85, 0.2]]];
    const n = 1 + dmg * 2;
    for (const [col, lw, off] of [['rgba(6,4,10,0.85)', 0.07, 0], ['rgba(200,210,235,0.22)', 0.03, 0.05]]) {
      ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.beginPath();
      for (const L of lines.slice(0, n)) { ctx.moveTo(L[0][0] + off, L[0][1] - off); for (const q of L.slice(1)) ctx.lineTo(q[0] + off, q[1] - off); }
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(165,159,176,0.8)'; for (const [px, py] of [[1.1, 0.04], [1.25, 0.03], [-0.15, 0.03]]) ctx.fillRect(px, py, 0.07, 0.05); // 足元の小石（手がかり）
    if (dmg >= 2 && Math.floor(time * 3) % 2 === 0) { ctx.fillStyle = 'rgba(200,190,170,0.8)'; ctx.fillRect(0.5, 1.9 - ((time * 2) % 1) * 1.8, 0.05, 0.05); }
  }
  drawTiles(ctx, g) {
    const v = this.view, C = 6, def = g.def;
    if (this.chunkTiles !== g.tiles || this.chunkT !== v.T || this.chunkLock !== g.lockCam || this.chunkVer !== (g.tilesVer || 0)) { this.chunks = new Map(); this.chunkTiles = g.tiles; this.chunkT = v.T; this.chunkLock = g.lockCam; this.chunkVer = g.tilesVer || 0; }
    const cx0 = Math.floor(Math.max(0, v.x0) / C), cx1 = Math.floor(Math.min(def.W - 1, v.x1) / C), cy0 = Math.floor(Math.max(0, v.y0) / C), cy1 = Math.floor(Math.min(def.H - 1, v.y1) / C);
    const m = 0.5;
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
    for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) {
      const key = cx + ',' + cy;
      let c = this.chunks.get(key);
      if (!c) { c = this.paintChunk(g, cx, cy, C, m, v.T); this.chunks.set(key, c); if (this.chunks.size > 80) this.chunks.delete(this.chunks.keys().next().value); }
      else { this.chunks.delete(key); this.chunks.set(key, c); }
      if (c) ctx.drawImage(c, Math.round(v.ox + (cx * C - m) * v.T), Math.round(v.oy - ((cy + 1) * C + m) * v.T));
    }
    ctx.restore();
    // 揺れる草（上面の縁）
    if (this.grassy) {
      const x0 = Math.max(0, Math.floor(v.x0)), x1 = Math.min(def.W - 1, Math.ceil(v.x1)), y0 = Math.max(0, Math.floor(v.y0)), y1 = Math.min(def.H - 2, Math.ceil(v.y1));
      ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
      for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) if (g.tiles[ty * def.W + tx] === TT.SOLID && g.tiles[(ty + 1) * def.W + tx] !== TT.SOLID && !this.skip.has(ty * def.W + tx)) this.grass(ctx, v.ox + tx * v.T, v.oy - (ty + 1) * v.T, v.T, tx, ty);
      ctx.restore();
    }
  }
  paintChunk(g, cx, cy, C, m, T) {
    const def = g.def, W = def.W, H = def.H, th = this.th, theme = def.theme;
    const x0 = cx * C, y0 = cy * C, x1 = x0 + C, y1 = y0 + C;
    const tileAt = (x, y) => (x < 0 || x >= W ? TT.SOLID : y < 0 ? TT.SOLID : y >= H ? 0 : g.tiles[y * W + x]);
    const solid = (x, y) => tileAt(x, y) === TT.SOLID && !this.skip.has(y * W + x);
    let any = false;
    for (let y = y0 - 1; y <= y1 && !any; y++) for (let x = x0 - 1; x <= x1; x++) if (x >= 0 && x < W && y >= 0 && y < H && g.tiles[y * W + x]) { any = true; break; }
    if (!any) return null;
    const cv = document.createElement('canvas'); cv.width = Math.ceil((C + 2 * m) * T); cv.height = cv.width;
    const ctx = cv.getContext('2d');
    ctx.setTransform(T, 0, 0, -T, (m - x0) * T, (y1 + m) * T);
    ctx.save(); ctx.beginPath(); ctx.rect(x0 - m, y0 - m, C + 2 * m, C + 2 * m); ctx.clip();
    const brick = theme === 'tower' || theme === 'fortress' || theme === 'citadel' || theme === 'village';
    const R = (x, y, s = 0) => { let h = (x * 374761393 + y * 668265263 + s * 1442695041) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
    const deep = th.rock[2], mid = th.rock[0];
    // ① 固い地面: 列ごとに「上面からの深さ」で暗くなる縦のグラデーション（継ぎ目なし）
    for (let x = x0 - 1; x <= x1; x++) {
      let y = y1;
      while (y >= y0 - 1) {
        if (!solid(x, y)) { y--; continue; }
        let top = y; while (solid(x, top + 1) && top + 1 <= y1 + 6) top++;
        let bot = y; while (bot - 1 >= y0 - 1 && solid(x, bot - 1)) bot--;
        const surf = top + 1;
        const gr = ctx.createLinearGradient(0, surf, 0, surf - 4.5);
        gr.addColorStop(0, mid); gr.addColorStop(0.35, th.rock[1]); gr.addColorStop(1, deep);
        ctx.fillStyle = gr; ctx.fillRect(x - 0.01, bot, 1.02, y - bot + 1);
        y = bot - 1;
      }
    }
    // ② 質感: 煉瓦（城のテーマ）または埋まった石・根・骨
    for (let y = y0 - 1; y <= y1; y++) for (let x = x0 - 1; x <= x1; x++) {
      if (!solid(x, y)) continue;
      if (brick) {
        for (let row = 0; row < 2; row++) {
          const by = y + row * 0.5, off = ((y * 2 + row) % 2) * 0.5;
          for (let k = -1; k < 2; k++) {
            const bx = x + off + k * 1.0 - 0.5; if (bx + 1 < x || bx > x + 1) continue;
            const r = R(Math.floor(bx * 2), y * 2 + row, 3), c0 = Math.max(x, bx + 0.02), c1 = Math.min(x + 1, bx + 0.98);
            if (c1 <= c0) continue;
            ctx.fillStyle = `rgba(${r < 0.5 ? '255,240,220' : '0,0,10'},${0.04 + r * 0.06})`; ctx.fillRect(c0, by + 0.03, c1 - c0, 0.44);
            ctx.fillStyle = 'rgba(255,240,230,0.10)'; ctx.fillRect(c0, by + 0.43, c1 - c0, 0.035);
          }
          ctx.fillStyle = 'rgba(0,0,8,0.45)'; ctx.fillRect(x, by, 1, 0.035);
        }
        ctx.fillStyle = 'rgba(0,0,8,0.4)'; for (let row = 0; row < 2; row++) { const off = ((y * 2 + row) % 2) * 0.5; for (const bx of [x + off, x + off - 1 + 1]) if (bx > x && bx < x + 1) ctx.fillRect(bx - 0.018, y + row * 0.5, 0.036, 0.5); }
        if (theme === 'citadel' && R(x, y, 9) < 0.15) { ctx.fillStyle = 'rgba(216,178,90,0.35)'; ctx.fillRect(x, y + 0.48, 1, 0.04); }
        if (theme === 'fortress' && R(x, y, 7) < 0.12) { ctx.strokeStyle = 'rgba(255,110,40,0.35)'; ctx.lineWidth = 0.025; ctx.beginPath(); ctx.moveTo(x + 0.2, y + 0.8); ctx.lineTo(x + 0.45, y + 0.5); ctx.lineTo(x + 0.4, y + 0.2); ctx.stroke(); }
      } else {
        const n = 2 + Math.floor(R(x, y) * 3);
        for (let i = 0; i < n; i++) {
          const sx = x + R(x, y, i * 3 + 1), sy = y + R(x, y, i * 3 + 2), rx = 0.08 + R(x, y, i * 3 + 3) * 0.16, ry = rx * (0.55 + R(x, y, i) * 0.3);
          const gr = ctx.createLinearGradient(sx, sy + ry, sx, sy - ry); gr.addColorStop(0, 'rgba(255,255,255,0.16)'); gr.addColorStop(1, 'rgba(0,0,10,0.28)');
          ctx.fillStyle = gr; ctx.beginPath(); ctx.ellipse(sx, sy, rx, ry, R(x, y, i + 9) * 3, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = 'rgba(0,0,10,0.35)'; ctx.lineWidth = 0.015; ctx.stroke();
        }
        if (R(x, y, 5) < 0.12) { ctx.strokeStyle = theme === 'graveyard' ? 'rgba(90,60,40,0.7)' : 'rgba(30,40,50,0.6)'; ctx.lineWidth = 0.03; ctx.beginPath(); ctx.moveTo(x + 0.1, y + 0.9); ctx.quadraticCurveTo(x + 0.5, y + 0.6, x + 0.85, y + 0.75); ctx.stroke(); }
        if (theme === 'graveyard' && R(x, y, 11) < 0.05) { ctx.fillStyle = 'rgba(230,220,195,0.55)'; ctx.beginPath(); ctx.ellipse(x + 0.5, y + 0.4, 0.14, 0.03, 0.4, 0, Math.PI * 2); ctx.fill(); ctx.beginPath(); ctx.arc(x + 0.36, y + 0.34, 0.04, 0, Math.PI * 2); ctx.arc(x + 0.64, y + 0.46, 0.04, 0, Math.PI * 2); ctx.fill(); }
        if (theme === 'cave' && R(x, y, 13) < 0.06) { ctx.fillStyle = 'rgba(110,220,255,0.6)'; ctx.beginPath(); ctx.moveTo(x + 0.4, y + 0.3); ctx.lineTo(x + 0.47, y + 0.55); ctx.lineTo(x + 0.54, y + 0.3); ctx.closePath(); ctx.fill(); }
      }
    }
    // ③ 縁: 空いている横は内側に影、空いている下は暗い庇と垂れる根、上面は張り出す縁（草・苔・石の笠木）と月光
    const lipC = { graveyard: ['#4c7a5c', '#22402e'], village: ['#8a7a62', '#4a3e30'], cave: ['#5f8a8a', '#2a4248'], tower: ['#9a94ac', '#5a566a'], fortress: ['#9a6a54', '#5a3426'], citadel: ['#7a6a98', '#3a2e50'] }[theme];
    for (let y = y0 - 1; y <= y1; y++) for (let x = x0 - 1; x <= x1; x++) {
      if (!solid(x, y)) continue;
      if (!solid(x - 1, y)) { const gr = ctx.createLinearGradient(x, 0, x + 0.25, 0); gr.addColorStop(0, 'rgba(0,0,8,0.55)'); gr.addColorStop(1, 'rgba(0,0,8,0)'); ctx.fillStyle = gr; ctx.fillRect(x, y, 0.25, 1); ctx.fillStyle = 'rgba(160,190,240,0.18)'; ctx.fillRect(x, y, 0.03, 1); }
      if (!solid(x + 1, y)) { const gr = ctx.createLinearGradient(x + 1, 0, x + 0.75, 0); gr.addColorStop(0, 'rgba(0,0,8,0.6)'); gr.addColorStop(1, 'rgba(0,0,8,0)'); ctx.fillStyle = gr; ctx.fillRect(x + 0.75, y, 0.25, 1); }
      if (!solid(x, y - 1) && y > 0) {
        ctx.fillStyle = 'rgba(0,0,8,0.55)'; ctx.fillRect(x, y, 1, 0.12);
        if (!brick && R(x, y, 21) < 0.5) { ctx.strokeStyle = 'rgba(40,30,25,0.8)'; ctx.lineWidth = 0.025; ctx.beginPath(); const rx = x + R(x, y, 22); ctx.moveTo(rx, y); ctx.quadraticCurveTo(rx + 0.05, y - 0.2, rx - 0.04, y - 0.35 * R(x, y, 23) - 0.1); ctx.stroke(); }
      }
      if (!solid(x, y + 1) && tileAt(x, y + 1) !== TT.SOLID) {
        const s = y + 1;
        // 張り出した縁（波打つ下端）
        ctx.beginPath(); ctx.moveTo(x - 0.04, s + 0.06);
        for (let i = 0; i <= 6; i++) { const px = x - 0.04 + i * (1.08 / 6); ctx.lineTo(px, s - 0.16 - R(x, y, 30 + i) * (brick ? 0.03 : 0.12)); }
        ctx.lineTo(x + 1.04, s + 0.06); ctx.closePath();
        const gr = ctx.createLinearGradient(0, s + 0.06, 0, s - 0.28); gr.addColorStop(0, lipC[0]); gr.addColorStop(1, lipC[1]);
        ctx.fillStyle = gr; ctx.fill();
        ctx.fillStyle = 'rgba(0,0,8,0.35)'; ctx.fillRect(x, s - 0.3, 1, 0.1); // 縁の下の影
        ctx.fillStyle = 'rgba(200,225,255,0.45)'; ctx.fillRect(x - 0.02, s + 0.02, 1.04, 0.035); // 月光
        if (!solid(x - 1, y) && tileAt(x - 1, y + 1) !== TT.SOLID) { ctx.beginPath(); ctx.arc(x, s - 0.08, 0.13, Math.PI / 2, Math.PI * 1.5); ctx.fillStyle = lipC[0]; ctx.fill(); }
        if (!solid(x + 1, y) && tileAt(x + 1, y + 1) !== TT.SOLID) { ctx.beginPath(); ctx.arc(x + 1, s - 0.08, 0.13, -Math.PI / 2, Math.PI / 2); ctx.fillStyle = lipC[0]; ctx.fill(); }
      }
    }
    // ④ 片側足場（板・梁）とはしご
    for (let y = y0 - 1; y <= y1; y++) for (let x = x0 - 1; x <= x1; x++) {
      const t = tileAt(x, y);
      if (t === TT.PLAT && y >= 0) {
        const top = y + 1, base = th.plat[0];
        const gr = ctx.createLinearGradient(0, top, 0, top - 0.32); gr.addColorStop(0, base); gr.addColorStop(1, th.plat[1]);
        ctx.fillStyle = gr; ctx.fillRect(x - 0.005, top - 0.3, 1.01, 0.3);
        ctx.fillStyle = 'rgba(255,235,210,0.3)'; ctx.fillRect(x, top - 0.03, 1, 0.03);
        ctx.strokeStyle = 'rgba(40,20,10,0.5)'; ctx.lineWidth = 0.012; for (const yy of [top - 0.1, top - 0.2]) { ctx.beginPath(); ctx.moveTo(x, yy + (R(x, y, 40) - 0.5) * 0.03); ctx.quadraticCurveTo(x + 0.5, yy + (R(x, y, 41) - 0.5) * 0.05, x + 1, yy); ctx.stroke(); }
        if (R(x, y, 42) < 0.5) { ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(x + 0.98, top - 0.3, 0.025, 0.3); }
        ctx.fillStyle = '#c8c8d0'; ctx.beginPath(); ctx.arc(x + 0.15, top - 0.15, 0.025, 0, Math.PI * 2); ctx.arc(x + 0.85, top - 0.15, 0.025, 0, Math.PI * 2); ctx.fill();
        if (tileAt(x - 1, y) !== TT.PLAT || tileAt(x + 1, y) !== TT.PLAT) { ctx.strokeStyle = th.plat[1]; ctx.lineWidth = 0.06; const ex = tileAt(x - 1, y) !== TT.PLAT ? x + 0.2 : x + 0.8; ctx.beginPath(); ctx.moveTo(ex, top - 0.3); ctx.lineTo(ex + (tileAt(x - 1, y) !== TT.PLAT ? 0.3 : -0.3), top - 0.75); ctx.stroke(); }
        ctx.fillStyle = 'rgba(0,0,8,0.35)'; ctx.fillRect(x, top - 0.36, 1, 0.06);
      } else if (t === TT.LADDER && y >= 0) {
        for (const rx of [x + 0.18, x + 0.78]) { const gr = ctx.createLinearGradient(rx, 0, rx + 0.07, 0); gr.addColorStop(0, '#a07a48'); gr.addColorStop(1, '#4a3018'); ctx.fillStyle = gr; ctx.fillRect(rx, y - 0.005, 0.07, 1.01); }
        for (const ry of [y + 0.22, y + 0.72]) {
          const gr = ctx.createLinearGradient(0, ry + 0.07, 0, ry); gr.addColorStop(0, '#b08a58'); gr.addColorStop(1, '#5a3a20'); ctx.fillStyle = gr; ctx.fillRect(x + 0.2, ry, 0.62, 0.07);
          ctx.strokeStyle = 'rgba(210,190,140,0.8)'; ctx.lineWidth = 0.018; for (const rx of [x + 0.215, x + 0.815]) { ctx.beginPath(); ctx.moveTo(rx - 0.04, ry + 0.09); ctx.lineTo(rx + 0.04, ry - 0.02); ctx.moveTo(rx - 0.04, ry - 0.02); ctx.lineTo(rx + 0.04, ry + 0.09); ctx.stroke(); }
        }
      }
    }
    ctx.restore();
    return cv;
  }
  drawLiquids(ctx, g) {
    const v = this.view, time = this.time;
    for (const d of g.def.deco) {
      if (d.type !== 'lava' && d.type !== 'water') continue;
      if (d.x + d.w < v.x0 || d.x > v.x1) continue;
      const tide = d.type === 'lava' && g.tides ? g.tides.find((t) => t.x0 === d.x) : null;
      const surf = d.type === 'water' ? 2 : tide ? Math.max(d.y, tide.level) : d.y;
      this.at(ctx, d.x, 0);
      if (tide && (tide.warn || tide.rising)) { // 満ちる前: 届く高さに点線・大きな泡・熱のゆらぎ
        const top = tide.peak[g.diff.id] ?? tide.peak.hard, a = 0.35 + 0.25 * Math.sin(time * 12);
        ctx.save(); ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = `rgba(255,120,40,${a})`; ctx.lineWidth = 0.06; ctx.setLineDash([0.3, 0.25]); ctx.beginPath(); ctx.moveTo(0, top); ctx.lineTo(d.w, top); ctx.stroke(); ctx.setLineDash([]);
        const gl = ctx.createLinearGradient(0, d.y, 0, top); gl.addColorStop(0, 'rgba(255,90,20,0.30)'); gl.addColorStop(1, 'rgba(255,90,20,0)'); ctx.fillStyle = gl; ctx.fillRect(0, d.y, d.w, top - d.y);
        ctx.restore();
      }
      if (d.type === 'water') {
        ctx.fillStyle = lin(ctx, 0, surf, 0, -1, ['rgba(40,120,150,0.9)', 'rgba(5,20,40,1)']); ctx.fillRect(0, -1.5, d.w, surf + 1.5);
        ctx.strokeStyle = 'rgba(190,240,255,0.7)'; ctx.lineWidth = 0.05; ctx.beginPath();
        for (let x = 0; x <= d.w; x += 0.25) ctx.lineTo(x, surf - 0.05 + Math.sin(x * 3 + time * 3) * 0.05);
        ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.25)'; for (let i = 0; i < d.w; i++) ctx.fillRect(i + ((time * 0.6 + i * 0.37) % 1) * 0.7, surf - 0.25, 0.3, 0.03);
      } else {
        ctx.fillStyle = lin(ctx, 0, surf, 0, -1, ['#ffcf4a', '#ff5a1a', '#7a1004']); ctx.fillRect(0, -1.5, d.w, surf + 1.5);
        ctx.save(); ctx.globalCompositeOperation = 'lighter';
        const gl = ctx.createLinearGradient(0, surf, 0, surf + 2.5); gl.addColorStop(0, 'rgba(255,120,30,0.45)'); gl.addColorStop(1, 'rgba(255,60,10,0)');
        ctx.fillStyle = gl; ctx.fillRect(0, surf, d.w, 2.5);
        if (tide && tide.warn) for (let i = 0; i < d.w * 0.8; i++) { const k = (time * 1.6 + i * 0.37) % 1, x = (i * 1.31 + Math.floor(time * 1.6 + i * 0.37) * 0.77) % d.w; ctx.strokeStyle = `rgba(255,230,150,${1 - k})`; ctx.lineWidth = 0.05; ctx.beginPath(); ctx.arc(x, surf + 0.05, 0.12 + k * 0.3, 0, Math.PI); ctx.stroke(); }
        for (let i = 0; i < d.w * 1.5; i++) { const k = (time * 0.7 + i * 0.61) % 1; ctx.fillStyle = `rgba(255,240,180,${1 - k})`; ctx.beginPath(); ctx.arc((i * 0.67) % d.w, surf - 0.1 + k * 0.4, 0.08 * (1 - k) + 0.03, 0, TAU); ctx.fill(); }
        ctx.restore();
        ctx.strokeStyle = '#fff2a0'; ctx.lineWidth = 0.05; ctx.beginPath(); for (let x = 0; x <= d.w; x += 0.25) ctx.lineTo(x, surf - 0.04 + Math.sin(x * 2.3 + time * 2) * 0.05); ctx.stroke();
      }
    }
  }
  decoBack(ctx, d, g) {
    const th = this.th;
    this.at(ctx, d.x, d.y);
    if (d.type === 'catacomb') {
      ctx.fillStyle = 'rgba(20,16,22,0.92)'; ctx.fillRect(0, 0, d.w, d.h);
      for (let x = 1; x < d.w; x += 3) { ctx.fillStyle = '#0a080c'; ctx.beginPath(); ctx.moveTo(x, 1.4); ctx.lineTo(x, 2.6); ctx.arc(x + 0.6, 2.6, 0.6, Math.PI, 0, true); ctx.lineTo(x + 1.2, 1.4); ctx.fill(); ctx.fillStyle = 'rgba(230,220,190,0.55)'; ctx.beginPath(); ctx.arc(x + 0.6, 1.75, 0.2, 0, TAU); ctx.fill(); ctx.fillStyle = '#0a080c'; ctx.fillRect(x + 0.48, 1.7, 0.09, 0.08); ctx.fillRect(x + 0.63, 1.7, 0.09, 0.08); }
      for (let x = 2; x < d.w; x += 9) { const fl = 0.8 + 0.2 * Math.sin(this.time * 9 + x); fireBlob(ctx, x, 3.3, 0.12 * fl, this.time, 0.9); ctx.fillStyle = '#3a2a1a'; ctx.fillRect(x - 0.05, 2.9, 0.1, 0.35); }
    } else if (d.type === 'house') {
      ctx.fillStyle = 'rgba(40,30,36,0.95)'; ctx.fillRect(0, 0, d.w, d.h);
      ctx.strokeStyle = 'rgba(0,0,0,0.4)'; ctx.lineWidth = 0.05; for (let y = 0.6; y < d.h; y += 0.6) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(d.w, y); ctx.stroke(); }
      ctx.fillStyle = '#20141a'; ctx.beginPath(); ctx.moveTo(-0.6, d.h); ctx.lineTo(d.w / 2, d.h + 2.4); ctx.lineTo(d.w + 0.6, d.h); ctx.fill();
      if (d.broken) { ctx.fillStyle = this.th.sky[1]; ctx.beginPath(); ctx.moveTo(d.w * 0.55, d.h + 1.8); ctx.lineTo(d.w * 0.7, d.h + 0.4); ctx.lineTo(d.w * 0.9, d.h + 0.9); ctx.lineTo(d.w * 0.8, d.h + 1.6); ctx.fill(); }
      for (let i = 1; i < d.w - 1; i += 3) { ctx.fillStyle = 'rgba(255,190,100,0.55)'; ctx.fillRect(i, 1.2, 0.8, 1.0); ctx.fillStyle = '#20141a'; ctx.fillRect(i + 0.37, 1.2, 0.06, 1.0); }
    } else if (d.type === 'crypt') {
      ctx.fillStyle = lin(ctx, 0, d.h, 0, 0, ['#6a6470', '#3a3640']); ctx.fillRect(0, 0, d.w, d.h);
      ctx.fillStyle = '#16121a'; ctx.beginPath(); ctx.moveTo(1.6, 0); ctx.lineTo(1.6, 1.8); ctx.arc(2.5, 1.8, 0.9, Math.PI, 0, true); ctx.lineTo(3.4, 0); ctx.fill();
      ctx.fillStyle = '#8a8490'; ctx.fillRect(-0.2, d.h - 0.3, d.w + 0.4, 0.3);
      ctx.fillStyle = '#4a4650'; ctx.beginPath(); ctx.moveTo(2.2, d.h); ctx.lineTo(2.5, d.h + 0.9); ctx.lineTo(2.8, d.h); ctx.fill(); ctx.fillRect(2.45, d.h, 0.1, 1.1); ctx.fillRect(2.2, d.h + 0.65, 0.6, 0.1);
    } else if (d.type === 'battlement' || d.type === 'pillars') {
      // 盤面の奥の壁（数 u ごと）
      const v = this.view, x0 = Math.floor((v.x0 - d.x) / 6) * 6;
      for (let x = Math.max(0, x0); x < Math.min(d.w, v.x1 - d.x + 6); x += 6) {
        if (d.type === 'battlement') { ctx.fillStyle = 'rgba(30,10,8,0.85)'; ctx.fillRect(x, 0, 4, 6); for (let k = 0; k < 4; k += 1.4) ctx.fillRect(x + k, 6, 0.8, 0.7); ctx.fillStyle = 'rgba(255,140,50,0.35)'; ctx.fillRect(x + 1.7, 3, 0.5, 1); }
        else { ctx.fillStyle = 'rgba(24,14,34,0.9)'; ctx.fillRect(x + 1, 0, 1.2, 12); ctx.fillStyle = 'rgba(216,178,90,0.25)'; ctx.fillRect(x + 0.9, 11.6, 1.4, 0.3); ctx.fillRect(x + 0.9, 0, 1.4, 0.3); }
      }
    } else if (d.type === 'stalactites') {
      const v = this.view;
      for (let x = Math.max(0, Math.floor(v.x0 - d.x)); x < Math.min(d.w, v.x1 - d.x); x++) { const h = 0.4 + ((x * 37) % 7) / 7; ctx.fillStyle = th.rock[1]; ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + 0.5, -h); ctx.lineTo(x + 1, 0); ctx.fill(); }
    } else if (d.type === 'tree') {
      ctx.fillStyle = '#120e14';
      const s = d.s || 1;
      deadTreeU(ctx, 0, 0, 4 * s, rng(d.x * 31 + 5));
    } else if (d.type === 'fence') {
      const gr = ctx.createLinearGradient(0, 1.3, 0, 0); gr.addColorStop(0, '#5a4a52'); gr.addColorStop(1, '#14101a'); ctx.fillStyle = gr;
      for (let x = 0; x < d.w; x += 0.5) { ctx.fillRect(x, 0, 0.07, 1.1); ctx.beginPath(); ctx.moveTo(x - 0.05, 1.1); ctx.lineTo(x + 0.035, 1.32); ctx.lineTo(x + 0.12, 1.1); ctx.fill(); ctx.fillStyle = 'rgba(150,80,40,0.5)'; ctx.fillRect(x + 0.01, 0.3 + ((x * 7) % 3) * 0.2, 0.05, 0.12); ctx.fillStyle = gr; }
      ctx.fillRect(0, 0.75, d.w, 0.06); ctx.fillRect(0, 0.3, d.w, 0.06); ctx.fillStyle = 'rgba(190,215,255,0.35)'; ctx.fillRect(0, 0.8, d.w, 0.015);
    } else if (d.type === 'well') {
      ctx.fillStyle = '#4a4040'; ctx.fillRect(-0.3, 0, 0.3, 1); ctx.fillRect(d.w, 0, 0.3, 1); ctx.fillStyle = '#2a2020'; ctx.fillRect(-0.1, 1, 0.12, 1.6); ctx.fillRect(d.w, 1, 0.12, 1.6); ctx.fillRect(-0.4, 2.6, d.w + 0.8, 0.2);
    }
  }
  decoFront(ctx, d, g) {
    this.at(ctx, d.x, d.y);
    if (d.type === 'grave') {
      // 風化した墓石: 形 3 種・苔・ひび・刻んだ十字・台座・月光の縁
      const h = d.h || 1, v = d.v, r = (k) => ((d.x * 9301 + k * 49297) % 233280) / 233280;
      ctx.lineJoin = 'round';
      ctx.beginPath(); ctx.rect(-0.02, 0, 1.04, 0.14); ctx.fillStyle = '#4a4656'; ctx.fill(); ctx.strokeStyle = PAL.outline; ctx.lineWidth = 0.03; ctx.stroke();
      ctx.beginPath();
      if (v === 0) { ctx.moveTo(0.1, 0.12); ctx.lineTo(0.1, h * 0.7); ctx.bezierCurveTo(0.1, h + 0.25, 0.9, h + 0.25, 0.9, h * 0.7); ctx.lineTo(0.9, 0.12); }
      else if (v === 1) { ctx.moveTo(0.4, 0.12); ctx.lineTo(0.4, h * 0.62); ctx.lineTo(0.14, h * 0.62); ctx.lineTo(0.14, h * 0.86); ctx.lineTo(0.4, h * 0.86); ctx.lineTo(0.4, h + 0.32); ctx.lineTo(0.6, h + 0.32); ctx.lineTo(0.6, h * 0.86); ctx.lineTo(0.86, h * 0.86); ctx.lineTo(0.86, h * 0.62); ctx.lineTo(0.6, h * 0.62); ctx.lineTo(0.6, 0.12); }
      else { ctx.moveTo(0.06, 0.12); ctx.lineTo(0.12, h + 0.02); ctx.lineTo(0.5, h + 0.14); ctx.lineTo(0.9, h + 0.04); ctx.lineTo(0.95, 0.12); }
      ctx.closePath();
      const gr = ctx.createLinearGradient(0.9, h + 0.3, 0.1, 0); gr.addColorStop(0, '#c4c0d0'); gr.addColorStop(0.4, '#8a8698'); gr.addColorStop(1, '#3e3a4a');
      ctx.fillStyle = gr; ctx.fill(); ctx.strokeStyle = PAL.outline; ctx.lineWidth = 0.04; ctx.stroke();
      ctx.save(); ctx.clip();
      ctx.fillStyle = 'rgba(70,110,70,0.6)'; for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.ellipse(0.15 + r(i) * 0.7, 0.15 + r(i + 5) * 0.35, 0.12 + r(i + 2) * 0.1, 0.06, 0, 0, TAU); ctx.fill(); }
      ctx.strokeStyle = 'rgba(20,18,30,0.65)'; ctx.lineWidth = 0.02; ctx.beginPath(); ctx.moveTo(0.3 + r(7) * 0.4, h); ctx.lineTo(0.4 + r(8) * 0.2, h * 0.6); ctx.lineTo(0.35 + r(9) * 0.3, h * 0.35); ctx.stroke();
      if (v !== 1) { ctx.strokeStyle = 'rgba(20,18,30,0.55)'; ctx.lineWidth = 0.035; ctx.beginPath(); ctx.moveTo(0.5, h * 0.82); ctx.lineTo(0.5, h * 0.42); ctx.moveTo(0.36, h * 0.7); ctx.lineTo(0.64, h * 0.7); ctx.stroke(); ctx.strokeStyle = 'rgba(255,255,255,0.18)'; ctx.lineWidth = 0.012; ctx.beginPath(); ctx.moveTo(0.52, h * 0.82); ctx.lineTo(0.52, h * 0.42); ctx.stroke(); }
      ctx.restore();
      ctx.strokeStyle = 'rgba(190,215,255,0.55)'; ctx.lineWidth = 0.035; ctx.beginPath(); if (v === 0) { ctx.moveTo(0.1, h * 0.7); ctx.bezierCurveTo(0.1, h + 0.2, 0.6, h + 0.2, 0.75, h + 0.12); } else { ctx.moveTo(0.12, h * 0.4); ctx.lineTo(0.12, h); } ctx.stroke();
    } else if (d.type === 'gate') {
      const closed = g.lockCam ? 1 : 0;
      this.gateK = (this.gateK ?? 0) + (closed - (this.gateK ?? 0)) * 0.12;
      const k = this.gateK;
      ctx.fillStyle = '#3a3440'; ctx.fillRect(-0.6, 0, 0.5, 6); ctx.fillRect(1.1, 0, 0.5, 6); ctx.fillRect(-0.6, 5.6, 2.2, 0.6);
      ctx.strokeStyle = '#1a1820'; ctx.lineWidth = 0.1;
      const top = 5.6, bottom = top - k * 5.6;
      for (let x = -0.05; x < 1.1; x += 0.28) { ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x, bottom); ctx.stroke(); }
      for (let y = top - 0.5; y > bottom; y -= 0.9) { ctx.beginPath(); ctx.moveTo(-0.1, y); ctx.lineTo(1.1, y); ctx.stroke(); }
      if (k > 0.05) { ctx.fillStyle = '#8a8490'; for (let x = -0.05; x < 1.1; x += 0.28) { ctx.beginPath(); ctx.moveTo(x - 0.06, bottom); ctx.lineTo(x, bottom - 0.25); ctx.lineTo(x + 0.06, bottom); ctx.fill(); } }
    } else if (d.type === 'rubble') {
      ctx.fillStyle = '#4a3e3a'; for (let i = 0; i < 6; i++) { ctx.beginPath(); ctx.ellipse((i % 3) + 0.5, Math.floor(i / 3) * 1.2 + 0.5, 0.6, 0.45, i, 0, TAU); ctx.fill(); }
    }
  }
  moverArt(ctx, m) {
    const th = this.th;
    if (m.bell) { // 落ちる鐘: 青銅の鐘。吊られている間は鎖、揺れる間は首を振り、落ちたら床に刺さって足場になる（切れた鎖が天井に残る）
      const w = m.w, H = 1.3, top = m.y - m.cy;
      ctx.strokeStyle = '#6a6470'; ctx.lineWidth = 0.05;
      if (m.st === 'idle' || m.st === 'shake' || !m.st) { ctx.beginPath(); for (let y = 0; y < top + 0.3; y += 0.22) { ctx.moveTo(w / 2 - 0.05, y); ctx.lineTo(w / 2 + 0.05, y + 0.18); } ctx.stroke(); }
      else { ctx.beginPath(); for (let y = top - 0.6; y < top + 0.3; y += 0.22) { ctx.moveTo(w / 2 - 0.05, y); ctx.lineTo(w / 2 + 0.05, y + 0.18); } ctx.stroke(); }
      const sw = m.st === 'shake' ? Math.sin(this.time * 38) * 0.18 * (0.4 + m.t * 1.5) : m.st === 'idle' ? Math.sin(this.time * 1.3 + m.x) * 0.03 : 0;
      ctx.save(); ctx.translate(w / 2, 0); ctx.rotate(sw);
      ctx.fillStyle = lin(ctx, -w / 2, 0, w / 2, 0, ['#5a4a24', '#c8a050', '#8a6a30', '#3a2c14']);
      ctx.beginPath(); ctx.moveTo(-0.22, 0); ctx.quadraticCurveTo(-0.42, -0.1, -0.46, -0.6); ctx.quadraticCurveTo(-0.5, -1.05, -w / 2, -H + 0.06); ctx.lineTo(w / 2, -H + 0.06); ctx.quadraticCurveTo(0.5, -1.05, 0.46, -0.6); ctx.quadraticCurveTo(0.42, -0.1, 0.22, 0); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(20,12,4,0.95)'; ctx.lineWidth = 0.05; ctx.stroke();
      ctx.fillStyle = '#3a2c14'; ctx.fillRect(-w / 2, -H + 0.02, w, 0.1); ctx.fillRect(-0.4, -0.75, 0.8, 0.06);
      ctx.fillStyle = 'rgba(255,240,190,0.45)'; ctx.fillRect(-0.3, -1.0, 0.06, 0.7);
      if (m.st !== 'landed') { ctx.fillStyle = '#2a2010'; ctx.beginPath(); ctx.arc(Math.sin(this.time * 38) * (m.st === 'shake' ? 0.12 : 0), -H + 0.02, 0.12, 0, TAU); ctx.fill(); }
      ctx.restore();
      if (m.st === 'shake') { ctx.strokeStyle = `rgba(255,230,160,${0.5 + 0.5 * Math.sin(this.time * 20)})`; ctx.lineWidth = 0.04; for (const d of [-1, 1]) { ctx.beginPath(); ctx.arc(w / 2, -0.6, 0.8 + (this.time * 3 % 1) * 0.4, d > 0 ? -0.6 : Math.PI - 0.6, d > 0 ? 0.6 : Math.PI + 0.6); ctx.stroke(); } }
      return;
    }
    if (m.swing) { // 揺れる吊り足場: 天井の金具から 2 本の縄で吊った板。揺れても板は水平（縄が斜めになる）
      const w = m.w, L = m.swing.len, a = m.ang || 0, px = w / 2 - L * Math.sin(a), py = L * Math.cos(a);
      ctx.strokeStyle = '#8a6a44'; ctx.lineWidth = 0.05; ctx.beginPath(); ctx.moveTo(0.2, -0.05); ctx.lineTo(px - 0.08, py); ctx.moveTo(w - 0.2, -0.05); ctx.lineTo(px + 0.08, py); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,230,180,0.35)'; ctx.lineWidth = 0.015; ctx.beginPath(); ctx.moveTo(0.2, -0.05); ctx.lineTo(px - 0.08, py); ctx.stroke();
      ctx.fillStyle = '#3a3440'; ctx.fillRect(px - 0.22, py - 0.06, 0.44, 0.12); ctx.strokeStyle = '#6a6470'; ctx.lineWidth = 0.04; ctx.beginPath(); ctx.arc(px, py - 0.06, 0.08, 0, TAU); ctx.stroke();
      ctx.fillStyle = lin(ctx, 0, 0, 0, -0.3, ['#a07848', '#6a4a2a', '#3a2614']); ctx.fillRect(0, -0.3, w, 0.3);
      ctx.strokeStyle = 'rgba(20,10,4,0.9)'; ctx.lineWidth = 0.04; ctx.strokeRect(0, -0.3, w, 0.3);
      ctx.strokeStyle = 'rgba(30,16,6,0.7)'; ctx.lineWidth = 0.025; ctx.beginPath(); for (let x = 0.6; x < w; x += 0.6) { ctx.moveTo(x, 0); ctx.lineTo(x, -0.3); } ctx.stroke();
      ctx.fillStyle = '#c8b890'; for (const x of [0.2, w - 0.2]) { ctx.beginPath(); ctx.arc(x, -0.1, 0.045, 0, TAU); ctx.fill(); }
      ctx.fillStyle = 'rgba(255,220,160,0.25)'; ctx.fillRect(0.02, -0.06, w - 0.04, 0.04);
      return;
    }
    if (m.sink) { // 沈む墓土の塚: 土の盛り上がりに草と傾いた小さな十字。沈む間は泥の泡が立つ
      const w = m.w;
      ctx.fillStyle = lin(ctx, 0, 0.1, 0, -1.2, ['#5a4632', '#3a2c20', '#20160f']); ctx.beginPath(); ctx.moveTo(-0.05, 0); ctx.quadraticCurveTo(w / 2, 0.1, w + 0.05, 0); ctx.lineTo(w - 0.1, -1.2); ctx.lineTo(0.1, -1.2); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(8,6,4,0.9)'; ctx.lineWidth = 0.05; ctx.stroke();
      ctx.strokeStyle = '#4f7a3a'; ctx.lineWidth = 0.04; ctx.beginPath(); for (let i = 0; i < 9; i++) { const x = 0.1 + i * (w - 0.2) / 8, h = 0.12 + ((i * 37) % 5) * 0.03; ctx.moveTo(x, 0.03); ctx.lineTo(x + Math.sin(this.time * 2 + i) * 0.04, 0.03 + h); } ctx.stroke();
      ctx.save(); ctx.translate(w * 0.7, 0.18); ctx.rotate(-0.25); ctx.fillStyle = '#8a8296'; ctx.fillRect(-0.04, 0, 0.08, 0.5); ctx.fillRect(-0.16, 0.3, 0.32, 0.08); ctx.restore();
      if (m.sinking) { ctx.fillStyle = 'rgba(120,96,70,0.8)'; for (let i = 0; i < 4; i++) { const q = (this.time * 2 + i * 0.25) % 1; ctx.beginPath(); ctx.arc(0.2 + i * (w - 0.4) / 3, 0.05 + q * 0.25, 0.05 * (1 - q) + 0.02, 0, TAU); ctx.fill(); } }
      return;
    }
    if (m.blink) { // 消えては現れる石板: 紫の魔力の光。消える前は点滅、現れるときは光から形になる
      if (m.off) { ctx.globalAlpha = 0.18; ctx.strokeStyle = '#b080ff'; ctx.setLineDash([0.15, 0.12]); ctx.lineWidth = 0.04; ctx.strokeRect(0, -0.4, m.w, 0.4); ctx.setLineDash([]); ctx.globalAlpha = 1; return; }
      const fl = m.warn ? (Math.sin(this.time * 40) > 0 ? 0.35 : 1) : 1; ctx.globalAlpha = fl * (1 - m.appear * 0.7);
      ctx.fillStyle = lin(ctx, 0, 0, 0, -0.42, ['#b8a8e8', '#6a50b0', '#2a1c50']); ctx.fillRect(0, -0.42, m.w, 0.42);
      ctx.strokeStyle = 'rgba(10,6,20,0.9)'; ctx.lineWidth = 0.05; ctx.strokeRect(0, -0.42, m.w, 0.42);
      ctx.fillStyle = '#f0e0ff'; ctx.fillRect(0.04, -0.07, m.w - 0.08, 0.06); ctx.fillStyle = '#ffd36a'; for (const x of [0.18, m.w - 0.18]) { ctx.beginPath(); ctx.arc(x, -0.22, 0.07, 0, TAU); ctx.fill(); }
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = `rgba(200,160,255,${0.35 + 0.25 * Math.sin(this.time * 6)})`; ctx.font = '0.28px serif'; ctx.textAlign = 'center'; ctx.scale(1, -1); ctx.fillText('✦', m.w / 2, 0.3); ctx.restore();
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; const gr = ctx.createLinearGradient(0, 0, 0, -0.9); gr.addColorStop(0, 'rgba(170,120,255,0.35)'); gr.addColorStop(1, 'rgba(170,120,255,0)'); ctx.fillStyle = gr; ctx.fillRect(0, -0.9, m.w, 0.5); ctx.restore();
      ctx.globalAlpha = 1; return;
    }
    if (m.crumble) { // 崩れる石: ひびの入った石板。震え→崩れ落ちる（割れて回りながら落ちる）→戻るときはふわっと現れる
      if (m.st === 'gone') return;
      const shake = m.st === 'shake' ? Math.sin(this.time * 70) * 0.05 * (0.5 + m.t * 1.5) : 0;
      ctx.translate(shake, 0); if (m.back > 0) ctx.globalAlpha = 1 - m.back / 0.4;
      const parts = m.st === 'fall' ? 3 : 1;
      for (let k = 0; k < parts; k++) {
        ctx.save(); const w = m.w / parts; ctx.translate(k * w + w / 2, -0.25); if (m.st === 'fall') { ctx.rotate((k - 1) * m.t * 1.2); ctx.translate((k - 1) * m.t * 0.6, 0); ctx.globalAlpha = Math.max(0, 1 - m.t / 1.4); }
        ctx.fillStyle = lin(ctx, 0, 0.25, 0, -0.25, ['#a59fb0', '#6c6678', '#3f3a4a']); ctx.beginPath(); ctx.moveTo(-w / 2, 0.22); ctx.lineTo(w / 2, 0.24); ctx.lineTo(w / 2 - 0.05, -0.2); ctx.lineTo(-w / 2 + 0.08, -0.24); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = 'rgba(10,8,14,0.85)'; ctx.lineWidth = 0.05; ctx.stroke();
        ctx.strokeStyle = 'rgba(20,16,26,0.9)'; ctx.lineWidth = 0.035; ctx.beginPath(); ctx.moveTo(-w * 0.2, 0.22); ctx.lineTo(-w * 0.05, 0.02); ctx.lineTo(-w * 0.18, -0.2); ctx.moveTo(-w * 0.05, 0.02); ctx.lineTo(w * 0.25, -0.05); ctx.stroke();
        ctx.fillStyle = 'rgba(255,245,230,0.22)'; ctx.fillRect(-w / 2 + 0.05, 0.16, w - 0.1, 0.05);
        ctx.restore();
      }
      if (m.st === 'shake') { ctx.fillStyle = 'rgba(200,190,170,0.8)'; for (let i = 0; i < 4; i++) { const q = (this.time * 3 + i * 0.25) % 1; ctx.fillRect(0.2 + i * (m.w - 0.4) / 3, -0.5 - q * 0.8, 0.06, 0.06); } }
      ctx.globalAlpha = 1; return;
    }
    ctx.fillStyle = lin(ctx, 0, 0, 0, -0.5, th.plat); ctx.fillRect(0, -0.45, m.w, 0.45);
    ctx.fillStyle = 'rgba(255,240,220,0.2)'; ctx.fillRect(0, -0.05, m.w, 0.05);
    ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.lineWidth = 0.05; ctx.strokeRect(0, -0.45, m.w, 0.45);
    ctx.fillStyle = '#2a2a30'; for (const x of [0.25, m.w - 0.25]) { ctx.beginPath(); ctx.arc(x, -0.22, 0.09, 0, TAU); ctx.fill(); }
    if (m.ay) { ctx.strokeStyle = 'rgba(30,30,36,0.8)'; ctx.lineWidth = 0.04; for (const x of [0.3, m.w - 0.3]) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 12); ctx.stroke(); } }
  }
  jetArt(ctx, j, time) {
    this.at(ctx, j.x, j.y);
    ctx.fillStyle = '#2a1a18'; ctx.fillRect(0.15, -0.05, 0.7, 0.18); ctx.fillStyle = '#ff6a20'; ctx.fillRect(0.3, 0.06, 0.4, 0.05);
    if (j.warn) { for (let i = 0; i < 5; i++) { const k = (time * 3 + i * 0.2) % 1; ctx.fillStyle = `rgba(255,200,90,${1 - k})`; ctx.fillRect(0.4 + Math.sin(i * 7 + time * 10) * 0.25, 0.1 + k * 0.9, 0.06, 0.06); } }
    if (j.on) {
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 4; i++) { const ph = time * 20 + i; const w = 0.45 + 0.1 * Math.sin(ph); const g = ctx.createLinearGradient(0, 0, 0, j.h); g.addColorStop(0, 'rgba(255,250,210,0.95)'); g.addColorStop(0.5, 'rgba(255,140,40,0.75)'); g.addColorStop(1, 'rgba(200,30,10,0)'); ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(0.5 - w / 2, 0); ctx.quadraticCurveTo(0.5 + Math.sin(ph) * 0.2, j.h * 0.6, 0.5, j.h + 0.3); ctx.quadraticCurveTo(0.5 - Math.sin(ph) * 0.2, j.h * 0.5, 0.5 + w / 2, 0); ctx.fill(); }
      ctx.restore();
    }
  }
  drawTitleBack(ctx) {
    if (!this.titleDef) { this.titleDef = { id: 1, theme: 'graveyard', vertical: false, deco: [], W: 200, H: 20 }; this.def = this.titleDef; this.buildStage(this.titleDef); this.def = null; }
    const keep = this.def; this.def = this.titleDef; this.th = THEMES.graveyard;
    ctx.save(); this.fieldBackup = this.field; this.field = { x: 0, y: 0, w: this.W, h: this.H }; const skyKeep = [this.skyImg, this.fogImg, this.tintImg, this.skyTheme]; [this.skyImg, this.fogImg, this.tintImg, this.skyTheme] = this.titleSky || [];
    if (!this.titleBg || this.titleBg.W !== Math.round(this.W * 1.5)) { const T0 = this.T; this.T = this.H / VH; this.titleBg = this.buildBackground(this.titleDef); this.T = T0; }
    const bgKeep = this.bg; this.bg = this.titleBg;
    this.drawSky(ctx, this.time * 0.6, VH / 2);
    this.titleSky = [this.skyImg, this.fogImg, this.tintImg, this.skyTheme]; [this.skyImg, this.fogImg, this.tintImg, this.skyTheme] = skyKeep;
    this.bg = bgKeep; this.field = this.fieldBackup; this.def = keep;
    ctx.fillStyle = 'rgba(0,0,10,0.25)'; ctx.fillRect(0, 0, this.W, this.H);
    // 丘と、その上で月を見上げる騎士（マントと羽根は風で揺れる）
    const W = this.W, H = this.H, U = H / 13.5, hx = W * 0.8, hy = H * 0.86;
    ctx.save(); ctx.fillStyle = '#05060f'; ctx.beginPath(); ctx.moveTo(W * 0.52, H); ctx.quadraticCurveTo(W * 0.66, hy - U * 0.1, hx, hy); ctx.quadraticCurveTo(W * 0.95, hy + U * 0.2, W * 1.02, hy + U * 0.6); ctx.lineTo(W * 1.02, H); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(170,205,255,0.35)'; ctx.lineWidth = U * 0.04; ctx.beginPath(); ctx.moveTo(W * 0.62, hy + U * 0.6); ctx.quadraticCurveTo(W * 0.7, hy, hx, hy); ctx.stroke(); ctx.restore();
    const tp = { state: 'idle', st: 0, walkPhase: 0, climbPhase: 0, throwT: 0, landT: 0, turnT: 0, armor: true, deadT: 0, face: -1, vx: -2.5 * (1 + Math.sin(this.time * 0.7)), vy: 0, x: 0, y: 0 };
    ctx.save(); ctx.setTransform(-U * 1.6, 0, 0, -U * 1.6, hx, hy);
    const fakeG = null; void fakeG;
    const P = knightPose(tp, this.time), J = knightJoints(P, 1);
    this.titleCape = this.titleCape || Array.from({ length: 7 }, (_, i) => [J.sh[0] - 0.12 - i * 0.06, J.sh[1] - i * 0.12]);
    const C = this.titleCape; for (let i = 1; i < C.length; i++) { const wv = Math.sin(this.time * 2.2 - i * 0.6) * 0.05 * i; C[i] = [J.sh[0] - 0.12 - i * (0.07 + Math.sin(this.time * 0.7) * 0.02) - 0.02 * i * i, J.sh[1] - i * 0.115 + wv]; }
    drawKnight(ctx, tp, this.time, { pose: P, cape: C, plume: 0.35 + Math.sin(this.time * 2.5) * 0.12 });
    ctx.restore();
    // 流れる霧の帯
    for (let i = 0; i < 3; i++) { const yy = H * (0.78 + i * 0.07), off = ((this.time * (20 + i * 12)) % W); const gr = ctx.createLinearGradient(0, yy - U, 0, yy + U); gr.addColorStop(0, 'rgba(150,170,220,0)'); gr.addColorStop(0.5, `rgba(150,170,220,${0.08 + i * 0.03})`); gr.addColorStop(1, 'rgba(150,170,220,0)'); ctx.fillStyle = gr; for (const dx of [-W, 0]) { ctx.beginPath(); ctx.ellipse(off + dx + W * 0.3, yy, W * 0.45, U * 0.8, 0, 0, TAU); ctx.ellipse(off + dx + W * 0.85, yy + U * 0.2, W * 0.35, U * 0.6, 0, 0, TAU); ctx.fill(); } }
    ctx.restore();
  }
  // 魔物図鑑の絵: 左側に大きく。まだ倒していないものは黒い影だけ
  drawZukan(ctx) {
    const z = this.app.zukanEntry(), W = this.W, H = this.H;
    ctx.fillStyle = 'rgba(2,2,10,0.55)'; ctx.fillRect(0, 0, W, H);
    const P = H > W * 1.15, size = z.kind === 'boss' ? 4.2 : 2.4, cx = P ? W * 0.5 : W * 0.25, base = P ? H * 0.72 : H * 0.66; // 縦長の画面は説明の下・メニューの上に大きく
    const U = (P ? Math.min(H * 0.3, W * 0.8) : H * 0.5) / size;
    const gr = ctx.createRadialGradient(cx, base - U * size * 0.45, 0, cx, base - U * size * 0.45, U * size * 0.9); gr.addColorStop(0, 'rgba(120,140,220,0.35)'); gr.addColorStop(1, 'rgba(120,140,220,0)'); ctx.fillStyle = gr; ctx.fillRect(0, 0, P ? W : W * 0.5, H);
    ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.beginPath(); ctx.ellipse(cx, base, U * size * 0.32, U * 0.18, 0, 0, TAU); ctx.fill();
    const px = Math.ceil(P ? W : W * 0.5), py = Math.ceil(H * 0.8);
    if (!this.zkCv || this.zkCv.width !== px || this.zkCv.height !== py) { this.zkCv = document.createElement('canvas'); this.zkCv.width = px; this.zkCv.height = py; }
    const c = this.zkCv.getContext('2d'); c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, px, py);
    c.setTransform(U, 0, 0, -U, cx, base - (H - py) * 0 );
    const t = this.time;
    // 攻撃の型を繰り返し再生: 構え → 予備動作 → 攻撃後 → 被弾の光（4.5 秒周期。倒した魔物だけ）
    // ボスは予兆を順に再生（1 つ 3 秒: 構え 1.0 → 予兆 1.5 → 構え 0.5）。予兆の光の色と攻撃の名前を下に並べる
    const tells = z.kind === 'boss' && z.tells ? z.tells : null, TC = tells ? 3 : 4.5;
    const ti = tells && z.seen ? Math.floor(t / TC) % tells.length : 0;
    const cyc = z.seen ? (tells ? (t % TC) * 1.5 + 0.1 : t % 4.5) : 0, baseSt = z.type === 'ghoul' ? 'walk' : 'idle';
    const st = cyc < 1.6 ? baseSt : cyc < 3.1 ? (tells ? tells[ti][0] : 'windup') : cyc < 3.7 ? (z.kind === 'boss' ? 'idle' : 'recover') : baseSt;
    const lt = cyc < 1.6 ? t % 2 : cyc < 3.1 ? (cyc - 1.6) / 1.5 * 1.0 : cyc < 3.7 ? cyc - 3.1 : t % 2, hitT = !tells && cyc >= 3.1 && cyc < 3.35 ? 0.15 : 0;
    const tellCol = tells && cyc >= 1.6 && cyc < 3.1 ? BOSS_TELL[st] : null;
    if (tellCol && z.seen) { const k = Math.min(1, (cyc - 1.6) / 1.2), pu = 0.55 + 0.45 * Math.sin(t * (6 + 18 * k)), gy = base - U * size * 0.45, rr = U * (1.6 + 1.6 * k); const g2 = ctx.createRadialGradient(cx, gy, 0, cx, gy, rr); g2.addColorStop(0, `rgba(${tellCol},${0.55 * pu})`); g2.addColorStop(1, `rgba(${tellCol},0)`); ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = g2; ctx.fillRect(cx - rr, gy - rr, rr * 2, rr * 2); ctx.restore(); }
    this.zkPhase = st;
    try {
      if (z.kind === 'boss') drawBoss(c, { type: z.type, st, t: lt, x: 0, y: 0, x0: 0, vx: 0, vy: 0, face: 1, hitT, phase: 1, hp: 1, max: 1, deadT: 0, w: 2, h: 3, n: 1 }, t);
      else drawEnemy(c, { type: z.type, st, t: lt, x: t * 0.6, y: 0, vx: 0, vy: 0, face: 1, hitT, dead: false, deadT: 0, phase: 0.5, hp: 1, max: 1, w: 1, h: 1.5, down: false, ground: true }, t);
    } catch (err) { void err; }
    if (!z.seen) { c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = 'source-atop'; c.fillStyle = '#05060c'; c.fillRect(0, 0, px, py); c.globalCompositeOperation = 'source-over'; }
    ctx.drawImage(this.zkCv, 0, 0);
    this.app.zkTell = ti; // 予兆の色の凡例は右の説明欄（ui.js）に出す。今どれを再生しているか
    if (!z.seen) { ctx.save(); ctx.font = `700 ${U * 1.2}px serif`; ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(200,210,255,0.5)'; ctx.fillText('？', cx, base - U * size * 0.4); ctx.restore(); }
  }
  // 図鑑の雑魚の頁: 「溜めの姿」（予兆の状態で止めた絵）→「避け方」（騎士・攻撃の線・逃げ道の矢印の図）
  zukanTell(ctx, bx, by, bw, bh, z, s, labPx) {
    const big = !!labPx && labPx > 18 * s * 1.05; // スマホで見出しを大きくしたときは、箱ごとの見出しをやめて 1 行にまとめる（箱が狭く重なるため）
    const t = this.time, lab = labPx || 18 * s, ih = bh - lab - 6 * s, U = ih / 3.0, lw = Math.min(ih * 1.15, bw * 0.3), rw = Math.min(U * 6.2, bw - lw - 40 * s);
    const box = (x, w, title) => { ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(x, by + lab + 4 * s, w, ih); ctx.strokeStyle = 'rgba(217,179,92,0.45)'; ctx.lineWidth = Math.max(1, s); ctx.strokeRect(x + 0.5, by + lab + 4 * s + 0.5, w - 1, ih - 1);
      if (big) return; ctx.fillStyle = '#d9b35c'; ctx.font = `700 ${lab * 0.95}px sans-serif`; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; ctx.fillText(title, x, by + lab * 0.9); };
    const gy = by + lab + 4 * s + ih * 0.88; // 地面の線
    const W2 = (x0, ux) => (ctx2) => ctx2.setTransform(U * ux, 0, 0, -U, x0, gy);
    const enemy = (x0, st, et, face, sc = 1, y = 0) => { ctx.save(); ctx.setTransform(U * sc * face, 0, 0, -U * sc, x0, gy - y * U); try { drawEnemy(ctx, { type: z.type, st, t: et, x: 0, y: 0, vx: 0, vy: 0, face: 1, hitT: 0, dead: false, deadT: 0, phase: 0.5, hp: 1, max: 1, w: 1, h: 1.5, down: false, ground: true }, t); } catch (err) { void err; } ctx.restore(); };
    const knight = (x0, state, y = 0, sc = 0.8) => { ctx.save(); ctx.setTransform(U * sc, 0, 0, -U * sc, x0, gy - y * U); try { drawKnight(ctx, { state, st: 1, prev: null, armor: true, face: 1, throwT: 0, walkPhase: 0.6, climbPhase: 0, landT: 0, turnT: 0, deadT: 0, vx: 0, vy: 0, x: 0, y: 0 }, t, { weapon: 'lance', pixel: true, time: t }); } catch (err) { void err; } ctx.restore(); };
    // 左: 溜めの姿（予兆の状態の中ほどで止める）
    const lx = bx; box(lx, lw, '溜めの姿');
    ctx.save(); ctx.beginPath(); ctx.rect(lx, by + lab + 4 * s, lw, ih); ctx.clip();
    { const glow = ctx.createRadialGradient(lx + lw / 2, gy - U, 0, lx + lw / 2, gy - U, U * 1.6); glow.addColorStop(0, `rgba(255,120,90,${0.25 + 0.15 * Math.sin(t * 8)})`); glow.addColorStop(1, 'rgba(255,120,90,0)'); ctx.fillStyle = glow; ctx.fillRect(lx, by, lw, bh); }
    enemy(lx + lw / 2, z.tell, z.tell === 'emerge' ? 0.55 : 0.45 + 0.1 * Math.sin(t * 6), 1, z.type === 'brute' ? 0.62 : 0.85, z.type === 'imp' ? 0.6 : 0);
    ctx.restore();
    // 矢印
    const ax = lx + lw + 8 * s, ay = by + lab + 4 * s + ih / 2; ctx.fillStyle = '#d9b35c'; ctx.beginPath(); ctx.moveTo(ax, ay - 7 * s); ctx.lineTo(ax + 14 * s, ay); ctx.lineTo(ax, ay + 7 * s); ctx.closePath(); ctx.fill();
    // 右: 避け方の図
    const rx = ax + 22 * s; box(rx, rw, '避け方');
    if (big) { const h1 = '溜めの姿 → 避け方　', how = z.how || ''; ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left'; ctx.font = `700 ${lab * 0.95}px sans-serif`; const w1 = ctx.measureText(h1).width; ctx.font = `700 ${lab * 0.95}px sans-serif`; const w2 = ctx.measureText(how).width;
      let hx = bx; if (w1 + w2 <= bw) { ctx.fillStyle = '#d9b35c'; ctx.fillText(h1, hx, by + lab * 0.9); hx += w1; } ctx.fillStyle = '#9fe0ff'; ctx.fillText(how, hx, by + lab * 0.9); }
    else { ctx.fillStyle = '#9fe0ff'; ctx.font = `700 ${lab * 0.9}px sans-serif`; ctx.textAlign = 'right'; ctx.fillText(z.how || '', rx + rw, by + lab * 0.9); }
    ctx.save(); ctx.beginPath(); ctx.rect(rx, by + lab + 4 * s, rw, ih); ctx.clip();
    ctx.strokeStyle = 'rgba(200,210,255,0.35)'; ctx.lineWidth = Math.max(1, s); ctx.beginPath(); ctx.moveTo(rx, gy); ctx.lineTo(rx + rw, gy); ctx.stroke();
    const X = (u) => rx + u * U, Y = (u) => gy - u * U, ex = rw / U - 1.0;
    const path = (pts, col, dash, w = 2.5) => { ctx.strokeStyle = col; ctx.lineWidth = w * s; ctx.setLineDash(dash ? [6 * s, 5 * s] : []); ctx.beginPath(); pts.forEach(([u, v], i) => (i ? ctx.lineTo(X(u), Y(v)) : ctx.moveTo(X(u), Y(v)))); ctx.stroke(); ctx.setLineDash([]); };
    const curve = (a, c, b, col, dash, w = 2.5) => { ctx.strokeStyle = col; ctx.lineWidth = w * s; ctx.setLineDash(dash ? [6 * s, 5 * s] : []); ctx.beginPath(); ctx.moveTo(X(a[0]), Y(a[1])); ctx.quadraticCurveTo(X(c[0]), Y(c[1]), X(b[0]), Y(b[1])); ctx.stroke(); ctx.setLineDash([]); };
    const head = (u, v, ang, col) => { ctx.fillStyle = col; ctx.save(); ctx.translate(X(u), Y(v)); ctx.rotate(-ang); ctx.beginPath(); ctx.moveTo(8 * s, 0); ctx.lineTo(-5 * s, -6 * s); ctx.lineTo(-5 * s, 6 * s); ctx.closePath(); ctx.fill(); ctx.restore(); };
    const RED = 'rgba(255,110,90,0.95)', CY = '#7fe0ff', k = (t * 0.6) % 1; // 攻撃の線の上を動く点（向きが分かる）
    const dot = (u, v) => { ctx.fillStyle = '#ffd0c0'; ctx.beginPath(); ctx.arc(X(u), Y(v), 3 * s, 0, TAU); ctx.fill(); };
    const d = z.dodge;
    if (d === 'crouch') { enemy(X(ex), 'windup', 0.5, -1, 0.75); curve([ex - 0.4, 1.9], [(ex + 1.2) / 2, 3.1], [0.3, 1.4], RED, true); head(0.3, 1.4, Math.PI + 0.5, RED); dot(ex - 0.4 + (0.3 - ex + 0.4) * k, 1.9 + (1.4 - 1.9) * k + 1.2 * Math.sin(k * Math.PI)); knight(X(1.1), 'crouch'); path([[1.1, 2.6], [1.1, 1.9]], CY, false, 3); head(1.1, 1.75, -Math.PI / 2, CY); }
    else if (d === 'side') { enemy(X(ex - 0.6), 'warn', 0.5, -1, 0.75, 1.9); path([[ex - 0.6, 2.3], [1.4, 0.3]], RED, true); head(1.4, 0.3, Math.PI + 0.75, RED); dot(ex - 0.6 + (1.4 - ex + 0.6) * k, 2.3 - 2.0 * k); knight(X(1.6), 'run'); path([[1.3, 0.35], [0.3, 0.35]], CY, false, 3); head(0.2, 0.35, Math.PI, CY); }
    else if (d === 'jump') { if (z.type === 'turret') { enemy(X(ex), 'warn', 0.5, -1, 0.75); path([[ex - 0.4, 0.8], [0.2, 0.8]], RED, true); head(0.2, 0.8, Math.PI, RED); dot(ex - 0.4 - (ex - 0.6) * k, 0.8); } else { enemy(X(ex), 'charge', 0.5, -1, 0.75); path([[ex - 0.6, 0.45], [0.2, 0.45]], RED, true); head(0.2, 0.45, Math.PI, RED); dot(ex - 0.6 - (ex - 0.8) * k, 0.45); }
      curve([0.4, 0.1], [1.6, 3.2], [2.8, 0.1], CY, false, 3); head(2.8, 0.1, -1.0, CY); knight(X(1.6), 'jump', 1.25, 0.7); }
    else if (d === 'away') { const lx2 = 2.2; enemy(X(ex), 'hop', 0.4, -1, 0.75, 0.2); curve([ex - 0.3, 1.0], [(ex + lx2) / 2, 3.2], [lx2, 0.05], RED, true); ctx.strokeStyle = RED; ctx.lineWidth = 3 * s; ctx.beginPath(); ctx.moveTo(X(lx2 - 0.3), Y(0.35)); ctx.lineTo(X(lx2 + 0.3), Y(-0.05)); ctx.moveTo(X(lx2 + 0.3), Y(0.35)); ctx.lineTo(X(lx2 - 0.3), Y(-0.05)); ctx.stroke(); knight(X(1.0), 'run'); path([[0.75, 0.35], [0.15, 0.35]], CY, false, 3); head(0.05, 0.35, Math.PI, CY); }
    else if (d === 'wait') { ctx.fillStyle = '#4b3a2a'; ctx.beginPath(); ctx.ellipse(X(ex - 1.6), gy, U * 0.5, U * 0.18, 0, Math.PI, 0); ctx.fill(); path([[ex - 1.6, 0.3], [ex - 1.6, 1.1]], RED, true); head(ex - 1.6, 1.2, Math.PI / 2, RED); enemy(X(ex), 'walk', 0.4, -1, 0.75); knight(X(0.9), 'idle'); path([[1.4, 1.1], [ex - 0.4, 1.1]], CY, true, 3); head(ex - 0.35, 1.1, 0, CY); }
    else if (d === 'shoot') { enemy(X(ex), 'cast', 0.45, -1, 0.75); ctx.strokeStyle = `rgba(190,120,255,${0.6 + 0.3 * Math.sin(t * 8)})`; ctx.lineWidth = 2 * s; ctx.beginPath(); ctx.ellipse(X(ex), gy, U * 0.7, U * 0.16, 0, 0, TAU); ctx.stroke(); knight(X(0.9), 'idle'); path([[1.4, 1.1], [ex - 0.4, 1.1]], CY, true, 3); head(ex - 0.35, 1.1, 0, CY); }
    else if (d === 'arc') { enemy(X(ex), 'windup', 0.3, -1, 0.55); path([[1.4, 1.0], [ex - 0.9, 1.0]], RED, true); ctx.strokeStyle = RED; ctx.lineWidth = 3 * s; const cx2 = ex - 0.8; ctx.beginPath(); ctx.moveTo(X(cx2 - 0.2), Y(1.25)); ctx.lineTo(X(cx2 + 0.2), Y(0.75)); ctx.moveTo(X(cx2 + 0.2), Y(1.25)); ctx.lineTo(X(cx2 - 0.2), Y(0.75)); ctx.stroke(); curve([1.4, 1.4], [(ex + 1.4) / 2, 3.4], [ex - 0.1, 1.8], CY, true, 3); head(ex - 0.1, 1.8, -0.9, CY); knight(X(0.9), 'idle'); }
    ctx.restore();
  }
  // 被弾した敵: 小さな別のキャンバスに描いて、その絵の上だけを白→赤に光らせてから重ねる（周りの背景は光らない）
  drawFlashed(ctx, x, y, face, sx, sy, k, fn) {
    const T = this.view.T, S = 6, px = Math.ceil(S * T);
    if (!this.flashCv || this.flashCv.width !== px) { this.flashCv = document.createElement('canvas'); this.flashCv.width = this.flashCv.height = px; }
    const c = this.flashCv.getContext('2d');
    c.globalCompositeOperation = 'source-over'; c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, px, px);
    c.setTransform(T * face * sx, 0, 0, -T * sy, px / 2, px - T * 1.5); fn(c);
    c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = 'source-atop';
    c.fillStyle = k > 0.5 ? `rgba(255,255,255,${Math.min(1, k) * 0.9})` : `rgba(255,90,70,${k * 1.2})`; c.fillRect(0, 0, px, px);
    const v = this.view; ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(this.flashCv, v.ox + x * T - px / 2, v.oy - y * T - (px - T * 1.5)); ctx.restore();
  }
  // ボスは別のキャンバスに描き、月光色の影絵を左上へずらして後ろに置く（縁が光って見える）
  // ボスの予兆の光: 溜めの間は体の後ろに色付きの輝き（溜めるほど大きく速く脈打つ）、攻撃が出た瞬間に同じ色の閃光の輪
  bossTellFX(ctx, b, x, y, time) {
    const tl = bossTell(b, time), cy = y + (b.h || 2) * 0.55;
    if (tl) { this.tellCol = tl.col; this.tellWas = true; } else if (this.tellWas) { this.tellWas = false; this.tellFlash = 0.22; }
    if (this.tellFlash > 0) this.tellFlash -= this.lastDt || 1 / 60;
    if (!tl && !(this.tellFlash > 0)) return;
    const [R, G, B] = this.tellCol;
    this.at(ctx, x, cy); ctx.save(); ctx.globalCompositeOperation = 'lighter';
    if (tl) { const r = tl.r * (b.w || 2) * 0.7, a = (0.18 + 0.32 * tl.k) * tl.pulse; const gr = ctx.createRadialGradient(0, 0, 0, 0, 0, r); gr.addColorStop(0, `rgba(${R},${G},${B},${a})`); gr.addColorStop(1, `rgba(${R},${G},${B},0)`); ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.fill();
      ctx.strokeStyle = `rgba(${R},${G},${B},${0.5 * tl.k})`; ctx.lineWidth = 0.06; for (let i = 0; i < 6; i++) { const a2 = i * TAU / 6 + time * 2, q = (time * (1 + 2 * tl.k) + i / 6) % 1, r0 = r * (1 - q), r1 = r0 + 0.25; ctx.beginPath(); ctx.moveTo(Math.cos(a2) * r1, Math.sin(a2) * r1); ctx.lineTo(Math.cos(a2) * r0, Math.sin(a2) * r0); ctx.stroke(); } } // 吸い込まれる光の筋
    if (this.tellFlash > 0) { const q = 1 - this.tellFlash / 0.22, r = (b.w || 2) * (0.6 + q * 1.6); ctx.strokeStyle = `rgba(255,255,255,${0.9 * (1 - q)})`; ctx.lineWidth = 0.14 * (1 - q) + 0.03; ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.stroke(); ctx.strokeStyle = `rgba(${R},${G},${B},${0.7 * (1 - q)})`; ctx.lineWidth = 0.3 * (1 - q); ctx.beginPath(); ctx.arc(0, 0, r * 0.8, 0, TAU); ctx.stroke(); }
    ctx.restore();
  }
  drawBossLit(ctx, b, x, y, time) {
    this.bossTellFX(ctx, b, x, y, time);
    // 予告の線（狙いの線・光線の高さ）は盤面を横切るので、その間は直接描く
    if ((b.type === 'lord' && b.st === 'sweepWind') || (b.type === 'warden' && b.st === 'diveWind')) { this.at(ctx, x, y, b.face || -1); b._direct = true; drawBoss(ctx, b, time); b._direct = false; return; }
    const T = this.view.T, S = 9, px = Math.ceil(S * T);
    if (!this.bossCv || this.bossCv.width !== px) { this.bossCv = document.createElement('canvas'); this.bossCv.width = this.bossCv.height = px; this.rimCv = document.createElement('canvas'); this.rimCv.width = this.rimCv.height = px; }
    const c = this.bossCv.getContext('2d'), r = this.rimCv.getContext('2d');
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, px, px);
    const f = b.face || -1;
    if (this.app.save.knightArt !== 'vector') { // ドット表示: 24 ドット／単位の板に描いてドット絵に置き直し、拡大して貼る
      const P = BOSS_PPU, key = `${Math.floor(time * 30)}|${b.type}|${f}`; let B = this._pbB;
      // 同じフレームで目印を描き直していたら、ボスの描き直しは 1 フレームだけ待つ（重い描き直しが重なると 16.7ms を超える）
      const busy = B && this._pbK !== key && LM_STATS.redraws !== this._lm0 && !this._pbWaited;
      this._pbWaited = busy;
      if (!busy && (!B || this._pbK !== key)) { B = this._pbB = bossBoard(S); this._pbK = key; B.c.setTransform(P * f, 0, 0, -P, B.n / 2, B.n - P * 1.2); b._anc = {}; drawBoss(B.c, b, time); pixelizeBoard(B.cv, b); b._anc = null; } // 描き直しは 1 秒 30 回（読み戻しが重いので間引く）
      c.imageSmoothingEnabled = false; c.drawImage(B.cv, 0, 0, B.n, B.n, 0, 0, px * B.n / (S * P), px * B.n / (S * P)); c.imageSmoothingEnabled = true;
    } else { c.setTransform(T * f, 0, 0, -T, px / 2, px - T * 1.2); drawBoss(c, b, time); }
    r.setTransform(1, 0, 0, 1, 0, 0); r.clearRect(0, 0, px, px); r.globalCompositeOperation = 'source-over'; r.drawImage(this.bossCv, 0, 0);
    r.globalCompositeOperation = 'source-in'; const tl = bossTell(b, time); r.fillStyle = tl ? `rgba(${tl.col[0]},${tl.col[1]},${tl.col[2]},${0.6 + 0.4 * tl.pulse})` : 'rgba(170,205,255,0.9)'; r.fillRect(0, 0, px, px); // 予兆の間は縁の光も予兆の色
    const v = this.view, sx = v.ox + x * T - px / 2, sy = v.oy - y * T - (px - T * 1.2);
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
    const I = bossIntro(b.type, b.introT), fx0 = sx + px / 2, fy0 = sy + px - T * 1.2; // 登場の見せ場（足元を中心に動かす）
    if (I.fx) this.introFX(ctx, I, fx0, fy0 - I.fy * T, T, time, f); // fy: 飾りの高さ（沼獣は水面＝足元の 3u 上）
    if (I.clip) { ctx.beginPath(); ctx.rect(sx - px, sy - px, px * 3, fy0 - (sy - px) + T * 0.05); ctx.clip(); }
    ctx.globalAlpha *= I.alpha; ctx.translate(fx0 + I.dx * T * f, fy0 - I.dy * T); ctx.rotate(-I.rot * f); ctx.scale(I.sx, I.sy); ctx.translate(-fx0, -fy0);
    { const o = T * (bossTell(b, time) ? 0.09 : 0.05); ctx.drawImage(this.rimCv, sx - o, sy - o); if (bossTell(b, time)) ctx.drawImage(this.rimCv, sx + o * 0.6, sy - o); }
    ctx.drawImage(this.bossCv, sx, sy);
    ctx.restore();
  }
  // 待ち伏せの壁: 囲いの両端に立つ紫の霧の柱（昇る筋・揺らぐ縁・鬼火）。閉じる瞬間は下から伸びる
  ambushWalls(ctx, a, time) {
    const grow = a.st === 'warn' && a.wave === 0 ? Math.min(1, a.t / 0.5) : 1, H = 9 * grow;
    for (const [x, s] of [[a.x0, 1], [a.x1, -1]]) {
      this.at(ctx, x, a.y);
      const gr = ctx.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, 'rgba(150,70,220,0.55)'); gr.addColorStop(0.7, 'rgba(110,50,190,0.28)'); gr.addColorStop(1, 'rgba(90,40,160,0)');
      ctx.fillStyle = gr; ctx.beginPath(); ctx.moveTo(-0.5, 0);
      for (let k = 0; k <= 12; k++) { const yy = H * k / 12; ctx.lineTo(-0.5 + Math.sin(time * 3 + k * 0.9 + x) * 0.18, yy); }
      for (let k = 12; k >= 0; k--) { const yy = H * k / 12; ctx.lineTo(0.5 + Math.sin(time * 2.6 + k * 1.1 + x * 2) * 0.18, yy); }
      ctx.closePath(); ctx.fill();
      for (let i = 0; i < 6; i++) { const ph = (time * 0.7 + i / 6 + x * 0.13) % 1, yy = ph * H; ctx.fillStyle = `rgba(220,170,255,${0.7 * (1 - ph)})`; ctx.fillRect(-0.35 + ((i * 37) % 7) / 10, yy, 0.07, 0.5); }
      const wy = 1.2 + Math.sin(time * 2 + x) * 0.3; ctx.fillStyle = 'rgba(200,140,255,0.9)'; ctx.beginPath(); ctx.arc(s * 0.15, wy * grow, 0.13, 0, Math.PI * 2); ctx.fill();
    }
  }
  // 登場の見せ場の飾り（画面座標・足元 x,y・T は 1u の画素数）
  introFX(ctx, I, x, y, T, time, f) {
    const k = I.fk; if (k <= 0.01) return;
    ctx.save();
    if (I.fx === 'dirt' || I.fx === 'dust') { // 土くれ・土煙が左右に散る
      const n = 14, col = I.fx === 'dirt' ? '90,70,50' : '150,140,130';
      for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI, sp = 0.6 + ((i * 37) % 10) / 10, r = (1 - k) * 2.2 * sp + 0.3; const px = x + Math.cos(a) * r * T * 1.2, py = y - Math.sin(a) * r * T * 0.5 * (I.fx === 'dirt' ? 1.6 : 0.6);
        ctx.fillStyle = `rgba(${col},${0.8 * k})`; const s = T * (I.fx === 'dirt' ? 0.16 : 0.32) * (0.6 + sp * 0.4); ctx.fillRect(px - s / 2, py - s / 2, s, s); }
    } else if (I.fx === 'splash') { // 水柱としぶき
      for (let i = 0; i < 18; i++) { const a = Math.PI * (0.15 + 0.7 * (i / 17)), r = (1 - k * 0.6) * (1.2 + (i % 4) * 0.5); const px = x + Math.cos(a) * r * T, py = y - Math.sin(a) * r * T * 1.4;
        ctx.fillStyle = `rgba(170,215,255,${0.85 * k})`; ctx.fillRect(px - T * 0.08, py - T * 0.08, T * 0.16, T * 0.16); }
      ctx.strokeStyle = `rgba(200,230,255,${0.7 * k})`; ctx.lineWidth = Math.max(1, T * 0.06); ctx.beginPath(); ctx.ellipse(x, y, T * (2.6 - k * 1.2), T * 0.25, 0, 0, Math.PI * 2); ctx.stroke();
    } else if (I.fx === 'trail') { // 急降下の軌跡（羽根のような紫の筋）
      for (let i = 1; i <= 6; i++) { const r = 1 - Math.min(1, (1 - k) + i * 0.06); ctx.fillStyle = `rgba(190,120,255,${0.18 * k * (1 - i / 7)})`; const px = x - 7 * r * T * f - i * T * 0.25 * f, py = y - 5 * r * r * T - T * 1.2;
        ctx.beginPath(); ctx.arc(px, py, T * (0.9 - i * 0.1), 0, Math.PI * 2); ctx.fill(); }
    } else if (I.fx === 'ignite') { // 足元から炎が立ち、赤く照らす
      const g = ctx.createRadialGradient(x, y - T, 0, x, y - T, T * 3); g.addColorStop(0, `rgba(255,150,40,${0.45 * k})`); g.addColorStop(1, 'rgba(255,80,20,0)'); ctx.fillStyle = g; ctx.fillRect(x - T * 3, y - T * 4, T * 6, T * 6);
      for (let i = 0; i < 10; i++) { const ph = (time * 2.5 + i * 0.37) % 1, px = x + (((i * 53) % 21) / 10 - 1) * T * 1.1, py = y - ph * T * 2.4 * k; ctx.fillStyle = `rgba(255,${180 - ph * 120 | 0},40,${(1 - ph) * k})`; ctx.fillRect(px - T * 0.07, py - T * 0.07, T * 0.14, T * 0.14); }
    } else if (I.fx === 'vortex') { // 闇の渦
      ctx.translate(x, y - T * 1.4); ctx.scale(1, 0.55);
      for (let i = 0; i < 3; i++) { ctx.strokeStyle = `rgba(${150 + i * 30},80,255,${0.55 * k})`; ctx.lineWidth = Math.max(1, T * 0.08); ctx.beginPath(); const r = T * (0.9 + i * 0.55) * (0.6 + 0.4 * k); ctx.arc(0, 0, r, time * (3 + i) + i, time * (3 + i) + i + Math.PI * 1.3); ctx.stroke(); }
    }
    ctx.restore();
  }
  // ---------------------------------------------------------------- 表情の吹き出し
  // 通常の倍率では顔が数ドットなので、表情が変わった瞬間だけ頭上に大きな記号を弾ませて出す（0.9 秒）
  knightEmote(ctx, mood, x, y) {
    const MARK = { panic: { t: '!!', c: '#ff6a5a', sweat: true }, win: { t: '♪', c: '#ffd860', star: true }, joy: { t: '♪', c: '#ffd860', star: true }, brave: { t: '怒', c: '#ff8a4a' }, hurt: { t: '✕', c: '#ffb0a0' }, sad: { t: '…', c: '#a8c0d8' } };
    if (mood !== this.lastMood) { if (MARK[mood]) this.emote = { mood, t: 0 }; this.lastMood = mood; }
    const e = this.emote; if (!e) return;
    e.t += this.lastDt || 1 / 60; const m = MARK[e.mood], dur = e.mood === 'win' ? 2.4 : e.mood === 'joy' ? 0.9 : 1.1;
    if (e.t > dur) { this.emote = null; return; }
    const pop = e.t < 0.12 ? e.t / 0.12 * 1.25 : e.t < 0.2 ? 1.25 - (e.t - 0.12) / 0.08 * 0.25 : 1, fade = Math.min(1, (dur - e.t) / 0.2);
    this.at(ctx, x + 0.45, y + 0.15 + Math.sin(e.t * 6) * 0.04); ctx.scale(pop * 1.45, -pop * 1.45); ctx.globalAlpha = fade;
    // 吹き出し（角丸の板＋しっぽ）
    ctx.beginPath(); ctx.moveTo(-0.32, -0.26); ctx.lineTo(0.32, -0.26); ctx.quadraticCurveTo(0.42, -0.26, 0.42, -0.16); ctx.lineTo(0.42, 0.12); ctx.quadraticCurveTo(0.42, 0.22, 0.32, 0.22);
    ctx.lineTo(-0.1, 0.22); ctx.lineTo(-0.28, 0.4); ctx.lineTo(-0.2, 0.22); ctx.lineTo(-0.32, 0.22); ctx.quadraticCurveTo(-0.42, 0.22, -0.42, 0.12); ctx.lineTo(-0.42, -0.16); ctx.quadraticCurveTo(-0.42, -0.26, -0.32, -0.26); ctx.closePath();
    ctx.fillStyle = 'rgba(14,12,26,0.88)'; ctx.fill(); ctx.strokeStyle = m.c; ctx.lineWidth = 0.05; ctx.stroke();
    // 記号は文字ではなく太い図形で描く（低解像度のドット表示でもつぶれない）
    ctx.fillStyle = m.c; ctx.strokeStyle = m.c; ctx.lineCap = 'round';
    if (e.mood === 'panic') for (const ox of [-0.17, 0.0]) { ctx.fillRect(ox - 0.045, -0.2, 0.09, 0.26); ctx.fillRect(ox - 0.045, 0.1, 0.09, 0.08); }
    else if (e.mood === 'brave') { ctx.lineWidth = 0.075; for (const [sx, sy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) { ctx.beginPath(); ctx.moveTo(sx * 0.05, sy * 0.19); ctx.quadraticCurveTo(sx * 0.05, sy * 0.05, sx * 0.19, sy * 0.05); ctx.stroke(); } } // 怒りの筋（4 つの角）
    else if (e.mood === 'sad') { for (const ox of [-0.2, -0.06, 0.08]) { ctx.beginPath(); ctx.arc(ox, 0.08, 0.045, 0, Math.PI * 2); ctx.fill(); } // しょんぼりの「…」と落ちる汗のしずく
      const dy = Math.min(0.12, e.t * 0.15); ctx.beginPath(); ctx.moveTo(0.26, -0.2 + dy); ctx.quadraticCurveTo(0.35, -0.02 + dy, 0.26, 0.02 + dy); ctx.quadraticCurveTo(0.17, -0.02 + dy, 0.26, -0.2 + dy); ctx.fillStyle = '#7ab8e8'; ctx.fill(); }
    else if (e.mood === 'hurt') { ctx.lineWidth = 0.1; ctx.beginPath(); ctx.moveTo(-0.16, -0.16); ctx.lineTo(0.16, 0.14); ctx.moveTo(0.16, -0.16); ctx.lineTo(-0.16, 0.14); ctx.stroke(); }
    else { ctx.beginPath(); ctx.ellipse(-0.07, 0.1, 0.1, 0.075, -0.3, 0, Math.PI * 2); ctx.fill(); ctx.fillRect(0.0, -0.2, 0.05, 0.3); ctx.beginPath(); ctx.moveTo(0.05, -0.2); ctx.quadraticCurveTo(0.2, -0.12, 0.17, 0.02); ctx.lineTo(0.13, 0.0); ctx.quadraticCurveTo(0.14, -0.08, 0.05, -0.11); ctx.fill(); }
    if (m.sweat) { ctx.beginPath(); ctx.moveTo(0.25, -0.18); ctx.quadraticCurveTo(0.36, 0.04, 0.25, 0.08); ctx.quadraticCurveTo(0.14, 0.04, 0.25, -0.18); ctx.fillStyle = '#9ad8ff'; ctx.fill(); }
    if (m.star) for (let i = 0; i < 3; i++) { const a = e.t * 3 + i * 2.1; ctx.fillStyle = '#fff2b0'; ctx.fillRect(Math.cos(a) * 0.55 - 0.03, Math.sin(a) * 0.4 - 0.03, 0.06, 0.06); }
    ctx.globalAlpha = 1;
  }
  // ---------------------------------------------------------------- 騎士の補間・マント・羽根
  knightFX(g, p, x, y) {
    const dt = Math.min(0.05, this.lastDt || 1 / 60), tr = this.app.pose;
    const P = this.kp = (tr && tr.kp ? tr.pose(this.alpha ?? 1) : null) || smoothPose(this.kp, knightPose(p, this.time), dt, p); // 補間は app の 1 歩ごと（PoseTrack）。歩いていない画面だけここで
    // 走り出しの前傾・急停止の後傾は knightPose（2D・3D 共通）
    // 羽根: 速度に引かれて後ろへなびき、ばねで戻る（少し揺れが残る）
    const want = -(p.vx * p.face) * 0.05 - p.vy * 0.025;
    // 1/240 秒刻みで進め、刻みの間は前後を補間する（以前は画面のコマごと 1 回で、fps で揺れ方が変わった。2026-12-11）
    this.plAcc = Math.min(0.1, (this.plAcc || 0) + (this.lastDt || 1 / 60));
    while (this.plAcc >= 1 / 240) { this.plAcc -= 1 / 240; this.plO = this.plA || 0; this.plV = (this.plV || 0) + ((want - (this.plA || 0)) * 160 - (this.plV || 0) * 9) / 240; this.plA = (this.plA || 0) + this.plV / 240; }
    const plume = (this.plO ?? this.plA ?? 0) + ((this.plA || 0) - (this.plO ?? this.plA ?? 0)) * this.plAcc * 240;
    // マント: 肩から 7 点の鎖。重力・慣性・風で揺れ、体の前には回らない
    const J = knightJoints(P, 1), face = p.face;
    const ax = x + (J.sh[0] - 0.12) * face, ay = y + J.sh[1] + 0.02;
    const solid = (wx, wy) => tile(g, wx, wy) === TT.SOLID;
    const C = (this.capeSim || (this.capeSim = new CapeSim())).step(this.lastDt || 1 / 60, ax, ay, face, x + (J.sh[0] - 0.05) * face, y, this.time, solid); // 1/120 秒刻み・床と壁に当たる（shared/cape.js）
    // 走りの足音の土煙（半歩ごと）・振り向きの土煙
    const stepI = stepIndex(p.walkPhase); // 足音（core の step）と同じ瞬間
    if (p.state === 'run' && p.ground && stepI !== this.stepI) { const mt = floorMat(g, p); if (mt !== 'wood') this.dust(x - face * 0.1, y, mt === 'stone' ? 1 : 2); } // 土は 2 粒・石は 1 粒・木の板は土煙なし
    this.stepI = stepI;
    if (p.turnT > 0 && !this.turning && p.ground) this.dust(x, y, 4);
    this.turning = p.turnT > 0;
    return { pose: P, plume, cape: C.map((c) => [(c.x - x) * face, c.y - y]) };
  }
  shadow(ctx, g, x, y, r) {
    const sy = surfaceBelow(g, x, y + 0.05, 10);
    if (sy == null) return;
    const h = Math.max(0, y - sy), k = Math.max(0, 1 - h / 6);
    this.at(ctx, x, sy);
    const gr = ctx.createRadialGradient(0, 0, 0, 0, 0, r * (0.6 + 0.4 * k));
    gr.addColorStop(0, `rgba(0,0,8,${0.5 * k})`); gr.addColorStop(1, 'rgba(0,0,8,0)');
    ctx.fillStyle = gr; ctx.save(); ctx.scale(1, 0.22); ctx.beginPath(); ctx.arc(0, 0, r * (0.6 + 0.4 * k), 0, TAU); ctx.fill(); ctx.restore();
  }
  grass(ctx, sx, sy, Tp, tx, ty) {
    ctx.strokeStyle = this.def.theme === 'village' ? 'rgba(120,110,80,0.8)' : 'rgba(70,120,90,0.85)'; ctx.lineWidth = Math.max(1, Tp * 0.025);
    ctx.beginPath();
    for (let i = 0; i < 5; i++) {
      const bx = sx + ((tx * 31 + i * 17) % 97) / 97 * Tp, h = Tp * (0.08 + ((tx * 13 + i * 7) % 5) * 0.02), sw = Math.sin(this.time * 2.2 + tx * 0.7 + i) * Tp * 0.03;
      ctx.moveTo(bx, sy + Tp * 0.03); ctx.quadraticCurveTo(bx + sw * 0.5, sy - h * 0.5, bx + sw, sy - h);
    }
    ctx.stroke(); void ty;
  }
  // 火・溶岩・松明の光が周りを照らす（加算の暖色）
  drawLights(ctx, g) {
    const v = this.view, src = [];
    for (const f of g.burns) src.push([f.x, f.y + 0.5, 2.6, 0.35]);
    for (const j of g.jets) if (j.on) src.push([j.x + 0.5, j.y + 1.5, 3.2, 0.4]);
    for (const s of g.eshots) if (s.kind === 'fireball' || (s.kind === 'wave' && s.fire)) src.push([s.x, s.y, 2.0, 0.3]);
    for (const s of g.shots) if (s.kind === 'torch') src.push([s.x, s.y, 1.8, 0.3]);
    for (const d of g.def.deco) { if (d.type === 'lava' && d.x + d.w > v.x0 && d.x < v.x1) for (let x = d.x + 1; x < d.x + d.w; x += 3) src.push([x, d.y + 0.6, 3.5, 0.28]); if (d.type === 'catacomb') for (let x = d.x + 2; x < d.x + d.w; x += 9) if (x > v.x0 - 3 && x < v.x1 + 3) src.push([x, d.y + 3.3, 3, 0.3]); }
    if (!src.length) return;
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = 'lighter';
    for (const [x, y, r, a] of src) {
      if (x < v.x0 - r || x > v.x1 + r) continue;
      const sx = v.ox + x * v.T, sy = v.oy - y * v.T, R = r * v.T, fl = 0.9 + 0.1 * Math.sin(this.time * 11 + x);
      const gr = ctx.createRadialGradient(sx, sy, 0, sx, sy, R); gr.addColorStop(0, `rgba(255,150,60,${a * fl})`); gr.addColorStop(1, 'rgba(255,90,20,0)');
      ctx.fillStyle = gr; ctx.fillRect(sx - R, sy - R, R * 2, R * 2);
    }
    ctx.restore();
  }
  // テーマごとの漂う粒子（蛍・火の粉・しずく・塵）
  drawAmbient(ctx, g) {
    const v = this.view, th = this.def.theme, n = 36;
    if (!this.amb || this.ambTheme !== th) { this.ambTheme = th; this.amb = Array.from({ length: n }, (_, i) => ({ x: Math.random(), y: Math.random(), s: 0.5 + Math.random(), ph: Math.random() * TAU })); }
    const kind = { graveyard: 'fly', village: 'dust', cave: 'drip', tower: 'dust', fortress: 'ember', citadel: 'mote' }[th];
    const W = v.x1 - v.x0, H = v.y1 - v.y0, t = this.time;
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = kind === 'drip' ? 'source-over' : 'lighter';
    for (const a of this.amb) {
      let wx, wy;
      if (kind === 'ember') { wy = ((a.y + t * 0.05 * a.s) % 1); wx = a.x + Math.sin(t + a.ph) * 0.01; }
      else if (kind === 'drip') { wy = 1 - ((a.y + t * 0.25 * a.s) % 1); wx = a.x; }
      else { wx = a.x + Math.sin(t * 0.3 * a.s + a.ph) * 0.02; wy = a.y + Math.cos(t * 0.4 * a.s + a.ph) * 0.02; }
      const x = v.x0 + (((wx + v.x0 * 0.0) % 1) + 1) % 1 * W, y = v.y0 + wy * H;
      const sx = v.ox + x * v.T, sy = v.oy - y * v.T;
      const blink = kind === 'fly' ? Math.max(0, Math.sin(t * 2 * a.s + a.ph)) : 1;
      const col = { fly: `rgba(200,255,120,${0.8 * blink})`, ember: 'rgba(255,150,60,0.85)', drip: 'rgba(170,220,255,0.7)', dust: 'rgba(220,210,190,0.25)', mote: `rgba(200,140,255,${0.5 * blink + 0.2})` }[kind];
      const r = v.T * (kind === 'fly' ? 0.05 : kind === 'drip' ? 0.025 : 0.03) * a.s;
      ctx.fillStyle = col; ctx.beginPath(); if (kind === 'drip') ctx.ellipse(sx, sy, r, r * 2.5, 0, 0, TAU); else ctx.arc(sx, sy, r, 0, TAU); ctx.fill();
    }
    ctx.restore();
  }
  // 手前の暗い影（草・柵・岩）。カメラより速く流れて奥行きを出す。画面の下 1 割だけ
  drawForeground(ctx, g) {
    const v = this.view, th = this.def.theme, cx = (v.x0 + v.x1) / 2, k = 1.45;
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = 'rgba(4,4,10,0.92)';
    const base = this.H + v.T * 0.15, step = 7;
    const off = cx * k;
    for (let i = Math.floor((off - 30) / step); i < (off + 30) / step; i++) {
      const wx = i * step - off, sx = this.W / 2 + wx * v.T, r = rng(i * 977 + 13);
      if (sx < -v.T * 4 || sx > this.W + v.T * 4) continue;
      ctx.beginPath();
      if (th === 'graveyard' || th === 'village') { for (let b = 0; b < 9; b++) { const bx = sx + (r() - 0.5) * v.T * 2.5, h = v.T * (0.3 + r() * 0.6), sw = Math.sin(this.time * 1.5 + b + i) * v.T * 0.06; ctx.moveTo(bx - v.T * 0.05, base); ctx.quadraticCurveTo(bx + sw, base - h * 0.6, bx + sw * 2, base - h); ctx.lineTo(bx + v.T * 0.05, base); } }
      else { const w = v.T * (1 + r() * 1.5), h = v.T * (0.35 + r() * 0.4); ctx.moveTo(sx - w, base); ctx.quadraticCurveTo(sx - w * 0.6, base - h, sx, base - h * 1.1); ctx.quadraticCurveTo(sx + w * 0.6, base - h, sx + w, base); }
      ctx.fill();
    }
    ctx.restore();
  }
  // ---------------------------------------------------------------- 粒子（出来事から作る）
  onEvents(evs, g) {
    for (const e of evs) {
      if (e.type === 'enemyDie') { const hf = hitFx(e.weapon); this.burst(e.x, e.y, hf.n, hf.cols, hf.sp * 1.2, 'spark'); if (hf.shake) this.shake = Math.max(this.shake, hf.shake * 1.5); const typed = this.debris(e); this.burst(e.x, e.y, (e.strong ? 18 : 10) >> (typed ? 1 : 0), ['#d8d0e0', '#8a7a9a', '#ffe9a0'], 5, 'puff'); for (let i = 0; i < (typed ? 2 : e.strong ? 7 : 4); i++) this.parts.push({ kind: 'soul', x: e.x + (Math.random() - 0.5) * 0.8, y: e.y + (Math.random() - 0.3) * 0.6, vx: (Math.random() - 0.5) * 0.4, vy: 1.2 + Math.random() * 1.2, t: -i * 0.05, life: 0.9 + Math.random() * 0.4, s: 0.18 + Math.random() * 0.12, c: '#b8a0ff', rot: Math.random() * 6, vr: 0 }); }
      else if (e.type === 'enemyHit' || e.type === 'bossHit') { // 武器ごとに火花の色・数・速さ・輪の大きさを変える
        const f = hitFx(e.weapon), x = e.x ?? g.boss.x, y = e.y ?? g.boss.y + 1, n0 = this.parts.length;
        this.burst(x, y, f.n, f.cols, f.sp, f.shape === 'streak' ? 'streak' : 'spark');
        if (f.rise) for (let i = n0; i < this.parts.length; i++) { const q = this.parts[i]; q.vy = Math.abs(q.vy) + 2; q.s = 0.08 + Math.random() * 0.05; q.ember = true; q.life *= 1.4; }
        if (f.extra) this.burst(x, y, f.extra, f.cols, f.sp * 1.1, 'shard');
        if (f.flash && this.parts.length < 400) this.parts.push({ kind: 'flash', x, y, vx: 0, vy: 0, t: 0, life: 0.12, s: f.flash, c: f.cols[0], rot: Math.random() * 0.6 - 0.3, vr: 0 });
        if (f.shake) this.shake = Math.max(this.shake, f.shake);
      }
      else if (e.type === 'armorBreak') { this.burst(e.x, e.y, 14, ['#eef4ff', '#9fb2c8', '#5a6a80'], 8, 'shard'); this.shake = 0.2; }
      else if (e.type === 'bossDie') { this.bossDrops(e, g); for (let i = 0; i < 6; i++) setTimeout(() => { const n0 = this.parts.length; this.burst(e.x + (Math.random() - 0.5) * 3, e.y + (Math.random() - 0.5) * 3, 12, ['#fff6d0', '#ff9a40', '#ff4020'], 9, 'puff'); for (let j = n0; j < this.parts.length; j++) { this.parts[j].s *= 0.6; this.parts[j].life *= 0.7; } }, i * 280); /* やられ方が見えるよう爆煙は小さく短く */ this.shake = 1.2; }
      else if (e.type === 'ghoulEmerge') this.burst(e.x, e.y + 0.1, 10, ['#6a5238', '#4b3a2a'], 4, 'dirt');
      else if (e.type === 'bellLand') { this.burst(e.x, e.y + 0.1, 16, ['#a59fb0', '#6c6678', '#d8c8a0'], 5, 'dirt'); this.shake = Math.max(this.shake, 0.18); }
      else if (e.type === 'crumble') this.burst(e.x, e.y - 0.2, 16, ['#a59fb0', '#6c6678', '#d8d0c0'], 4, 'dirt');
      else if (e.type === 'crumbleShake') this.burst(e.x, e.y - 0.4, 5, ['#a59fb0', '#d8d0c0'], 2, 'dirt');
      else if (e.type === 'splash') this.burst(e.x, e.y, 14, ['#cfefff', '#7ac8ff'], 6, 'drop');
      else if (e.type === 'wallHit') { this.burst(e.x, e.y, 6, ['#a59fb0', '#6c6678', '#d8d0c0'], 3, 'dirt'); this.shake = Math.max(this.shake, 0.06); }
      else if (e.type === 'secretOpen') { for (let x = e.x0; x < e.x1; x++) this.burst(x + 0.5, e.y0 + 1, 8, ['#a59fb0', '#6c6678', '#d8d0c0'], 4, 'dirt'); this.shake = Math.max(this.shake, 0.25); }
      else if (e.type === 'graze') { const n0 = this.parts.length; this.burst(e.x, e.y + 0.1, 6, ['#ffffff', '#ffe9a0', '#9fd0ff'], 6, 'streak'); for (let j = n0; j < this.parts.length; j++) { this.parts[j].s *= 0.8; this.parts[j].life *= 0.7; } if (this.parts.length < 400) this.parts.push({ kind: 'flash', x: e.x, y: e.y + 0.1, vx: 0, vy: 0, t: 0, life: 0.09, s: 0.45, c: '#fff4c0', rot: 0.3, vr: 0 }); }
      else if (e.type === 'clink') this.burst(e.x, e.y, 5, ['#ffffff', '#ffe9a0'], 4, 'spark');
      else if (e.type === 'guard') { this.burst(e.x, e.y, 9, ['#ffffff', '#bcd4ff', '#ffe9a0'], 7, 'streak'); if (this.parts.length < 400) this.parts.push({ kind: 'flash', x: e.x, y: e.y, vx: 0, vy: 0, t: 0, life: 0.12, s: 0.8, c: '#cfe0ff', rot: 0.4, vr: 0 }); }
      else if (e.type === 'death' && (e.cause === 'enemy' || e.cause === 'shot' || e.cause === 'boss' || e.cause === 'fire')) this.burst(e.x, e.y + 0.8, 16, ['#d23a3a', '#ffe9a0', '#cfe0ff'], 6, 'spark');
      else if (e.type === 'burn') this.burst(e.x, e.y + 0.2, 8, ['#ffcf6a', '#ff6a20'], 3, 'spark');
      else if (e.type === 'land' && e.mat !== 'wood') this.dust(g.player.x, g.player.y, Math.round((e.mat === 'stone' ? 3 : 5) + 3 * (e.k || 1))); // 落ちた高さで量が増える（木の床は立たない）
      else if (e.type === 'eStep' && (e.kind === 'brute' || e.gait === 'gallop')) this.dust(e.x, e.y, e.kind === 'brute' ? 3 : 2);
      else if (e.type === 'skid') { // 急停止・切り返し: 流れていた向きへ低く土ぼこりを蹴り出す
        for (let i = 0; i < 7 && this.parts.length < 400; i++) { const r = Math.random(); this.parts.push({ x: e.x + e.dir * (0.15 + r * 0.2), y: e.y + 0.04, vx: e.dir * (1.2 + r * 2.2), vy: 0.3 + Math.random() * 0.7, t: 0, life: 0.35 + Math.random() * 0.25, c: 'rgba(190,180,170,0.6)', s: 0.08 + Math.random() * 0.1, kind: 'puff', rot: 0, vr: 0 }); }
      }
      if (e.type === 'enemyHit' || e.type === 'bossHit' || e.type === 'enemyDie') this.parts.push({ kind: 'ring', x: e.x ?? g.boss.x, y: e.y ?? g.boss.y + 1, t: 0, life: 0.28, s: e.type === 'enemyDie' ? 1.1 : hitFx(e.weapon).ring, c: e.type === 'enemyDie' ? '#fff4d0' : hitFx(e.weapon).cols[0], vx: 0, vy: 0, rot: 0, vr: 0 });
    }
  }
  dust(x, y, n) { for (let i = 0; i < n && this.parts.length < 400; i++) { const d = (Math.random() - 0.5) * 2; this.parts.push({ x: x + d * 0.3, y: y + 0.05, vx: d * 1.6, vy: 0.4 + Math.random() * 0.6, t: 0, life: 0.45 + Math.random() * 0.3, c: 'rgba(190,180,170,0.55)', s: 0.1 + Math.random() * 0.1, kind: 'puff', rot: 0, vr: 0 }); } }
  // 種類ごとのやられ方: 骨がばらばらに崩れる・兜が転がる・仮面が落ちる・石が割れる・鎧の板が飛ぶ・沼の飛沫・毛の房・翼の切れ端
  // ボスのやられ: 持ち物（シャベル・帽子・羽・剣・冠・鱗）が跳ねて転がる
  bossDrops(e, g) {
    const D = BOSS_DROPS[e.boss]; if (!D) return;
    let floor = Math.floor(e.y); while (floor > 0 && !tileAt(g.def, e.x, floor - 0.5)) floor--; // ボスの真下の床
    for (const [shape, n, c] of D) for (let i = 0; i < n && this.parts.length < 400; i++) {
      const big = shape === 'shovel' || shape === 'hat' || shape === 'sword' || shape === 'crown';
      this.parts.push({ kind: 'chunk', shape, x: e.x + (Math.random() - 0.5) * 1.2, y: e.y + (Math.random() - 0.2) * 1.2, vx: (Math.random() - 0.5) * (big ? 3 : 6), vy: (big ? 6 : 3) + Math.random() * 4, t: 0,
        life: big ? 2.6 : shape === 'feather' ? 2.2 : 1.6 + Math.random() * 0.5, c, s: big ? 0.55 : shape === 'feather' ? 0.22 : shape === 'drop' ? 0.1 : 0.2 + Math.random() * 0.1, rot: Math.random() * 6, vr: (Math.random() - 0.5) * (big ? 8 : 14), floor, bounce: 0, float: shape === 'feather' || shape === 'hat' });
    }
  }
  debris(e) {
    const D = ENEMY_DROPS[e.kind];
    if (!D) return false;
    const floor = e.foot ?? e.y - 0.8, f = -(e.face || 1);
    for (const [shape, n, c] of D) for (let i = 0; i < n && this.parts.length < 400; i++) {
      const up = shape === 'drop' ? 5 + Math.random() * 3 : 3 + Math.random() * 4;
      this.parts.push({ kind: 'chunk', shape, x: e.x + (Math.random() - 0.5) * 0.6, y: e.y + (Math.random() - 0.3) * 0.8, vx: (f * 1.5 + (Math.random() - 0.5) * 4), vy: up, t: 0, life: shape === 'drop' ? 0.7 : 1.3 + Math.random() * 0.5, c, s: shape === 'skull' || shape === 'helm' || shape === 'mask' ? 0.34 : shape === 'drop' ? 0.09 : 0.18 + Math.random() * 0.1, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 14, floor, bounce: 0 });
    }
    return true;
  }
  burst(x, y, n, cols, sp, kind) {
    for (let i = 0; i < n && this.parts.length < 400; i++) {
      const a = Math.random() * TAU, v = sp * (0.3 + Math.random() * 0.7);
      this.parts.push({ x, y, px: x, py: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v + (kind === 'shard' || kind === 'dirt' || kind === 'drop' ? 3 : 0), t: 0, life: kind === 'puff' ? 0.6 + Math.random() * 0.4 : 0.5 + Math.random() * 0.6,
        c: cols[i % cols.length], s: kind === 'puff' ? 0.15 + Math.random() * 0.25 : kind === 'shard' ? 0.12 + Math.random() * 0.1 : 0.06, kind, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 20 });
    }
  }
  drawParticles(ctx, alpha) {
    const dt = 1 / 60;
    for (const q of this.parts) {
      q.t += dt * (this.app.screen === 'play' ? 1 : 0);
      const grav = q.kind === 'flash' ? 0 : q.kind === 'soul' ? -0.5 : q.kind === 'puff' || q.kind === 'ring' ? -1 : q.ember ? -1.5 : q.kind === 'spark' ? 6 : q.kind === 'streak' ? 2 : WORLD_G; // 破片・土くれは騎士と同じ重力
      q.vy -= grav * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.rot += q.vr * dt;
      if (q.float && q.vy < 0) { q.vy = Math.max(q.vy, -1.1); q.vx = Math.sin(q.t * 5 + q.rot) * 1.2; } // 羽と帽子はひらひら舞い落ちる
      if (q.kind === 'chunk' && q.y < q.floor + q.s * 0.5 && q.vy < 0) { if (q.shape === 'drop') q.t = q.life; else { q.y = q.floor + q.s * 0.5; q.vy = q.bounce++ < 2 ? -q.vy * 0.38 : 0; q.vx *= 0.55; q.vr *= 0.5; } }
      if (q.kind === 'puff') { q.vx *= 0.94; q.vy *= 0.94; } else if (q.kind === 'spark' || q.kind === 'streak') { q.vx *= q.kind === 'streak' ? 0.9 : 0.96; q.vy *= q.kind === 'streak' ? 0.9 : 0.96; } // 粒子は減速しながら散る
      const k = 1 - q.t / q.life;
      this.at(ctx, q.x, q.y);
      ctx.globalAlpha = Math.max(0, k);
      if (q.kind === 'soul') { if (q.t < 0) { ctx.globalAlpha = 1; continue; } ctx.globalCompositeOperation = 'lighter'; const w = Math.sin(this.time * 9 + q.rot) * 0.06, r = q.s * (0.6 + k * 0.6); ctx.beginPath(); ctx.moveTo(-r, 0); ctx.quadraticCurveTo(-r, r * 1.3, w, r * 2.6); ctx.quadraticCurveTo(r, r * 1.3, r, 0); ctx.arc(0, 0, r, 0, Math.PI, true); const gr = ctx.createLinearGradient(0, -r, 0, r * 2.6); gr.addColorStop(0, `rgba(230,220,255,${k})`); gr.addColorStop(0.5, `rgba(150,110,255,${k * 0.7})`); gr.addColorStop(1, 'rgba(90,60,200,0)'); ctx.fillStyle = gr; ctx.fill(); ctx.globalCompositeOperation = 'source-over'; }
      else if (q.kind === 'ring') { ctx.strokeStyle = q.c; ctx.lineWidth = 0.06 * k; ctx.beginPath(); ctx.arc(0, 0, q.s * (1 - k * 0.8), 0, TAU); ctx.stroke(); for (let i = 0; i < 6; i++) { const a = i * 1.047 + 0.3, r0 = q.s * (1 - k), r1 = r0 + 0.25 * k; ctx.beginPath(); ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0); ctx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1); ctx.stroke(); } }
      else if (q.kind === 'chunk') { ctx.globalAlpha = Math.min(1, k * 3); ctx.rotate(q.rot); const r = q.s; ctx.fillStyle = q.c; ctx.strokeStyle = 'rgba(10,8,14,0.85)'; ctx.lineWidth = 0.035; ctx.beginPath();
        if (q.shape === 'bone') { ctx.rect(-r, -r * 0.18, r * 2, r * 0.36); ctx.moveTo(-r + r * 0.25, r * 0.3); ctx.arc(-r, r * 0.22, r * 0.25, 0, TAU); ctx.moveTo(-r + r * 0.25, -r * 0.3); ctx.arc(-r, -r * 0.22, r * 0.25, 0, TAU); ctx.moveTo(r + r * 0.25, r * 0.22); ctx.arc(r, r * 0.22, r * 0.25, 0, TAU); ctx.moveTo(r + r * 0.25, -r * 0.22); ctx.arc(r, -r * 0.22, r * 0.25, 0, TAU); }
        else if (q.shape === 'skull') { ctx.arc(0, r * 0.15, r, Math.PI * 1.1, Math.PI * 1.9 + Math.PI, false); ctx.rect(-r * 0.55, -r * 0.75, r * 1.1, r * 0.5); }
        else if (q.shape === 'helm' || q.shape === 'mask') ctx.arc(0, 0, r, 0, Math.PI);
        else if (q.shape === 'rock' || q.shape === 'plate' || q.shape === 'clod') { ctx.moveTo(-r, -r * 0.6); ctx.lineTo(r * 0.7, -r); ctx.lineTo(r, r * 0.5); ctx.lineTo(-r * 0.3, r); ctx.closePath(); }
        else if (q.shape === 'wing' || q.shape === 'rag') { ctx.moveTo(-r * 1.4, 0); ctx.quadraticCurveTo(0, r * (1 + Math.sin(this.time * 12 + q.rot)), r * 1.4, 0); ctx.lineTo(r * 0.5, -r * 0.7); ctx.lineTo(0, -r * 0.2); ctx.lineTo(-r * 0.6, -r * 0.8); ctx.closePath(); }
        else if (q.shape === 'horn') { ctx.moveTo(-r * 0.3, -r); ctx.quadraticCurveTo(r * 0.6, 0, -r * 0.1, r * 1.2); ctx.lineTo(r * 0.3, -r); ctx.closePath(); }
        else if (q.shape === 'tuft') { for (let j = 0; j < 3; j++) { ctx.moveTo(0, 0); ctx.quadraticCurveTo((j - 1) * r, r * 0.8, (j - 1) * r * 1.4, r * 1.6); } ctx.stroke(); ctx.beginPath(); ctx.arc(0, 0, r * 0.5, 0, TAU); }
        else if (q.shape === 'shovel') { ctx.rect(-r * 1.2, -r * 0.05, r * 1.6, r * 0.1); ctx.moveTo(r * 0.4, -r * 0.3); ctx.lineTo(r * 1.1, -r * 0.35); ctx.quadraticCurveTo(r * 1.35, 0, r * 1.1, r * 0.35); ctx.lineTo(r * 0.4, r * 0.3); ctx.closePath(); ctx.moveTo(-r * 1.2, -r * 0.2); ctx.rect(-r * 1.3, -r * 0.2, r * 0.12, r * 0.4); }
        else if (q.shape === 'hat') { ctx.moveTo(-r, -r * 0.2); ctx.lineTo(r, -r * 0.2); ctx.lineTo(r * 0.8, 0); ctx.lineTo(r * 0.3, 0); ctx.quadraticCurveTo(r * 0.1, r * 0.8, -r * 0.5, r * 1.1); ctx.quadraticCurveTo(-r * 0.15, r * 0.5, -r * 0.35, 0); ctx.lineTo(-r * 0.8, 0); ctx.closePath(); }
        else if (q.shape === 'feather') { ctx.moveTo(-r, 0); ctx.quadraticCurveTo(0, r * 0.45, r, 0); ctx.quadraticCurveTo(0, -r * 0.3, -r, 0); }
        else if (q.shape === 'sword') { ctx.moveTo(-r * 0.5, -r * 0.07); ctx.lineTo(r * 1.4, -r * 0.05); ctx.lineTo(r * 1.6, 0); ctx.lineTo(r * 1.4, r * 0.05); ctx.lineTo(-r * 0.5, r * 0.07); ctx.closePath(); ctx.rect(-r * 0.6, -r * 0.3, r * 0.1, r * 0.6); ctx.rect(-r * 1.0, -r * 0.05, r * 0.4, r * 0.1); }
        else if (q.shape === 'crown') { ctx.moveTo(-r, -r * 0.4); ctx.lineTo(r, -r * 0.4); ctx.lineTo(r, r * 0.2); ctx.lineTo(r * 0.6, -r * 0.05); ctx.lineTo(r * 0.3, r * 0.5); ctx.lineTo(0, 0); ctx.lineTo(-r * 0.3, r * 0.5); ctx.lineTo(-r * 0.6, -r * 0.05); ctx.lineTo(-r, r * 0.2); ctx.closePath(); }
        else if (q.shape === 'scale') { ctx.arc(0, 0, r * 0.6, 0, Math.PI); ctx.lineTo(-r * 0.6, 0); }
        else if (q.shape === 'gem') { ctx.moveTo(0, r); ctx.lineTo(r * 0.7, 0); ctx.lineTo(0, -r); ctx.lineTo(-r * 0.7, 0); ctx.closePath(); }
        else ctx.arc(0, 0, r, 0, TAU);
        ctx.fill(); if (q.shape !== 'drop') ctx.stroke();
        if (q.shape === 'skull') { ctx.fillStyle = '#1a1010'; ctx.beginPath(); ctx.arc(-r * 0.35, r * 0.15, r * 0.22, 0, TAU); ctx.arc(r * 0.35, r * 0.15, r * 0.22, 0, TAU); ctx.fill(); }
        if (q.shape === 'mask') { ctx.fillStyle = '#1a1010'; ctx.beginPath(); ctx.arc(-r * 0.35, r * 0.45, r * 0.15, 0, TAU); ctx.arc(r * 0.35, r * 0.45, r * 0.15, 0, TAU); ctx.fill(); }
        if (q.shape === 'gem') { ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = 'rgba(255,240,200,0.5)'; ctx.beginPath(); ctx.arc(0, 0, r * 1.6, 0, TAU); ctx.fill(); ctx.globalCompositeOperation = 'source-over'; } }
      else if (q.kind === 'puff') { ctx.fillStyle = q.c; ctx.beginPath(); ctx.arc(0, 0, q.s * (1.5 - k), 0, TAU); ctx.fill(); }
      else if (q.kind === 'flash') { ctx.globalCompositeOperation = 'lighter'; ctx.rotate(q.rot); const r = q.s * (0.5 + 0.5 * k), w = 0.07 * k + 0.02; ctx.fillStyle = q.c; for (let j = 0; j < 2; j++) { ctx.beginPath(); ctx.moveTo(-r, 0); ctx.lineTo(0, w); ctx.lineTo(r, 0); ctx.lineTo(0, -w); ctx.closePath(); ctx.fill(); ctx.rotate(Math.PI / 2); } ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(0, 0, 0.12 * k + 0.04, 0, TAU); ctx.fill(); ctx.globalCompositeOperation = 'source-over'; }
      else if (q.kind === 'streak') { const sp = Math.hypot(q.vx, q.vy) || 1, L = Math.min(0.6, sp * 0.045); ctx.strokeStyle = q.c; ctx.lineWidth = 0.035; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-q.vx / sp * L, -q.vy / sp * L); ctx.stroke(); }
      else if (q.ember) { ctx.globalCompositeOperation = 'lighter'; const r = q.s * (0.4 + 0.6 * k); ctx.fillStyle = q.c; ctx.fillRect(-r / 2, -r / 2, r, r); ctx.fillStyle = 'rgba(255,200,80,0.35)'; ctx.fillRect(-r, -r, r * 2, r * 2); ctx.globalCompositeOperation = 'source-over'; }
      else if (q.kind === 'shard') { ctx.rotate(q.rot); ctx.fillStyle = q.c; ctx.beginPath(); ctx.moveTo(-q.s, -q.s * 0.5); ctx.lineTo(q.s, -q.s * 0.3); ctx.lineTo(0, q.s); ctx.fill(); }
      else { ctx.fillStyle = q.c; ctx.fillRect(-q.s / 2, -q.s / 2, q.s, q.s); }
      ctx.globalAlpha = 1;
    }
    this.parts = this.parts.filter((q) => q.t < q.life);
  }
}

function deadTree(x, px, base, h, r) {
  x.save(); x.translate(px, base); x.scale(h / 4, -h / 4); deadTreeU(x, 0, 0, 4, r); x.restore();
}
// 枯れ木（u 単位。上向き）
function deadTreeU(ctx, x, y, h, r) {
  const br = (x0, y0, ang, len, w, depth) => {
    const x1 = x0 + Math.sin(ang) * len, y1 = y0 + Math.cos(ang) * len;
    ctx.beginPath(); ctx.moveTo(x0 - w / 2, y0); ctx.quadraticCurveTo(x0 + Math.sin(ang) * len * 0.5 + (r() - 0.5) * 0.3, y0 + Math.cos(ang) * len * 0.5, x1, y1); ctx.lineTo(x0 + w / 2, y0); ctx.fill();
    if (depth > 0) { const n = 2 + (r() < 0.4 ? 1 : 0); for (let i = 0; i < n; i++) br(x1, y1, ang + (r() - 0.5) * 1.6, len * (0.55 + r() * 0.2), w * 0.55, depth - 1); }
  };
  br(x, y, (r() - 0.5) * 0.2, h * 0.45, h * 0.09, 4);
}
