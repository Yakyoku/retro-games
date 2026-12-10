// AEGIS RELAY — プレイ中の敵の目の大きさを測る（ブラウザもサーバーも使わない）
// 使い方: node tools/eyes.js
// 181 回目: 辛口レビューで 3 回続けて「プレイ中は目が数 px につぶれて顔が読めない」と言われたので、数値の物差しを作った。
// 盤面（縦 FIELD.H 単位）を画面の縦いっぱいに出したとき、目の外周・白目・瞳が何 CSS px になるかを、
// いちばん小さい想定の画面（1280×720 のウィンドウ）と、iPad（横 820px）・1080p で出す。
// 目安: 720p で 白目の半径 3px 以上・瞳の半径 1.5px 以上（それ未満は「点」にしか見えない）
import { FIELD } from '../shared/rules.js';
import { FACES, eyeLayout } from '../play2d/faces.js';

const SCREENS = [['720p', 720], ['iPad', 820], ['1080p', 1080]], MIN = { white: 3, pupil: 1.5 };
let bad = 0;
console.log('種類       目  ' + SCREENS.map(([n]) => `${n.padEnd(6)} 白目/瞳`).join('  '));
for (const type of Object.keys(FACES)) {
  const eyes = eyeLayout(type, false), r = Math.min(...eyes.map((e) => e[2]));
  const cols = SCREENS.map(([, h]) => { const k = h / FIELD.H; return [r * k, r * 0.5 * k]; });
  const ok = cols[0][0] >= MIN.white && cols[0][1] >= MIN.pupil; if (!ok) bad++;
  console.log(`${ok ? 'ok' : 'NG'} ${type.padEnd(8)} ${eyes.length}  ` + cols.map(([w, p]) => `${w.toFixed(1).padStart(5)}/${p.toFixed(1).padEnd(4)}`).join('     '));
}
console.log(bad ? `[eyes] NG ${bad} 種類（720p で白目 ${MIN.white}px・瞳 ${MIN.pupil}px に届かない）` : '[eyes] OK（720p でもすべての敵の目が顔として読める大きさ）');
process.exit(bad ? 1 : 0);
