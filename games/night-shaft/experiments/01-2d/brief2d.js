// 初回だけの「要点を絵で」: 4 枚の小さな図（ベクターで描く。画像素材なし）
export const BRIEF = [
  { id: 'doc', title: '赤いドアで書類', text: '書類マークの赤いドアの前で ↑。全部で 6 件（訓練棟は 2 件）。' },
  { id: 'car', title: 'かごで上下', text: 'かごに乗って ↑↓。穴の手前で ↑ を押すとかごを呼べる。黄色の矢印が次に乗るかご。' },
  { id: 'enemy', title: '構えを見てよける', text: '敵が構えたら、高い弾はしゃがみ、低い弾はジャンプ。照明を撃つと下の敵に落ちる。' },
  { id: 'exit', title: '1 階の出口へ', text: '書類を集めると警報。出口を守る警備隊長を倒して脱出。' },
];

const rr = (g, x, y, w, h, r) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
function person(g, x, y, s, col, { crouch = false, gun = 1, jump = 0 } = {}) { // 簡単な人型（足元 x,y、高さ s）
  y -= jump;
  const h = crouch ? s * 0.62 : s;
  g.fillStyle = col; g.strokeStyle = col; g.lineCap = 'round';
  g.beginPath(); g.arc(x, y - h + s * 0.09, s * 0.09, 0, 7); g.fill();
  g.lineWidth = s * 0.11; g.beginPath(); g.moveTo(x, y - h + s * 0.2); g.lineTo(x, y - (crouch ? s * 0.22 : s * 0.45)); g.stroke();
  g.lineWidth = s * 0.08; g.beginPath();
  if (crouch) { g.moveTo(x, y - s * 0.22); g.lineTo(x + s * 0.14, y - s * 0.12); g.lineTo(x + s * 0.14, y); g.moveTo(x, y - s * 0.22); g.lineTo(x - s * 0.12, y); }
  else { g.moveTo(x, y - s * 0.45); g.lineTo(x + s * 0.1, y); g.moveTo(x, y - s * 0.45); g.lineTo(x - s * 0.1, y); }
  g.stroke();
  const ay = y - h + s * 0.3; g.beginPath(); g.moveTo(x, ay); g.lineTo(x + gun * s * 0.28, ay); g.stroke();
  g.fillStyle = '#2a2d33'; g.fillRect(gun > 0 ? x + s * 0.24 : x - s * 0.36, ay - s * 0.04, s * 0.12, s * 0.06);
}
function arrow(g, x0, y0, x1, y1, col, w = 4) {
  g.strokeStyle = col; g.fillStyle = col; g.lineWidth = w; g.lineCap = 'round';
  g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
  const a = Math.atan2(y1 - y0, x1 - x0), k = w * 2.6;
  g.beginPath(); g.moveTo(x1 + Math.cos(a) * k * 0.6, y1 + Math.sin(a) * k * 0.6); g.lineTo(x1 + Math.cos(a + 2.4) * k, y1 + Math.sin(a + 2.4) * k); g.lineTo(x1 + Math.cos(a - 2.4) * k, y1 + Math.sin(a - 2.4) * k); g.closePath(); g.fill();
}

export function drawBriefPic(cv, id, t = 0) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const W = 220, H = 130;
  if (cv.width !== W * dpr) { cv.width = W * dpr; cv.height = H * dpr; }
  const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
  const bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#1b2233'); bg.addColorStop(1, '#10141f');
  g.fillStyle = bg; rr(g, 0, 0, W, H, 14); g.fill();
  g.fillStyle = '#3a3026'; g.fillRect(0, 108, W, 6); // 床
  const AG = '#ff9b3a', EN = '#c44a5a';
  if (id === 'doc') {
    g.fillStyle = '#1a1d23'; g.fillRect(118, 38, 56, 70); g.fillStyle = '#c4313d'; g.fillRect(122, 42, 48, 66);
    g.fillStyle = '#fff'; rr(g, 136, 56, 20, 26, 3); g.fill(); g.fillStyle = '#c4313d'; for (let i = 0; i < 3; i++) g.fillRect(140, 62 + i * 6, 12, 2);
    person(g, 92, 108, 62, AG);
    g.fillStyle = '#ffd36b'; g.font = '900 22px system-ui, sans-serif'; g.textAlign = 'center'; g.fillText('↑', 146, 30);
  } else if (id === 'car') {
    g.fillStyle = '#0a0c12'; g.fillRect(88, 0, 52, H); // 昇降路
    g.strokeStyle = 'rgba(255,211,107,.85)'; g.lineWidth = 3; g.strokeRect(90, 42, 48, 66);
    g.fillStyle = '#b8c2d0'; g.fillRect(92, 44, 44, 64); person(g, 114, 108, 54, AG);
    arrow(g, 168, 92, 168, 34, '#7fe0ff'); arrow(g, 190, 34, 190, 92, '#7fe0ff');
    g.fillStyle = '#ffd36b'; g.beginPath(); g.moveTo(114, 36); g.lineTo(104, 22); g.lineTo(124, 22); g.closePath(); g.fill();
    g.fillStyle = '#9aa6bb'; g.font = '700 12px system-ui, sans-serif'; g.textAlign = 'center'; g.fillText('↑↓', 179, 112);
  } else if (id === 'enemy') {
    person(g, 44, 108, 58, AG, { crouch: true });
    person(g, 176, 108, 60, EN, { gun: -1 });
    g.strokeStyle = '#ffd040'; g.lineWidth = 2; g.setLineDash([5, 4]); g.beginPath(); g.moveTo(150, 69); g.lineTo(70, 69); g.stroke(); g.setLineDash([]);
    g.fillStyle = '#ffd040'; g.beginPath(); g.arc(150, 69, 4, 0, 7); g.fill();
    g.fillStyle = '#ffe9a0'; g.fillRect(108, 6, 30, 8); g.fillStyle = 'rgba(255,240,180,.25)'; g.beginPath(); g.moveTo(108, 14); g.lineTo(138, 14); g.lineTo(150, 40); g.lineTo(96, 40); g.fill();
    g.fillStyle = '#ff5a4a'; g.font = '900 20px system-ui, sans-serif'; g.textAlign = 'center'; g.fillText('!', 176, 36);
  } else if (id === 'exit') {
    g.fillStyle = 'rgba(255,30,30,.12)'; g.fillRect(0, 0, W, 108);
    g.fillStyle = '#1a1d23'; g.fillRect(170, 36, 44, 72); g.fillStyle = '#36f08a'; g.fillRect(174, 40, 36, 68);
    g.fillStyle = '#0f2a1a'; g.font = '800 11px system-ui, sans-serif'; g.textAlign = 'center'; g.fillText('EXIT', 192, 56);
    person(g, 138, 108, 64, '#26324f', { gun: -1 }); g.fillStyle = '#d23a3a'; g.fillRect(131, 66, 14, 4);
    g.fillStyle = '#ff4a3a'; for (let i = 0; i < 3; i++) g.fillRect(122 + i * 11, 28, 9, 5);
    person(g, 46, 108, 62, AG);
    g.fillStyle = '#ffd36b'; g.font = '700 12px system-ui, sans-serif'; g.textAlign = 'left'; g.fillText('書類 6/6', 12, 22);
  }
}
