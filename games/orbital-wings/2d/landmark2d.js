// 面の後半だけに見えてくる遠景の目印（ランドマーク）。前半と後半で同じ眺めが続かないようにする
// 1 枚の絵に 1 度だけ描いておき、遠景の一番奥（他の層より先）に、ゆっくり動く視差で置く。面の 55% を過ぎると右から現れる
import { VIEW_H } from '../shared/config.js';
import { TAU, clamp, rgba, mix, canvas } from './bgUtil2d.js';

const W = 24, HT = 13;                 // 絵の大きさ（盤面の単位）
const PAR = 0.12, START = 0.55;        // 視差と、現れ始める位置（面の長さに対する割合）

// 種類ごとの描き方。c は y 上向き・単位 1 = 盤面の 1u（原点は絵の左下）
const PAINT = {
  volcano(c, p) {   // 第 1 面: 噴火する巨大な火山
    const base = mix(p.far, p.haze, 0.3);
    const g = c.createLinearGradient(0, 0, 0, 10); g.addColorStop(0, mix(base, '#000000', 0.35)); g.addColorStop(1, base); c.fillStyle = g;
    c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(7, 3, 10.4, 9.6); c.lineTo(11.4, 9.2); c.lineTo(12.6, 9.4); c.lineTo(13.6, 9.7); c.quadraticCurveTo(17, 3, 24, 0); c.closePath(); c.fill();
    c.globalCompositeOperation = 'lighter';
    const cg = c.createRadialGradient(12, 9.6, 0, 12, 9.6, 4); cg.addColorStop(0, rgba('#ffd08a', 0.9)); cg.addColorStop(0.3, rgba(p.glow, 0.5)); cg.addColorStop(1, rgba(p.glow, 0)); c.fillStyle = cg; c.fillRect(8, 5.6, 8, 8);
    c.strokeStyle = rgba(p.glow, 0.8); c.lineCap = 'round';
    for (const [x0, dx, w] of [[11.2, -4.2, 0.22], [12.4, 1.6, 0.16], [13, 4.6, 0.2]]) { c.lineWidth = w; c.beginPath(); c.moveTo(x0, 9.3); c.quadraticCurveTo(x0 + dx * 0.3, 6, x0 + dx, 1.5); c.stroke(); }
    c.globalCompositeOperation = 'source-over';
  },
  temple(c, p) {    // 第 2 面: 海に沈んだ巨大な神殿
    const base = mix(p.far, p.haze, 0.45), dk = mix(base, '#000000', 0.3);
    c.fillStyle = dk; c.fillRect(1.5, 0, 21, 1.2); c.fillRect(2.5, 1.2, 19, 0.8);
    c.fillStyle = base; for (let i = 0; i < 8; i++) { if (i === 5) continue; const x = 3.4 + i * 2.4, h = i === 2 ? 4.2 : 6.6; c.fillRect(x, 2, 0.9, h); c.fillRect(x - 0.2, 2 + h - 0.3, 1.3, 0.35); }
    c.fillStyle = dk; c.beginPath(); c.moveTo(2.4, 8.6); c.lineTo(12, 12.4); c.lineTo(21.6, 8.6); c.lineTo(20.4, 8.2); c.lineTo(15.5, 10.2); c.lineTo(14.6, 9.4); c.lineTo(3.6, 8.2); c.closePath(); c.fill();
    c.fillRect(2.4, 8.2, 12.6, 0.5);
    c.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 4; i++) { const x = 4 + i * 5; const g = c.createLinearGradient(x, 13, x + 2, 0); g.addColorStop(0, rgba(p.glow, 0.22)); g.addColorStop(1, rgba(p.glow, 0)); c.fillStyle = g; c.beginPath(); c.moveTo(x, 13); c.lineTo(x + 1.2, 13); c.lineTo(x + 3.4, 0); c.lineTo(x + 1.6, 0); c.closePath(); c.fill(); }
    c.globalCompositeOperation = 'source-over';
  },
  colossus(c, p) {  // 第 3 面: 地平に座る巨人の石像
    const base = mix(p.far, p.haze, 0.25), dk = mix(base, '#000000', 0.35);
    c.fillStyle = dk; c.fillRect(4, 0, 16, 1.6);
    c.fillStyle = base; c.beginPath(); c.moveTo(6, 1.6); c.lineTo(6.6, 6.4); c.lineTo(8.6, 7.6); c.lineTo(15.4, 7.6); c.lineTo(17.4, 6.4); c.lineTo(18, 1.6); c.closePath(); c.fill();
    c.fillRect(4.6, 1.6, 2.4, 3.6); c.fillRect(17, 1.6, 2.4, 3.6);
    c.fillStyle = dk; c.fillRect(10.2, 7.6, 3.6, 0.8);
    c.fillStyle = base; c.beginPath(); c.moveTo(9.4, 8.4); c.lineTo(9.6, 11.6); c.lineTo(10.6, 12.6); c.lineTo(13.4, 12.6); c.lineTo(14.4, 11.6); c.lineTo(14.6, 8.4); c.closePath(); c.fill();
    c.strokeStyle = dk; c.lineWidth = 0.12; c.beginPath(); c.moveTo(12, 4); c.lineTo(11, 2.4); c.moveTo(16, 6.6); c.lineTo(15, 5); c.stroke();
  },
  tower(c, p) {     // 第 4・7 面: 煙を吐く巨大な塔（工場・要塞の中枢）
    const base = mix(p.far, p.haze, 0.35), dk = mix(base, '#000000', 0.35);
    c.fillStyle = dk; c.fillRect(2, 0, 20, 2.2);
    c.fillStyle = base; c.fillRect(8.5, 2.2, 7, 6.4); c.fillRect(9.6, 8.6, 4.8, 2.6); c.fillRect(11.4, 11.2, 1.2, 1.8);
    c.fillRect(3.4, 2.2, 2.2, 5.6); c.fillRect(18.4, 2.2, 2.2, 4.4);
    c.fillStyle = dk; for (let i = 0; i < 5; i++) c.fillRect(8.5, 3 + i * 1.2, 7, 0.18);
    c.fillStyle = rgba(p.glow, 0.7); for (let i = 0; i < 4; i++) for (let k = 0; k < 3; k++) c.fillRect(9.4 + k * 2, 3.4 + i * 1.2, 0.5, 0.35);
  },
  organ(c, p) {     // 第 5 面: 脈打つ巨大な心臓
    const base = mix(p.far, p.haze, 0.3);
    const g = c.createRadialGradient(10.5, 7.5, 1, 12, 6.5, 7); g.addColorStop(0, mix(base, p.glow, 0.25)); g.addColorStop(1, mix(base, '#000000', 0.3)); c.fillStyle = g;
    c.beginPath(); c.moveTo(12, 0.8); c.bezierCurveTo(4, 3, 4.6, 11, 9, 11.2); c.bezierCurveTo(11, 11.3, 12, 10, 12, 9.4); c.bezierCurveTo(12, 10, 13, 11.3, 15, 11.2); c.bezierCurveTo(19.4, 11, 20, 3, 12, 0.8); c.closePath(); c.fill();
    c.strokeStyle = rgba(p.glow, 0.45); c.lineWidth = 0.14; c.lineCap = 'round';
    for (const [x0, y0, x1, y1] of [[9, 10, 10.6, 4], [10.6, 4, 12.4, 2], [15, 10.4, 14, 5], [14, 5, 15.8, 3], [12, 9.4, 12.2, 5]]) { c.beginPath(); c.moveTo(x0, y0); c.quadraticCurveTo((x0 + x1) / 2 + 0.6, (y0 + y1) / 2, x1, y1); c.stroke(); }
    c.fillStyle = mix(base, '#000000', 0.2); c.fillRect(10.4, 11, 1.2, 2); c.fillRect(13.2, 10.8, 1.4, 2.2);
  },
  cell(c, p) {      // 第 6 面: 核の透ける巨大な細胞
    const base = mix(p.far, p.haze, 0.35);
    const g = c.createRadialGradient(12, 6.5, 1, 12, 6.5, 6.4); g.addColorStop(0, rgba(base, 0.5)); g.addColorStop(0.85, rgba(mix(base, p.glow, 0.25), 0.75)); g.addColorStop(1, rgba(p.glow, 0.9));
    c.fillStyle = g; c.beginPath(); c.ellipse(12, 6.5, 6.4, 6.2, 0, 0, TAU); c.fill();
    c.fillStyle = mix(base, '#000000', 0.25); c.beginPath(); c.ellipse(13, 7.2, 2.4, 2.2, 0.3, 0, TAU); c.fill();
    c.fillStyle = rgba(p.glow, 0.5); c.beginPath(); c.ellipse(13.4, 7.6, 0.7, 0.6, 0, 0, TAU); c.fill();
    for (let i = 0; i < 9; i++) { const a = i * 0.7 + 0.3, r = 2.5 + (i % 3) * 1.1; c.beginPath(); c.ellipse(12 + Math.cos(a) * r, 6.5 + Math.sin(a) * r * 0.95, 0.35, 0.22, a, 0, TAU); c.fill(); }
  },
};
const KIND = { 1: 'volcano', 2: 'temple', 3: 'colossus', 4: 'tower', 5: 'organ', 6: 'cell', 7: 'tower' };
// 動く光（噴火口・塔の灯・心臓の脈・細胞の膜）
const LIVE = {
  volcano: (ctx, x, y, s, t, p) => { const r = s * (3 + 0.6 * Math.sin(t * 2.1)); const g = ctx.createRadialGradient(x + 12 * s, y - 9.8 * s, 0, x + 12 * s, y - 9.8 * s, r); g.addColorStop(0, rgba(p.glow, 0.35)); g.addColorStop(1, rgba(p.glow, 0)); ctx.fillStyle = g; ctx.fillRect(x + 12 * s - r, y - 9.8 * s - r, r * 2, r * 2); },
  tower: (ctx, x, y, s, t) => { if ((t * 1.2) % 1 < 0.45) { ctx.fillStyle = 'rgba(255,60,50,0.9)'; for (const [lx, ly] of [[12, 13], [4.5, 7.8], [19.5, 6.6]]) ctx.fillRect(x + (lx - 0.2) * s, y - (ly + 0.2) * s, Math.max(1, 0.4 * s), Math.max(1, 0.4 * s)); } },
  organ: (ctx, x, y, s, t, p) => { const k = Math.max(0, Math.sin(t * 5.2)) ** 6; if (k < 0.05) return; const g = ctx.createRadialGradient(x + 12 * s, y - 6.5 * s, 0, x + 12 * s, y - 6.5 * s, 7 * s); g.addColorStop(0, rgba(p.glow, 0.28 * k)); g.addColorStop(1, rgba(p.glow, 0)); ctx.fillStyle = g; ctx.fillRect(x + 5 * s, y - 13.5 * s, 14 * s, 14 * s); },
  cell: (ctx, x, y, s, t, p) => { ctx.strokeStyle = rgba(p.glow, 0.25 + 0.15 * Math.sin(t * 1.7)); ctx.lineWidth = Math.max(1, 0.12 * s); ctx.beginPath(); ctx.ellipse(x + 12 * s, y - 6.5 * s, 6.6 * s, 6.4 * s, 0, 0, TAU); ctx.stroke(); },
};

