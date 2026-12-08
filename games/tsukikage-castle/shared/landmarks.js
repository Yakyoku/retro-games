// 区画の目印（ステージごとに 3 つ）: 地形より奥に立つ大きな景色。区画が変わったことが絵でわかるように置く
// 座標はワールドの u（y は上向き）。y を省くと、その列の地面の上に立てる
import { tileAt } from './stages.js';

const TAU = Math.PI * 2;

// stage id → [{ x, y?, kind }]（横長のステージは区画の 1/3 ごと、塔は階の高さで）
export const LANDMARKS = {
  1: [{ x: 28, kind: 'chapel' }, { x: 104, kind: 'angel' }, { x: 150, kind: 'gallows' }],
  2: [{ x: 15, kind: 'windmill' }, { x: 142, kind: 'belfry' }, { x: 195, kind: 'waterwheel' }], // 中ほどは地下墓所なので地上の両側に
  3: [{ x: 43, kind: 'bones' }, { x: 100, kind: 'crystals' }, { x: 156, kind: 'idol' }],
  4: [{ x: 14, y: 32, kind: 'rose' }, { x: 14, y: 62, kind: 'clock' }, { x: 14, y: 92, kind: 'bell' }],
  5: [{ x: 32, kind: 'furnace' }, { x: 100, kind: 'gears' }, { x: 168, kind: 'dragonskull' }],
  6: [{ x: 34, kind: 'statue' }, { x: 104, kind: 'sigil' }, { x: 172, kind: 'shard' }],
};

// その列の地面の高さ（下から埋まっているタイルの上端）
export function groundY(def, x) {
  let y = 0;
  while (y < def.H && tileAt(def, x, y + 0.5)) y++;
  return y;
}

// 影絵の色（テーマの壁より少し明るい群青〜赤み）
const INK = { graveyard: '#262c4a', village: '#3a2c36', cave: '#1e3a44', tower: '#342a48', fortress: '#3e221a', citadel: '#3c2656' };
const RIM = { graveyard: 'rgba(170,190,255,0.35)', village: 'rgba(230,190,140,0.30)', cave: 'rgba(120,230,230,0.30)', tower: 'rgba(200,170,255,0.30)', fortress: 'rgba(255,150,80,0.35)', citadel: 'rgba(210,130,255,0.35)' };

function poly(ctx, pts) { ctx.beginPath(); ctx.moveTo(pts[0], pts[1]); for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]); ctx.closePath(); ctx.fill(); }
function glow(ctx, x, y, r, rgb, a) {
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  const g = ctx.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, `rgba(${rgb},${a})`); g.addColorStop(1, `rgba(${rgb},0)`);
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); ctx.restore();
}

