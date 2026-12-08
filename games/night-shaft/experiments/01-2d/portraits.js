// 登場人物の紹介（名前・ひとこと・大きな立ち絵）。タイトル画面とキャラクター紹介で使う。
import { computePose } from '../../shared/art/pose.js';
import { LOOK } from '../../shared/art/palette.js';
import { drawPerson } from './person2d.js';

export const CAST = [
  { id: 'kite', name: 'KITE（カイト）', role: '潜入エージェント', look: LOOK.agent, pose: 'aim', color: '#ff9b3a',
    bio: '橙のマフラーがトレードマークの、ひとりで夜のビルに潜る工作員。高い所が得意で、エレベーターの屋根の上もへっちゃら。書類を取り返すまでは帰らない。相棒は小型ドローンの BIT（ビット）。残りの書類の方向を目で教え、敵が構えると赤く光って知らせてくれる。' },
  { id: 'g0', name: 'ナイトウォッチ隊員', role: '巡回する警備員', look: LOOK.guard[0], pose: 'idle', color: '#e8edf2',
    bio: 'えんじの制服と白いバイザー。各階を見回り、侵入者に気づくと「!」。バイザーが光ったら撃ってくる合図。' },
  { id: 'g1', name: '腕章の隊員', role: 'ベテランの射手', look: LOOK.guard[1], pose: 'aimLow', color: '#f4c430',
    bio: '制帽と色眼鏡、黄色い腕章のベテラン。低くかまえて足元を狙ってくる。撃たれそうになると、さっとしゃがんでかわす。' },
  { id: 'g2', name: '重装隊員', role: '待ち伏せの名人', look: LOOK.guard[2], pose: 'crouch', color: '#ff9b3a',
    bio: '大きなヘルメットと琥珀色の面体、防弾ベストの重装備。遮蔽物の陰にかくれて待ち伏せし、立ち上がった瞬間に撃ってくる。' },
  { id: 'boss', name: '警備隊長', role: '出口の番人', look: LOOK.guard[3], pose: 'aim', color: '#e8c050',
    bio: '紺の制服に金の飾り、赤い腕章の隊長。書類を全部集めると出口の前に現れ、数発当てないと倒れない。高い弾と低い弾を交互に撃ち、棟ごとに弾込めのすきを見せたり、防弾板の陰から撃ったりと戦い方を変える。' },
  { id: 'bit', name: 'BIT（ビット）', role: 'KITE の相棒ドローン', drone: true, color: '#7fe8ff',
    bio: 'KITE のそばを飛ぶ小型ドローン。水色の目は残りの書類や出口の方向を向き、敵がねらうと目が赤くなって「!」で知らせる。迷ったら BIT の目と矢印を見よう。' },
];

// canvas に立ち絵を描く（スポットライトの背景＋人物）。t で呼吸する
export function drawPortrait(cv, entry, t = 0, { face = 1, plate = true, pose: poseKind = null } = {}) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.round(cv.clientWidth * dpr), h = Math.round(cv.clientHeight * dpr);
  if (!w || !h) return;
  if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
  const c = cv.getContext('2d');
  c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, w, h);
  const g = c.createRadialGradient(w * 0.5, h * 0.42, h * 0.05, w * 0.5, h * 0.5, h * 0.75);
  g.addColorStop(0, poseKind === 'defeat' ? 'rgba(160,50,60,0.4)' : 'rgba(90,120,190,0.45)'); g.addColorStop(1, 'rgba(10,14,26,0)');
  c.fillStyle = g; c.fillRect(0, 0, w, h);
  c.fillStyle = 'rgba(0,0,0,0.45)'; c.beginPath(); c.ellipse(w / 2, h * 0.9, w * 0.22, h * 0.035, 0, 0, 7); c.fill();
  if (entry.drone) { drawDrone(c, w, h, t); return plateText(c, entry, w, h, plate); }
  const s = h / (poseKind === 'victory' ? 2.85 : poseKind === 'defeat' ? 2.1 : plate ? 2.55 : 2.25); // 勝利は手を上げるので一回り小さく
  c.setTransform(s, 0, 0, -s, w / 2, h * 0.92);
  const kind = poseKind || entry.pose;
  const pose = computePose(kind, { t, aimK: kind === 'victory' ? 0 : 1, gunY: kind === 'aimLow' ? 0.42 : 1.3, seed: entry.id.length });
  if (kind === 'victory') drawFolder(c, pose.arms[1].hand, face, t, true);
  drawPerson(c, 0, 0, face, { pose, hem: Math.sin(t * 1.3) * 0.06 - 0.05, blink: (t % 3.7) < 0.12 }, entry.look, { scarf: entry.id === 'kite', expr: kind === 'victory' ? 'smile' : kind === 'defeat' ? 'hurt' : 'normal' });
  plateText(c, entry, w, h, plate);
}