export function landmarkLayer(stageId, def, pal) {
  const kind = KIND[stageId]; if (!kind) return null;
  const p = { far: pal.far || '#202030', haze: pal.haze || '#404050', glow: pal.glow || '#ffffff' };
  const hy = { 1: 1.5, 2: 0.5, 3: 1.6, 4: 2.2, 5: 3.2, 6: 3.4, 7: 2.4 }[stageId];   // 絵の下端の高さ（地平の近く）
  return {
    t: 'hook', inside: !!def.portal, landmark: kind,
    init(B, L) { const k = B.Sb * 0.5, cv = canvas(W * k, HT * k), c = cv.getContext('2d'); c.setTransform(k, 0, 0, -k, 0, HT * k); PAINT[kind](c, p); L.cv = cv; },
    draw(R, ctx, cam, now, F, L) {
      const g = R.g, len = g && g.stage && g.stage.length; if (!len || !L.cv) return;
      const sx = 34 - (cam - len * START) * PAR; if (sx > 34) return;           // まだ右の外
      const a = clamp((34 - sx) / 3, 0, 1) * 0.92; if (a < 0.01) return;
      const S = R.S, x = (sx - W / 2) * S + F.shx, y = (VIEW_H - hy) * S + F.shy;
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = a;
      ctx.drawImage(L.cv, x, y - HT * S, W * S, HT * S);
      const live = LIVE[kind]; if (live) { ctx.globalCompositeOperation = 'lighter'; live(ctx, x, y, S, now, p); ctx.globalCompositeOperation = 'source-over'; }
      ctx.globalAlpha = 1;
    },
  };
}
