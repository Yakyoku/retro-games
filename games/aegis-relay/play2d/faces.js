// AEGIS RELAY 2D — 敵の目の並び（種類ごとの数・位置・大きさ）。描画は actors.js の face()、計測は tools/eyes.js
// 181 回目: actors.js から分けた（プレイ中の目の大きさを、ブラウザなしで数値で確かめられるように）
export const FACES = { scout: [[-1.7, 2.3, 1.25], [1.7, 2.3, 1.25]], weaver: [[0, 0, 2.3]], slicer: [[0, 0, 2.1]], gunner: [[-2.3, 1.2, 1.5], [2.3, 1.2, 1.5]], spinner: [[0, 0, 2]],
  diver: [[-1.5, 3, 1.2], [1.5, 3, 1.2]], lancer: [[-2.5, 5, 1.7], [2.5, 5, 1.7]], twinL: [[-2.6, 0.5, 1.9]], twinR: [[2.6, 0.5, 1.9]], twinM: [[0, 0, 3.2]] };
// プレイ中だけ目を大きくする（174・175 回目: 数 px につぶれて顔が読めなかった）。紹介の絵（portrait）はそのまま
export function eyeLayout(type, portrait) {
  const eyes = FACES[type]; if (!eyes) return null;
  const two = eyes.length > 1;
  const big = portrait ? 1 : two ? 1.15 : type === 'twinM' ? 1.15 : type === 'spinner' || type === 'slicer' ? 1.6 : 1.3, spread = portrait || !two ? 1 : 1.1;
  return eyes.map(([x, y, r]) => [x * spread, y, r * big]);
}
