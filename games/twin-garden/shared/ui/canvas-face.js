// VR の板（canvas）に描くアカネとソラの顔（改善 200）。DOM の titleFace（dom-ui.js）と同じ 40×40 の座標で描く
// mood: normal（タイトル）・joy（結果・新記録）・sad（ゲームオーバー）。record なら ✦ を 3 つ

export const FACE_MOODS = ['normal', 'joy', 'sad'];
const INK = '#1a1410';
const BODY = { r: ['#ff5a5f', '#7a1820'], b: ['#4aa8ff', '#12407a'] };

/** 中心 (cx, cy)・直径 size の玉に顔を描く。who は 'r'（アカネ・丸）か 'b'（ソラ・角丸）。closed はまばたきで目を閉じた顔（改善 201）、look {tx, ty} は黒目のずらし（改善 203、dom-ui.js の lookOffset と同じ 40×40 の座標） */
export function drawCanvasFace(g, cx, cy, size, who, mood = 'normal', closed = false, look = null) {
  if (!FACE_MOODS.includes(mood)) mood = 'normal';
  const s = size / 40, x0 = cx - size / 2, y0 = cy - size / 2;
  g.save();
  // 体（DOM と同じ放射グラデーション）
  const [mid, edge] = BODY[who] || BODY.r;
  const grd = g.createRadialGradient(x0 + size * 0.35, y0 + size * 0.3, 0, x0 + size * 0.35, y0 + size * 0.3, size * 0.85);
  grd.addColorStop(0, '#fff'); grd.addColorStop(0.5 * 0.85, mid); grd.addColorStop(1, edge);
  g.fillStyle = grd;
  g.beginPath();
  if (who === 'b') { const r = size * 0.28; g.moveTo(x0 + r, y0); g.arcTo(x0 + size, y0, x0 + size, y0 + size, r); g.arcTo(x0 + size, y0 + size, x0, y0 + size, r); g.arcTo(x0, y0 + size, x0, y0, r); g.arcTo(x0, y0, x0 + size, y0, r); g.closePath(); }
  else g.arc(cx, cy, size / 2, 0, Math.PI * 2);
  if (mood === 'sad') g.filter = 'saturate(0.75)';
  g.fill();
  g.filter = 'none';
  // ここから顔（40×40 の座標）
  g.translate(x0, y0); g.scale(s, s);
  const line = (w = 2) => { g.strokeStyle = INK; g.lineWidth = w; g.lineCap = 'round'; g.lineJoin = 'round'; g.stroke(); };
  const eyes = (dy) => closed ? closedEyes(dy) : [14, 26].forEach((x) => {
    g.fillStyle = '#fff'; g.beginPath(); g.ellipse(x, 18, 4, 5, 0, 0, Math.PI * 2); g.fill();
    const lx = look ? look.tx : 0, ly = look ? look.ty : 0;
    g.fillStyle = INK; g.beginPath(); g.arc(x + 1 + lx, 19 + dy + ly, 2.4, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#fff'; g.beginPath(); g.arc(x + 1.8 + lx, 17.6 + dy + ly, 0.9, 0, Math.PI * 2); g.fill();
  });
  // 閉じた目は下向きの弧（‿）。joy の目はもともと ∩ なのでまばたきしない
  function closedEyes(dy) { g.beginPath(); [14, 26].forEach((x) => { g.moveTo(x - 3.6, 18.5 + dy); g.quadraticCurveTo(x, 21.5 + dy, x + 3.6, 18.5 + dy); }); line(2.2); }
  const cheeks = () => { g.fillStyle = 'rgba(255,154,168,0.75)'; [9, 31].forEach((x) => { g.beginPath(); g.ellipse(x, 25, 3.2, 2, 0, 0, Math.PI * 2); g.fill(); }); };
  if (mood === 'joy') {
    g.beginPath(); g.moveTo(10, 19); g.quadraticCurveTo(14, 13, 18, 19); g.moveTo(22, 19); g.quadraticCurveTo(26, 13, 30, 19); line();
    cheeks();
    g.beginPath(); g.moveTo(15, 24); g.quadraticCurveTo(20, 32, 25, 24); g.closePath(); g.fillStyle = '#7a1f2a'; g.fill(); line(1.6);
  } else if (mood === 'sad') {
    eyes(2.2);
    g.beginPath(); g.moveTo(10.5, 13.8); g.lineTo(17, 11); g.moveTo(29.5, 13.8); g.lineTo(23, 11); line();
    cheeks();
    g.beginPath(); g.moveTo(16, 29); g.quadraticCurveTo(20, 25.5, 24, 29); line();
    g.beginPath(); g.moveTo(33.5, 8); g.quadraticCurveTo(36.5, 12.5, 33.5, 14); g.quadraticCurveTo(30.5, 12.5, 33.5, 8); g.closePath();
    g.fillStyle = '#bfe6ff'; g.fill(); g.strokeStyle = '#3a6a8a'; g.lineWidth = 0.8; g.stroke();
  } else {
    eyes(0); cheeks();
    g.beginPath(); g.moveTo(16, 26); g.quadraticCurveTo(20, 30.5, 24, 26); line();
  }
  g.restore();
}

/** 4 つ角のきらめき ✦（字ではなく形で描く。VR の板の字の点検に混ざらないように） */
export function drawSpark(g, cx, cy, r, color = '#ffd36b') {
  g.save(); g.fillStyle = color; g.beginPath();
  for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4 - Math.PI / 2, rr = k % 2 ? r * 0.3 : r; g.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); }
  g.closePath(); g.fill(); g.restore();
}

/** メニューの定義から板に出す顔の気持ち（タイトルは normal、結果・ゲームオーバーは def.mood、ほかは null） */
export function boardMood(def) {
  if (!def) return null;
  if (def.id === 'title') return 'normal';
  return FACE_MOODS.includes(def.mood) ? def.mood : null;
}

/** 板の顔の動き（改善 201。DOM の CSS の bob・sway・cheer・droop・blink と同じ周期）。t は秒。
 * 返り値: dy（下が正、顔の直径に対する割合）・rot（ラジアン）・closed（まばたき中） */
export const BOARD_FACE = { blinkSec: 0.13, blink: { r: [4.3, 0], b: [5.7, 2.1] } };
export function boardFacePose(who, mood, t, reduced = false) {
  if (reduced) return { dy: 0, rot: 0, closed: false };
  const [per, off] = BOARD_FACE.blink[who] || BOARD_FACE.blink.r;
  const ph = (((t + off) % per) + per) % per;
  const closed = mood !== 'joy' && ph < BOARD_FACE.blinkSec;
  if (mood === 'joy') { const k = Math.abs(Math.sin(Math.PI * (t / 0.7 + (who === 'b' ? 0.5 : 0)))); return { dy: -0.16 * k, rot: 0, closed }; }
  if (mood === 'sad') { const k = 0.5 - 0.5 * Math.cos(2 * Math.PI * (t / 3.2 + (who === 'b' ? 0.5 : 0))); return { dy: 0.06 * k, rot: (who === 'b' ? 0.06 : -0.06) * k, closed }; }
  if (who === 'b') return { dy: 0, rot: 0.09 * Math.sin(2 * Math.PI * t / 2.6), closed };
  return { dy: -0.07 * (0.5 - 0.5 * Math.cos(2 * Math.PI * t / 1.6)), rot: 0, closed };
}