const DRAW = {
  // 崩れた礼拝堂: 片側の折れた尖塔と、月明かりの抜けるバラ窓
  chapel(ctx, t, ink, rim) {
    ctx.fillStyle = ink;
    poly(ctx, [-4, 0, -4, 5, -2.4, 7.2, -0.8, 5, -0.8, 0]);
    poly(ctx, [-0.8, 0, -0.8, 4.4, 1.2, 5.6, 2.4, 4.6, 3.2, 3.2, 4, 3.6, 4, 0]);
    poly(ctx, [-3.6, 5.4, -2.4, 10.5, -1.9, 9.4, -1.2, 5.4]);
    ctx.fillStyle = 'rgba(150,170,230,0.55)'; ctx.beginPath(); ctx.arc(-2.4, 4.2, 0.8, 0, TAU); ctx.fill();
    ctx.strokeStyle = ink; ctx.lineWidth = 0.12; for (let i = 0; i < 4; i++) { const a = i * Math.PI / 4; ctx.beginPath(); ctx.moveTo(-2.4 - Math.cos(a) * 0.8, 4.2 - Math.sin(a) * 0.8); ctx.lineTo(-2.4 + Math.cos(a) * 0.8, 4.2 + Math.sin(a) * 0.8); ctx.stroke(); }
    ctx.fillStyle = 'rgba(0,0,0,0.5)'; poly(ctx, [0.6, 0, 0.6, 2.2, 1.3, 2.8, 2, 2.2, 2, 0]);
    ctx.strokeStyle = rim; ctx.lineWidth = 0.08; ctx.beginPath(); ctx.moveTo(-3.6, 5.4); ctx.lineTo(-2.4, 10.5); ctx.lineTo(-1.9, 9.4); ctx.stroke();
  },
  // 首の折れた天使像（翼を広げ、剣を地に突く）
  angel(ctx, t, ink, rim) {
    ctx.fillStyle = ink;
    poly(ctx, [-1.6, 0, -1.6, 1.2, 1.6, 1.2, 1.6, 0]);
    poly(ctx, [-0.7, 1.2, -0.5, 4.6, 0.5, 4.6, 0.8, 1.2]);
    poly(ctx, [-0.4, 4.4, -3.4, 6.8, -3.0, 5.2, -2.6, 5.6, -2.2, 4.4, -1.6, 4.6, -1.2, 3.6]);
    poly(ctx, [0.4, 4.4, 3.4, 6.8, 3.0, 5.2, 2.6, 5.6, 2.2, 4.4, 1.6, 4.6, 1.2, 3.6]);
    ctx.fillRect(-0.06, 1.2, 0.12, 2.4); ctx.fillRect(-0.4, 3.2, 0.8, 0.12);
    ctx.beginPath(); ctx.arc(0.9, 0.35, 0.35, 0, TAU); ctx.fill(); // 落ちた頭
    ctx.strokeStyle = rim; ctx.lineWidth = 0.08; ctx.beginPath(); ctx.moveTo(-3.4, 6.8); ctx.lineTo(-0.4, 4.4); ctx.lineTo(0.4, 4.4); ctx.lineTo(3.4, 6.8); ctx.stroke();
  },
  // 吊るされたランタンの揺れる大樹
  gallows(ctx, t, ink, rim) {
    ctx.fillStyle = ink;
    poly(ctx, [-0.9, 0, -0.5, 5, -2.8, 7.4, -2.5, 7.6, -0.2, 5.8, 0, 9, 0.3, 9, 0.4, 5.6, 2.6, 7.8, 2.9, 7.6, 0.6, 5, 1.0, 0]);
    poly(ctx, [-2.6, 7.5, -4.2, 7.2, -4.2, 7.0, -2.4, 7.2]);
    for (const [x, y, k] of [[-3.8, 7.1, 0], [2.4, 7.5, 1.7]]) {
      const sw = Math.sin(t * 1.3 + k) * 0.25;
      ctx.strokeStyle = ink; ctx.lineWidth = 0.05; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + sw, y - 1.2); ctx.stroke();
      ctx.fillStyle = '#ffcf7a'; ctx.fillRect(x + sw - 0.12, y - 1.5, 0.24, 0.3);
      glow(ctx, x + sw, y - 1.35, 1.0 + Math.sin(t * 9 + k) * 0.08, '255,170,80', 0.45);
    }
    ctx.strokeStyle = rim; ctx.lineWidth = 0.06; ctx.beginPath(); ctx.moveTo(-0.5, 5); ctx.lineTo(-2.8, 7.4); ctx.stroke();
  },
  // 羽の破れた風車（ゆっくり回る）
  windmill(ctx, t, ink, rim) {
    ctx.fillStyle = ink;
    poly(ctx, [-1.6, 0, -1.1, 6, 1.1, 6, 1.6, 0]); poly(ctx, [-1.4, 6, 0, 7.4, 1.4, 6]);
    ctx.fillStyle = 'rgba(255,190,110,0.7)'; ctx.fillRect(-0.25, 3.2, 0.5, 0.6);
    ctx.save(); ctx.translate(0, 6.2); ctx.rotate(t * 0.25); ctx.fillStyle = ink; ctx.strokeStyle = ink; ctx.lineWidth = 0.14;
    for (let i = 0; i < 4; i++) { ctx.rotate(TAU / 4); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, 4.2); ctx.stroke(); if (i !== 2) poly(ctx, [0.1, 1.2, 0.1, 4.1, 0.9, 4.0, 0.8, 1.4]); else poly(ctx, [0.1, 1.2, 0.1, 2.4, 0.7, 2.1, 0.5, 1.3]); }
    ctx.beginPath(); ctx.arc(0, 0, 0.3, 0, TAU); ctx.fill(); ctx.restore();
    ctx.strokeStyle = rim; ctx.lineWidth = 0.07; ctx.beginPath(); ctx.moveTo(-1.6, 0); ctx.lineTo(-1.1, 6); ctx.lineTo(0, 7.4); ctx.stroke();
  },
  // 鐘楼（鐘がときどき揺れる）
  belfry(ctx, t, ink, rim) {
    ctx.fillStyle = ink;
    poly(ctx, [-1.5, 0, -1.5, 7, 1.5, 7, 1.5, 0]); poly(ctx, [-1.8, 7, 0, 10, 1.8, 7]);
    ctx.fillStyle = 'rgba(0,0,0,0.6)'; poly(ctx, [-1, 4.6, -1, 6.2, 0, 6.8, 1, 6.2, 1, 4.6]);
    const sw = Math.sin(t * 2.2) * Math.max(0, Math.sin(t * 0.21)) * 0.35;
    ctx.save(); ctx.translate(0, 6.3); ctx.rotate(sw); ctx.fillStyle = '#7a6a40'; poly(ctx, [-0.5, -1.3, -0.35, -0.2, 0.35, -0.2, 0.5, -1.3]); ctx.restore();
    ctx.strokeStyle = ink; ctx.lineWidth = 0.08; ctx.beginPath(); ctx.moveTo(0, 10); ctx.lineTo(0, 11); ctx.moveTo(-0.3, 10.7); ctx.lineTo(0.3, 10.7); ctx.stroke();
    ctx.strokeStyle = rim; ctx.lineWidth = 0.07; ctx.beginPath(); ctx.moveTo(-1.5, 0); ctx.lineTo(-1.5, 7); ctx.lineTo(0, 10); ctx.stroke();
  },
  // 水車小屋（車輪が回る）
  waterwheel(ctx, t, ink, rim) {
    ctx.fillStyle = ink;
    poly(ctx, [-3.6, 0, -3.6, 3, -1.8, 4.6, 0, 3, 0, 0]);
    ctx.fillStyle = 'rgba(255,190,110,0.6)'; ctx.fillRect(-2.6, 1.2, 0.6, 0.6);
    ctx.save(); ctx.translate(1.6, 2); ctx.rotate(-t * 0.6); ctx.strokeStyle = ink; ctx.lineWidth = 0.18; ctx.beginPath(); ctx.arc(0, 0, 1.9, 0, TAU); ctx.stroke(); ctx.lineWidth = 0.1;
    for (let i = 0; i < 8; i++) { const a = i * TAU / 8; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a) * 2.1, Math.sin(a) * 2.1); ctx.stroke(); }
    ctx.restore();
    ctx.strokeStyle = 'rgba(160,210,255,0.35)'; ctx.lineWidth = 0.05; for (let i = 0; i < 3; i++) { const q = (t * 1.5 + i / 3) % 1; ctx.beginPath(); ctx.moveTo(2.6 + q * 0.3, 3.4 - q * 3); ctx.lineTo(2.7 + q * 0.3, 3.0 - q * 3); ctx.stroke(); }
    ctx.strokeStyle = rim; ctx.lineWidth = 0.07; ctx.beginPath(); ctx.moveTo(-3.6, 3); ctx.lineTo(-1.8, 4.6); ctx.stroke();
  },
  // 巨大な獣の骨（肋骨のアーチ）
  bones(ctx, t, ink, rim) {
    ctx.strokeStyle = '#4a5450'; ctx.lineCap = 'round';
    ctx.lineWidth = 0.35; ctx.beginPath(); ctx.moveTo(-5, 4.2); ctx.quadraticCurveTo(0, 5.4, 5, 3.6); ctx.stroke();
    ctx.lineWidth = 0.22; for (let i = 0; i < 7; i++) { const x = -4 + i * 1.3, top = 4.4 + Math.sin(i * 0.5) * 0.6; ctx.beginPath(); ctx.moveTo(x, top); ctx.quadraticCurveTo(x + 1.0, top - 1.8, x + 0.2, 0); ctx.stroke(); }
    ctx.fillStyle = '#4a5450'; poly(ctx, [5, 3.6, 7, 3.0, 7.4, 2.0, 5.4, 2.2]); ctx.fillStyle = 'rgba(0,0,0,0.7)'; ctx.beginPath(); ctx.arc(6.2, 2.8, 0.22, 0, TAU); ctx.fill();
    ctx.strokeStyle = rim; ctx.lineWidth = 0.06; ctx.beginPath(); ctx.moveTo(-5, 4.35); ctx.quadraticCurveTo(0, 5.55, 5, 3.75); ctx.stroke(); ctx.lineCap = 'butt';
  },
  // 青く光る水晶の群れ（明滅）
  crystals(ctx, t, ink, rim) {
    for (const [x, h, w, a, k] of [[-2.2, 3.2, 0.7, -0.25, 0], [-1.2, 5.0, 0.9, -0.08, 1], [0, 3.8, 0.8, 0.15, 2], [1.1, 2.4, 0.6, 0.35, 3], [2.0, 4.2, 0.7, 0.1, 4]]) {
      const p = 0.5 + 0.5 * Math.sin(t * 1.4 + k * 1.3);
      ctx.save(); ctx.translate(x, 0); ctx.rotate(a);
      ctx.fillStyle = `rgb(${40 + p * 40},${120 + p * 60},${150 + p * 60})`; poly(ctx, [-w / 2, 0, -w / 2, h * 0.8, 0, h, w / 2, h * 0.8, w / 2, 0]);
      ctx.fillStyle = 'rgba(220,255,255,0.35)'; poly(ctx, [-w / 2, 0, -w / 2, h * 0.8, 0, h, 0, 0]);
      ctx.restore();
    }
    glow(ctx, 0, 2.6, 4.5, '80,220,230', 0.22 + 0.06 * Math.sin(t * 1.4));
  },
  // 苔むした古代の石の顔（目が時々光る）
  idol(ctx, t, ink, rim) {
    ctx.fillStyle = ink; poly(ctx, [-2.4, 0, -2.6, 5, -1.6, 6.6, 1.6, 6.6, 2.6, 5, 2.4, 0]);
    ctx.fillStyle = 'rgba(0,0,0,0.6)'; poly(ctx, [-1.6, 4.2, -0.5, 4.0, -0.6, 3.5, -1.5, 3.6]); poly(ctx, [1.6, 4.2, 0.5, 4.0, 0.6, 3.5, 1.5, 3.6]);
    poly(ctx, [-1.2, 1.2, 1.2, 1.2, 0.9, 0.6, -0.9, 0.6]); poly(ctx, [-0.25, 3.2, 0.25, 3.2, 0.4, 2.0, -0.4, 2.0]);
    const e = Math.max(0, Math.sin(t * 0.5)) ** 6;
    if (e > 0.02) { glow(ctx, -1.0, 3.85, 0.8, '255,90,60', 0.6 * e); glow(ctx, 1.0, 3.85, 0.8, '255,90,60', 0.6 * e); }
    ctx.fillStyle = 'rgba(70,110,60,0.6)'; poly(ctx, [-2.6, 5, -1.6, 6.6, -0.4, 6.6, -1.8, 5.6, -2.2, 4.0]);
    ctx.strokeStyle = rim; ctx.lineWidth = 0.07; ctx.beginPath(); ctx.moveTo(-2.4, 0); ctx.lineTo(-2.6, 5); ctx.lineTo(-1.6, 6.6); ctx.stroke();
  },
  // 塔: 月の光が差すバラ窓
  rose(ctx, t, ink, rim) {
    ctx.fillStyle = ink; ctx.beginPath(); ctx.arc(0, 5, 3, 0, TAU); ctx.fill();
    const p = 0.8 + 0.2 * Math.sin(t * 0.7);
    for (let i = 0; i < 8; i++) { const a = i * TAU / 8; ctx.fillStyle = i % 2 ? `rgba(180,60,90,${0.7 * p})` : `rgba(70,90,200,${0.7 * p})`; ctx.beginPath(); ctx.moveTo(0, 5); ctx.arc(0, 5, 2.5, a + 0.08, a + TAU / 8 - 0.08); ctx.closePath(); ctx.fill(); }
    ctx.fillStyle = `rgba(240,200,90,${p})`; ctx.beginPath(); ctx.arc(0, 5, 0.6, 0, TAU); ctx.fill();
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = `rgba(150,140,255,${0.06 * p})`; poly(ctx, [-2.4, 5, 2.4, 5, 5, -0.5, -1, -0.5]); ctx.restore();
  },
  // 塔: 大時計（針が進む）
  clock(ctx, t, ink, rim) {
    ctx.fillStyle = ink; ctx.beginPath(); ctx.arc(0, 4.6, 3, 0, TAU); ctx.fill();
    ctx.fillStyle = '#c8b88a'; ctx.beginPath(); ctx.arc(0, 4.6, 2.5, 0, TAU); ctx.fill();
    ctx.fillStyle = ink; for (let i = 0; i < 12; i++) { const a = i * TAU / 12; ctx.fillRect(Math.cos(a) * 2.1 - 0.1, 4.6 + Math.sin(a) * 2.1 - 0.1, 0.2, 0.2); }
    ctx.strokeStyle = ink; ctx.lineCap = 'round';
    ctx.lineWidth = 0.18; ctx.beginPath(); ctx.moveTo(0, 4.6); ctx.lineTo(Math.sin(t * 0.02) * 1.3, 4.6 + Math.cos(t * 0.02) * 1.3); ctx.stroke();
    ctx.lineWidth = 0.1; ctx.beginPath(); ctx.moveTo(0, 4.6); ctx.lineTo(Math.sin(t * 0.25) * 2.0, 4.6 + Math.cos(t * 0.25) * 2.0); ctx.stroke(); ctx.lineCap = 'butt';
    ctx.strokeStyle = rim; ctx.lineWidth = 0.08; ctx.beginPath(); ctx.arc(0, 4.6, 3, Math.PI * 0.6, Math.PI * 1.2); ctx.stroke();
  },
  // 塔: 吊り鐘（大きく揺れる）
  bell(ctx, t, ink, rim) {
    ctx.fillStyle = ink; ctx.fillRect(-3.4, 8.2, 6.8, 0.4);
    const sw = Math.sin(t * 1.1) * 0.22;
    ctx.save(); ctx.translate(0, 8.2); ctx.rotate(sw);
    ctx.fillStyle = '#6a5a34'; poly(ctx, [-0.5, 0, -0.6, -0.6, -1.4, -2.2, -2.2, -4.2, 2.2, -4.2, 1.4, -2.2, 0.6, -0.6, 0.5, 0]);
    ctx.fillStyle = 'rgba(255,230,160,0.25)'; poly(ctx, [-0.6, -0.6, -1.4, -2.2, -2.2, -4.2, -1.4, -4.2, -0.8, -2.2]);
    ctx.fillStyle = ink; ctx.beginPath(); ctx.arc(Math.sin(t * 1.1 + 0.6) * 0.5, -4.4, 0.35, 0, TAU); ctx.fill();
    ctx.restore();
  },
  // 城塞: 溶鉱炉（口が赤く脈打つ）
  furnace(ctx, t, ink, rim) {
    ctx.fillStyle = ink; poly(ctx, [-3, 0, -2.4, 5, -1, 6, -1, 9, 0.4, 9, 0.4, 6, 2.4, 5, 3, 0]);
    const p = 0.7 + 0.3 * Math.sin(t * 2.3);
    ctx.fillStyle = `rgb(${200 + p * 55},${80 + p * 60},30)`; poly(ctx, [-1.4, 0.4, -1.4, 2.2, 0, 3, 1.4, 2.2, 1.4, 0.4]);
    glow(ctx, 0, 1.6, 3.6, '255,120,40', 0.4 * p);
    for (let i = 0; i < 4; i++) { const q = (t * 0.25 + i / 4) % 1; ctx.fillStyle = `rgba(60,50,50,${0.5 * (1 - q)})`; ctx.beginPath(); ctx.arc(-0.3 + Math.sin(q * 5 + i) * 0.5, 9.2 + q * 4, 0.4 + q * 0.9, 0, TAU); ctx.fill(); }
    ctx.strokeStyle = rim; ctx.lineWidth = 0.08; ctx.beginPath(); ctx.moveTo(-3, 0); ctx.lineTo(-2.4, 5); ctx.lineTo(-1, 6); ctx.lineTo(-1, 9); ctx.stroke();
  },
  // 城塞: かみ合って回る大歯車
  gears(ctx, t, ink, rim) {
    const gear = (x, y, R, n, a) => { ctx.save(); ctx.translate(x, y); ctx.rotate(a); ctx.fillStyle = ink; ctx.beginPath();
      for (let i = 0; i < n * 2; i++) { const r = i % 2 ? R : R + 0.4, b = i * Math.PI / n; ctx.lineTo(Math.cos(b - 0.12) * r, Math.sin(b - 0.12) * r); ctx.lineTo(Math.cos(b + 0.12) * r, Math.sin(b + 0.12) * r); }
      ctx.closePath(); ctx.fill(); ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.beginPath(); ctx.arc(0, 0, R * 0.35, 0, TAU); ctx.fill();
      ctx.strokeStyle = rim; ctx.lineWidth = 0.07; ctx.beginPath(); ctx.arc(0, 0, R, Math.PI * 0.6, Math.PI * 1.1); ctx.stroke(); ctx.restore(); };
    gear(-1.2, 4.2, 2.6, 12, t * 0.3); gear(2.55, 6.9, 1.6, 8, -t * 0.3 * 12 / 8 + 0.2);
    ctx.fillStyle = ink; ctx.fillRect(-1.5, 0, 0.6, 4.2);
  },
  // 城塞: 竜の頭骨（目の奥に残り火）
  dragonskull(ctx, t, ink, rim) {
    ctx.fillStyle = '#4a3a30';
    poly(ctx, [-3.6, 0, -3.8, 2.4, -2.4, 4.2, 0, 4.6, 2.6, 3.4, 5, 2.2, 5.4, 1.2, 3.2, 1.0, 1.8, 0.4, 0.6, 1.0, -0.6, 0]);
    poly(ctx, [-2.4, 4.0, -4.4, 6.4, -3.8, 4.0]); poly(ctx, [-1.2, 4.4, -2.0, 7.0, -0.6, 4.6]);
    ctx.fillStyle = 'rgba(0,0,0,0.75)'; ctx.beginPath(); ctx.ellipse(0.4, 3.0, 0.7, 0.5, -0.2, 0, TAU); ctx.fill();
    glow(ctx, 0.4, 3.0, 0.9, '255,110,40', 0.4 + 0.2 * Math.sin(t * 3));
    ctx.fillStyle = '#d8c8a8'; for (let i = 0; i < 5; i++) poly(ctx, [1.6 + i * 0.7, 1.0, 1.9 + i * 0.7, 0.4, 2.2 + i * 0.7, 1.0]);
    ctx.strokeStyle = rim; ctx.lineWidth = 0.07; ctx.beginPath(); ctx.moveTo(-3.8, 2.4); ctx.lineTo(-2.4, 4.2); ctx.lineTo(0, 4.6); ctx.lineTo(2.6, 3.4); ctx.stroke();
  },
  // 魔城: 角の生えた魔王像
  statue(ctx, t, ink, rim) {
    ctx.fillStyle = ink;
    poly(ctx, [-2, 0, -2, 1.2, 2, 1.2, 2, 0]);
    poly(ctx, [-1.6, 1.2, -2.6, 6, -1.4, 7.4, 1.4, 7.4, 2.6, 6, 1.6, 1.2]);
    ctx.beginPath(); ctx.arc(0, 8.2, 0.9, 0, TAU); ctx.fill();
    poly(ctx, [-0.6, 8.8, -1.8, 10.2, -1.4, 8.6]); poly(ctx, [0.6, 8.8, 1.8, 10.2, 1.4, 8.6]);
    const p = 0.6 + 0.4 * Math.sin(t * 1.7);
    ctx.fillStyle = `rgba(230,80,255,${p})`; ctx.fillRect(-0.45, 8.2, 0.3, 0.12); ctx.fillRect(0.15, 8.2, 0.3, 0.12);
    glow(ctx, 0, 8.25, 1.4, '200,80,255', 0.3 * p);
    ctx.strokeStyle = rim; ctx.lineWidth = 0.08; ctx.beginPath(); ctx.moveTo(-1.6, 1.2); ctx.lineTo(-2.6, 6); ctx.lineTo(-1.4, 7.4); ctx.stroke();
  },
  // 魔城: 宙に浮かんで回る魔法陣
  sigil(ctx, t, ink, rim) {
    const y = 5 + Math.sin(t * 0.8) * 0.3;
    ctx.save(); ctx.translate(0, y); ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = 'rgba(200,110,255,0.55)'; ctx.lineWidth = 0.08;
    ctx.beginPath(); ctx.arc(0, 0, 3, 0, TAU); ctx.stroke(); ctx.beginPath(); ctx.arc(0, 0, 2.5, 0, TAU); ctx.stroke();
    ctx.rotate(t * 0.2); ctx.beginPath(); for (let i = 0; i <= 5; i++) { const a = i * TAU * 2 / 5 + Math.PI / 2; ctx[i ? 'lineTo' : 'moveTo'](Math.cos(a) * 2.5, Math.sin(a) * 2.5); } ctx.stroke();
    ctx.rotate(-t * 0.5); for (let i = 0; i < 12; i++) { const a = i * TAU / 12; ctx.fillStyle = 'rgba(230,170,255,0.6)'; ctx.fillRect(Math.cos(a) * 2.75 - 0.08, Math.sin(a) * 2.75 - 0.08, 0.16, 0.16); }
    ctx.restore();
    glow(ctx, 0, y, 3.4, '160,70,255', 0.18);
  },
  // 魔城: 浮かぶ黒い結晶の柱（周りを欠片が回る）
  shard(ctx, t, ink, rim) {
    const y = 1.6 + Math.sin(t * 0.6) * 0.3;
    ctx.fillStyle = ink; poly(ctx, [0, y, -1.1, y + 3, 0, y + 7.5, 1.1, y + 3]);
    ctx.fillStyle = 'rgba(200,120,255,0.35)'; poly(ctx, [0, y, -1.1, y + 3, 0, y + 7.5]);
    for (let i = 0; i < 5; i++) { const a = t * 0.7 + i * TAU / 5, x = Math.cos(a) * 2.2, yy = y + 3.5 + Math.sin(a) * 0.6; ctx.fillStyle = Math.sin(a) > 0 ? ink : 'rgba(210,140,255,0.8)'; poly(ctx, [x, yy + 0.3, x - 0.15, yy, x, yy - 0.3, x + 0.15, yy]); }
    glow(ctx, 0, y + 3.5, 3, '170,80,255', 0.2);
  },
};