function plateText(c, entry, w, h, plate) {
  if (plate) {
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = entry.color; c.font = `900 ${Math.round(h * 0.075)}px "Inter","Hiragino Sans","Noto Sans JP",system-ui,sans-serif`;
    c.textAlign = 'left'; c.textBaseline = 'top'; c.fillText(entry.name, w * 0.04, h * 0.04);
    c.fillStyle = 'rgba(230,236,245,0.75)'; c.font = `700 ${Math.round(h * 0.048)}px "Hiragino Sans","Noto Sans JP",system-ui,sans-serif`;
    c.fillText(entry.role, w * 0.04, h * 0.04 + h * 0.09);
  }
}

// 取り返した書類（赤い表紙のファイル）。勝利の立ち絵で奥の手に持たせる
function drawFolder(c, hand, face, t, back) {
  c.save();
  c.translate(hand[0] * face, hand[1] + 0.04);
  c.rotate(face * (0.25 + Math.sin(t * 3.2) * 0.08));
  c.fillStyle = '#e8e2cf'; c.fillRect(-0.13, -0.02, 0.24, 0.3);
  c.fillStyle = '#c8323c'; c.fillRect(-0.15, -0.04, 0.24, 0.3);
  c.fillStyle = '#ffd36b'; c.fillRect(-0.11, 0.17, 0.12, 0.035);
  c.fillStyle = 'rgba(255,255,255,0.18)'; c.fillRect(-0.15, 0.2, 0.24, 0.06);
  c.restore();
}

// 相棒ドローン BIT の立ち絵（ゲーム中と同じ形を大きく）。ゆっくり浮き沈みし、目が左右を見回す
function drawDrone(c, w, h, t) {
  const R = h * 0.17, X = w / 2, Y = h * 0.52 + Math.sin(t * 2.2) * h * 0.025;
  c.save(); c.translate(X, Y); c.rotate(Math.sin(t * 1.1) * 0.12);
  const pr = Math.abs(Math.cos(t * 40)) * R * 1.1;
  c.strokeStyle = 'rgba(200,210,225,0.75)'; c.lineWidth = R * 0.1; c.beginPath(); c.moveTo(-pr, -R * 1.25); c.lineTo(pr, -R * 1.25); c.stroke();
  c.fillStyle = '#59606c'; c.fillRect(-R * 0.08, -R * 1.25, R * 0.16, R * 0.35);
  const gr = c.createRadialGradient(-R * 0.3, -R * 0.35, R * 0.1, 0, 0, R);
  gr.addColorStop(0, '#e9eef5'); gr.addColorStop(1, '#8a93a3');
  c.fillStyle = gr; c.beginPath(); c.arc(0, 0, R, 0, 7); c.fill();
  c.strokeStyle = '#1b1e24'; c.lineWidth = R * 0.07; c.stroke();
  c.fillStyle = '#ff9b3a'; c.fillRect(-R, R * 0.25, R * 2, R * 0.22);
  const warn = (t % 6) > 4.6; // ときどき警告の赤
  const ex = Math.sin(t * 0.9) * R * 0.38, ey = -R * 0.05;
  c.fillStyle = '#16191f'; c.beginPath(); c.arc(ex, ey, R * 0.42, 0, 7); c.fill();
  c.fillStyle = warn ? '#ff4040' : '#7fe8ff'; c.beginPath(); c.arc(ex, ey, R * 0.26, 0, 7); c.fill();
  c.fillStyle = 'rgba(255,255,255,0.85)'; c.beginPath(); c.arc(ex - R * 0.09, ey - R * 0.09, R * 0.08, 0, 7); c.fill();
  c.restore();
  if (warn) { c.fillStyle = '#ff4040'; c.font = `900 ${Math.round(R * 1.2)}px Inter,system-ui,sans-serif`; c.textAlign = 'center'; c.textBaseline = 'bottom'; c.fillText('!', X + R * 1.4, Y - R * 0.5); }
  // 床に落ちる淡い光
  const lg = c.createRadialGradient(X, h * 0.9, 0, X, h * 0.9, w * 0.25);
  lg.addColorStop(0, warn ? 'rgba(255,64,64,0.25)' : 'rgba(127,232,255,0.25)'); lg.addColorStop(1, 'rgba(127,232,255,0)');
  c.fillStyle = lg; c.beginPath(); c.ellipse(X, h * 0.9, w * 0.25, h * 0.06, 0, 0, 7); c.fill();
}
