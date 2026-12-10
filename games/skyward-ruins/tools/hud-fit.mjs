// 2D の HUD（上段：SCORE・HI・AREA、下段：残機・武器）の文字が、ゲーム画面の幅の中で互いに重ならないかを、
// 同梱フォントで最悪の長さの文を測って確かめる。幅は CanvasScaler（基準 600・Expand）の単位。
// 使い方: node tools/hud-fit.mjs
import { createRequire } from 'module'; import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url';
const { chromium } = createRequire(import.meta.url)('playwright');
const here = path.dirname(fileURLToPath(import.meta.url));
const font = fs.readFileSync(path.join(here, '../unity/SkywardRuins/Assets/SkywardRuins/Fonts/SkywardUI.ttf')).toString('base64');
const widths = [['スマホ横（タッチ・左寄せで縮む）', 400], ['iPhone 15 横', 441], ['PC 16:9', 467], ['縦持ち', 600]];
// 新しい配置（Hud.cs）：左上 [SCORE / HI]、右上 [AREA / エリア名  周回]、左下 残機（6 機以上は ▲×N）、右下 [照準反応 支援 / 対空 対地]
const stage = fs.readFileSync(path.join(here, '../unity/SkywardRuins/Assets/SkywardRuins/Core/Stage.cs'), 'utf8');
const names = [...stage.matchAll(/P\("[^"]+",\s*"([^"]+)"/g)].map(m => m[1]);
const longest = names.reduce((x, y) => (y.length > x.length ? y : x), '');
const cases = {
  score: ['SCORE 9,999,990', 26], hi: ['HI 9,999,990', 20], hiPrac: ['練習（記録なし）', 20],
  area: ['AREA 16/16', 22], areaName: [longest + '  周回 10', 18], lives: ['残機 ▲▲▲', 24], lives2: ['残機 ▲×12', 24],
  hint: ['照準反応 ', 20], assist: ['自動連射 長押し爆撃', 16], weapons: ['対空 ●  対地 ●', 20],
};
const b = await chromium.launch(); const p = await b.newPage();
await p.setContent(`<style>@font-face{font-family:S;src:url(data:font/ttf;base64,${font})}span{font-family:S;white-space:pre}</style><span id=s></span>`);
const W = {};
for (const [k, [t, size]] of Object.entries(cases)) W[k] = await p.evaluate(([t, size]) => { const s = document.getElementById('s'); s.style.fontSize = size + 'px'; s.textContent = t; return s.getBoundingClientRect().width; }, [t, size]);
// 得点・ハイスコアの数字はドット書体（Core/PixelFont・Runtime/UI/PixelText）：幅 = (文字数 × 字送り − 1) × ドットの大きさ
{
  const pf = fs.readFileSync(path.join(here, '../unity/SkywardRuins/Assets/SkywardRuins/Core/PixelFont.cs'), 'utf8');
  const hud = fs.readFileSync(path.join(here, '../unity/SkywardRuins/Assets/SkywardRuins/Runtime/UI/Hud.cs'), 'utf8');
  const adv = +pf.match(/Advance = (\d+)/)[1], dot = n => +hud.match(new RegExp('Pix\\(top, ([\\d.]+)f, [^,]+, "' + n + '"'))[1];
  W.score = (cases.score[0].length * adv - 1) * dot('Score'); W.hi = (cases.hi[0].length * adv - 1) * dot('HiNum');
}
// 中央の説明（Hud.sub：幅 90%・高さ 15%・24px）が、決められた帯に収まるか
const subs = ['緑の門\n操作練習：移動 → 対空 → 対地 の順にためしてください', '右下の下のボタン（対地）で照準の下の地上物を爆撃しよう', 'South（×/A）ボタン（対地）で照準の下の地上物を爆撃しよう',
  '照準が金色に点滅したら、その下に何かが埋まっている', '大型要塞 接近 — コアが開いた瞬間に対地攻撃', '地中から石柱が現れた — さらに爆撃で破壊', '次の周回へ。敵の弾が少し速くなります'];
await p.setContent(`<style>@font-face{font-family:S;src:url(data:font/ttf;base64,${font})}div{font-family:S;font-size:24px;line-height:1.05;white-space:pre-wrap;word-break:break-all}</style><div id=d></div>`);
const subH = {};
for (const [, gw] of widths) for (const t of subs) subH[gw + t] = await p.evaluate(([t, w]) => { const d = document.getElementById('d'); d.style.width = w + 'px'; d.textContent = t; return d.getBoundingClientRect().height; }, [t, gw * 0.9]);
const shot = gw => `<div style="position:relative;width:${gw}px;height:${gw / (224 / 288)}px;background:linear-gradient(#3d6b4a,#5a8a5e);display:inline-block;margin:8px;font-family:S;color:#eef;text-shadow:2px 2px #000">
  <div style="position:absolute;left:10px;top:6px;font-size:26px">SCORE 9,999,990</div><div style="position:absolute;left:10px;top:36px;font-size:20px;color:#ffd040">練習（記録なし）</div>
  <div style="position:absolute;right:10px;top:8px;font-size:22px;text-align:right;line-height:1.05">AREA 16/16<br><span style="font-size:18px">${longest}  周回 10</span></div>
  <div style="position:absolute;left:10px;bottom:8px;font-size:24px">残機 ▲×12</div>
  <div style="position:absolute;right:10px;bottom:10px;font-size:20px;text-align:right;color:#aab;line-height:1.05"><span style="color:#ffd040">照準反応</span> <span style="font-size:16px">自動連射 長押し爆撃</span><br>対空 ●  対地 ○</div></div>`;
await p.setContent(`<style>@font-face{font-family:S;src:url(data:font/ttf;base64,${font})}body{margin:0;background:#222}</style>${shot(400)}${shot(600)}`);
await p.setViewportSize({ width: 1040, height: 800 }); await p.screenshot({ path: path.join(here, 'preview', 'hud-fit.png') });
await b.close();
let bad = 0; const gap = 8;
for (const [name, gw] of widths) {
  const inner = gw - 20;                                                     // 左右 10px の余白（Hud.Pad）
  const left1 = W.score, left2 = Math.max(W.hi, W.hiPrac), right1 = W.area, right2 = W.areaName;
  const topOk = left1 + gap + right1 <= inner && left2 + gap + right2 <= inner;
  const lv = Math.max(W.lives, W.lives2), botOk = lv + gap + W.weapons <= inner && lv + gap + W.hint + W.assist <= inner;   // 小行は残機の文字の上端と高さが重なるので、横でも避ける
  const band = gw / (224 / 288) * 0.15, worst = Math.max(...subs.map(t => subH[gw + t])), subOk = worst <= band;
  if (!topOk || !botOk || !subOk) bad++;
  console.log(`${topOk && botOk && subOk ? 'OK' : 'NG'}  ${name}（幅 ${gw}）上 1 行目 ${(left1 + right1).toFixed(0)}・2 行目 ${(left2 + right2).toFixed(0)}（${longest}）/${inner}  下 1 行目 ${(lv + W.weapons).toFixed(0)}・上の小行 ${(lv + W.hint + W.assist).toFixed(0)}/${inner}  中央の説明 ${worst.toFixed(0)}/${band.toFixed(0)}px${subOk ? '' : ' はみ出す'}`);
}
process.exit(bad ? 1 : 0);