// ドット絵化: 目印を小さな作業板（1u = 12 ドット）に描き、影絵の暗い画素だけを
// 「1 ドットの輪郭・上からの月明かり・下ほど暗い 3 段の陰（網点）・テーマの素材（石積み・板・苔・ひび・脈）」で置き直す。
// 光る窓・水晶・魔法陣など明るい画素はそのまま残す
const PX = 12, BX = 10, BY0 = -1, BY1 = 14, BW = BX * 2 * PX, BH = (BY1 - BY0) * PX;
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const hash = (x, y) => { let h = (x * 374761393 + y * 668265263) | 0; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
// テーマの素材: brick=石積みの目地の間隔 [横, 縦]（0 で無し）, plank=縦板, moss=苔の色, vein=光る脈の色, lit=月明かりの色
const MAT = {
  graveyard: { brick: [9, 5], moss: [70, 104, 70], lit: [150, 170, 230] },
  village: { plank: 4, moss: [74, 92, 56], lit: [230, 180, 130] },
  cave: { brick: [11, 7], moss: [52, 120, 110], lit: [120, 220, 220] },
  tower: { brick: [8, 4], lit: [190, 160, 250] },
  fortress: { brick: [8, 4], vein: [255, 110, 40], lit: [255, 150, 90] },
  citadel: { vein: [200, 90, 255], lit: [210, 140, 255] },
};
// 目印ごとの作業板（動く部分があるので 1/15 秒ごとに描き直し、間のフレームは使い回す）
const boards = new Map();
function getBoard(key) {
  if (typeof document === 'undefined') return null;
  let b = boards.get(key);
  if (!b) { const cv = document.createElement('canvas'); cv.width = BW; cv.height = BH; b = { cv, c: cv.getContext('2d', { willReadFrequently: true }), tick: -1 }; boards.set(key, b); }
  return b;
}
// 位置だけで決まる係数（陰の段・目地・板・ひび・苔・脈）は目印ごとに 1 回だけ表にする。
// 毎回の描き直しでは「どこが影絵か」と月明かりの縁だけを調べる（1 回 1〜1.7ms → 表引きで数分の 1）
const tables = new Map();
function pixTable(theme, w, h, ox) {
  const key = theme + ':' + w + 'x' + h + ':' + ox; let t = tables.get(key); if (t) return t;
  const m = MAT[theme] || MAT.tower, N = w * h, K = new Float64Array(N), F = new Uint8Array(N), C = new Uint8ClampedArray(N * 3);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, wy = (h - y) / PX + BY0, bay = BAYER[(y & 3) * 4 + (x & 3)] / 16, gx = x + ox, n = hash(gx, y);
    const shade = Math.max(0, Math.min(2, Math.floor((2.6 - wy) / 1.3 + bay)));
    let k = 1 - shade * 0.16;
    if (m.brick && m.brick[0]) { const [bw, bh] = m.brick, row = Math.floor(y / bh), off = row & 1 ? bw >> 1 : 0; if (y % bh === 0 || (gx + off) % bw === 0) k *= 0.72; else if (hash(x + ox, y) < 0.06) k *= 1.12; }
    if (m.plank) { if (gx % m.plank === 0) k *= 0.7; else if (y % 9 === (gx >> 2) % 9 && n < 0.5) k *= 0.85; }
    if (hash((gx >> 3) * 7, y >> 3) < 0.12 && ((gx - y) & 7) === 0) k *= 0.6;
    K[i] = k;
    let f = bay < 0.5 ? 1 : 0;
    if (m.moss) { if (wy < 1.2 && n < 0.35 - wy * 0.25) f |= 2; if (n < 0.3) f |= 4; for (let j = 0; j < 3; j++) C[i * 3 + j] = m.moss[j] * (0.8 + 0.4 * hash(gx, y + j)); }
    if (m.vein && hash(gx >> 2, (y + (gx >> 1)) >> 3) < 0.07 && ((gx + y) % 5 === 0)) f |= 8;
    F[i] = f;
  }
  t = { K, F, C, m, dark: new Uint8Array(N) }; tables.set(key, t); return t;
}
export function pixelize(img, theme, ox = 0) {
  const d = img.data, w = img.width, h = img.height, N = w * h;
  const { K, F, C, m, dark } = pixTable(theme, w, h, ox), lit = m.lit, vein = m.vein;
  for (let i = 0, o = 3; i < N; i++, o += 4) { const a = d[o]; dark[i] = a >= 40 && d[o - 3] * 0.3 + d[o - 2] * 0.55 + d[o - 1] * 0.15 < 105 ? 1 : 0; }
  // その場で書き換える（隣の判定は dark 表だけを見るので、先に書いた画素の影響を受けない）
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, o = i * 4;
    if (!dark[i]) {
      // 影絵に接する透明な画素 → 1 ドットの輪郭（暗い縁）
      if (d[o + 3] < 40 && ((x > 0 && dark[i - 1]) || (x < w - 1 && dark[i + 1]) || (y > 0 && dark[i - w]) || (y < h - 1 && dark[i + w]))) { d[o] = 8; d[o + 1] = 6; d[o + 2] = 14; d[o + 3] = 230; }
      continue;
    }
    const f = F[i];
    if (f & 8) { d[o] = vein[0]; d[o + 1] = vein[1]; d[o + 2] = vein[2]; d[o + 3] = 255; continue; }
    const top = y > 0 && !dark[i - w], top2 = y > 1 && !dark[i - 2 * w];
    if ((f & 2) || (top2 && (f & 4))) { d[o] = C[i * 3]; d[o + 1] = C[i * 3 + 1]; d[o + 2] = C[i * 3 + 2]; d[o + 3] = 255; continue; }
    const k = K[i]; let r = d[o] * k, g = d[o + 1] * k, b = d[o + 2] * k;
    // 月明かり（上と左の縁）
    if (top) { r = r * 0.35 + lit[0] * 0.65; g = g * 0.35 + lit[1] * 0.65; b = b * 0.35 + lit[2] * 0.65; }
    else if (top2 || ((f & 1) && x > 0 && !dark[i - 1])) { r = r * 0.7 + lit[0] * 0.3; g = g * 0.7 + lit[1] * 0.3; b = b * 0.7 + lit[2] * 0.3; }
    d[o] = r; d[o + 1] = g; d[o + 2] = b; d[o + 3] = 255;
  }
  return img;
}

