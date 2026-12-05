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
  const s = h / (poseKind === 'victory' ? 2.85 : poseKind === 'defeat' ? 2.1 : plate ? 2.55 : 2.25); // 勝利は手を上げるので一回り小さく
  c.setTransform(s, 0, 0, -s, w / 2, h * 0.92);
  const kind = poseKind || entry.pose;
  const pose = computePose(kind, { t, aimK: kind === 'victory' ? 0 : 1, gunY: kind === 'aimLow' ? 0.42 : 1.3, seed: entry.id.length });
  if (kind === 'victory') drawFolder(c, pose.arms[1].hand, face, t, true);
  drawPerson(c, 0, 0, face, { pose, hem: Math.sin(t * 1.3) * 0.06 - 0.05, blink: (t % 3.7) < 0.12 }, entry.look, { scarf: entry.id === 'kite', expr: kind === 'victory' ? 'smile' : kind === 'defeat' ? 'hurt' : 'normal' });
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