// 目印 1 つ分のドット絵の作業板を（1/15 秒に 1 回だけ）描き直して返す。2D と 3D の両方が使う
export const LM_BOARD = { PX, BX, BY0, BY1, BW, BH };
// ---- 主役の部分への手置きの描き込み（ドット化の後に画素へ直接置く。1 ドット = 1/12u）
// 板の画素 (bx, by) ← 目印の座標 (x, y): bx = (x + BX)·PX, by = (BY1 − y)·PX
const hexRGB = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
function dotter(img) {
  const d = img.data, W = img.width, H = img.height;
  const set = (bx, by, col) => { bx |= 0; by |= 0; if (bx < 0 || by < 0 || bx >= W || by >= H) return; const o = (by * W + bx) * 4, c = typeof col === 'string' ? hexRGB(col) : col; d[o] = c[0]; d[o + 1] = c[1]; d[o + 2] = c[2]; d[o + 3] = 255; };
  const at = (x, y) => [Math.round((x + BX) * PX), Math.round((BY1 - y) * PX)];
  const ring = (cx, cy, r, col, step = 0.01) => { const [X, Y] = at(cx, cy); for (let a = 0; a < TAU; a += step) set(X + Math.round(Math.cos(a) * r), Y - Math.round(Math.sin(a) * r), col); };
  const line = (x0, y0, x1, y1, col) => { const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) | 0; for (let i = 0; i <= n; i++) set(Math.round(x0 + (x1 - x0) * i / n), Math.round(y0 + (y1 - y0) * i / n), col); };
  const glyph = (rows, bx, by, col) => rows.forEach((r, j) => [...r].forEach((c, i) => { if (c === '#') set(bx + i, by + j, col); }));
  return { set, at, ring, line, glyph };
}
const NUM = { XII: ['#.#.#.#', '.#..#.#', '#.#.#.#'], III: ['#.#.#', '#.#.#', '#.#.#'], VI: ['#.#.#', '#.#.#', '.#..#'], IX: ['#.#.#', '#..#.', '#.#.#'] };
const DETAIL = {
  // バラ窓: 鉛の枠（外輪・内輪・8 本の放射）と、花弁の間の小さな円窓。ガラスのきらめきを数か所
  rose(img) {
    const D = dotter(img), L = '#120c1a', G = '#f0d080', [X, Y] = D.at(0, 5);
    D.ring(0, 5, 30, L); D.ring(0, 5, 31, L); D.ring(0, 5, 8, L); D.ring(0, 5, 3, G);
    for (let i = 0; i < 8; i++) { const a = i * TAU / 8; D.line(X + Math.cos(a) * 8, Y - Math.sin(a) * 8, X + Math.cos(a) * 30, Y - Math.sin(a) * 30, L); }
    for (let i = 0; i < 8; i++) { const a = (i + 0.5) * TAU / 8, cx = X + Math.cos(a) * 19, cy = Y - Math.sin(a) * 19; for (let t = 0; t < TAU; t += 0.2) D.set(cx + Math.round(Math.cos(t) * 4), cy + Math.round(Math.sin(t) * 4), L); D.set(cx, cy, G); }
    for (const [dx, dy] of [[-12, -14], [15, -6], [-6, 16], [20, 12], [-22, 4]]) { D.set(X + dx, Y + dy, '#ffffff'); D.set(X + dx + 1, Y + dy, '#d8e0ff'); }
  },
  // 大時計: 縁の二重の輪と鋲、XII・III・VI・IX の数字（針は絵のまま動く）
  clock(img) {
    const D = dotter(img), L = '#2a2030', B = '#8a7448', [X, Y] = D.at(0, 4.6);
    D.ring(0, 4.6, 30, B); D.ring(0, 4.6, 28, L);
    for (let i = 0; i < 12; i++) { const a = i * TAU / 12; D.set(X + Math.round(Math.cos(a) * 29), Y - Math.round(Math.sin(a) * 29), '#f0d890'); }
    D.glyph(NUM.XII, X - 3, Y - 26, L); D.glyph(NUM.III, X + 21, Y - 1, L); D.glyph(NUM.VI, X - 2, Y + 22, L); D.glyph(NUM.IX, X - 25, Y - 1, L);
  },
  // 竜の頭骨: 骨のひび（暗い線＋明るい縁）、鼻の穴、角の節
  dragonskull(img) {
    const D = dotter(img), K = '#1e1410', H = '#8a7460';
    const crack = (pts) => { for (let i = 1; i < pts.length; i++) { const [a, b] = [D.at(...pts[i - 1]), D.at(...pts[i])]; D.line(a[0], a[1], b[0], b[1], K); D.line(a[0] + 1, a[1] - 1, b[0] + 1, b[1] - 1, H); } };
    crack([[-3.0, 3.2], [-2.4, 2.6], [-2.6, 2.0], [-1.8, 1.4]]); crack([[1.4, 3.8], [1.9, 3.2], [1.6, 2.6]]); crack([[-1.0, 4.3], [-0.6, 3.9]]);
    for (const [x, y] of [[4.6, 1.8], [4.2, 1.9]]) { const [bx, by] = D.at(x, y); D.set(bx, by, K); D.set(bx + 1, by, K); D.set(bx, by + 1, K); }
    for (const [x0, y0, x1, y1] of [[-2.4, 4.0, -4.4, 6.4], [-1.2, 4.4, -2.0, 7.0]]) for (let k = 1; k < 4; k++) { const t = k / 4, [bx, by] = D.at(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t); for (let i = -2; i <= 2; i++) D.set(bx + i, by, i === -2 ? H : K); }
  },
};
export const LANDMARK_DETAIL = DETAIL;
// 動かない目印（時間で絵が変わらない）は 1 回描いたら描き直さない。テストで「時間を変えても描く命令が同じ」を確かめている
export const STILL_LANDMARKS = new Set(['chapel', 'angel', 'bones']);
export const LM_STATS = { redraws: 0 }; // 目印を描き直した回数（ボスの描き直しと同じフレームに重ならないよう、2D の描画が見る）
export function landmarkBoard(def, m, time) {
  const b = getBoard(def.id + ':' + m.kind); if (!b) return null;
  const tick = Math.floor(time * 15);
  if (b.tick !== tick && !(b.tick >= 0 && STILL_LANDMARKS.has(m.kind))) {
    const theme = def.theme, c = b.c; b.tick = tick;
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, BW, BH);
    c.setTransform(PX, 0, 0, -PX, BX * PX, BY1 * PX);
    c.save(); DRAW[m.kind](c, time, INK[theme] || '#1c1c2c', RIM[theme] || 'rgba(200,200,255,0.3)'); c.restore();
    c.setTransform(1, 0, 0, 1, 0, 0);
    const im = pixelize(c.getImageData(0, 0, BW, BH), theme, m.x * PX | 0);
    if (DETAIL[m.kind]) DETAIL[m.kind](im); // 主役の部分への手置きの描き込み
    c.putImageData(im, 0, 0);
    b.fresh = true; LM_STATS.redraws++;
  }
  return b;
}
// backExtras から呼ぶ（地形より奥・視界の内側だけ）
export function drawLandmarks(r, ctx, g) {
  const list = LANDMARKS[g.def.id]; if (!list) return;
  const v = r.view, theme = g.def.theme, ink = INK[theme] || '#1c1c2c', rim = RIM[theme] || 'rgba(200,200,255,0.3)';
  const pix = r.app?.save?.knightArt !== 'vector' && !r.noPixLandmarks && typeof document !== 'undefined';
  for (const m of list) {
    if (m.x + 10 < v.x0 || m.x - 10 > v.x1) continue;
    const y = m.y != null ? m.y : groundY(g.def, m.x);
    if (y + 14 < v.y0 || y - 1 > v.y1) continue;
    const b = pix && landmarkBoard(g.def, m, r.time);
    if (b) {
      r.at(ctx, m.x, y); ctx.save(); ctx.scale(1 / PX, -1 / PX);
      const sm = ctx.imageSmoothingEnabled; ctx.imageSmoothingEnabled = false;
      ctx.drawImage(b.cv, -BX * PX, -BY1 * PX); ctx.imageSmoothingEnabled = sm; ctx.restore();
    } else {
      r.at(ctx, m.x, y);
      ctx.save(); DRAW[m.kind](ctx, r.time, ink, rim); ctx.restore();
    }
  }
}
export const LANDMARK_KINDS = Object.keys(DRAW);
export const LANDMARK_DRAW = DRAW;
