// メニューの各行の文字（いちばん長くなる値）が、行のボタンの中に 1 行で収まるかを同梱フォントで測る。
// ◀▶ のある行は文字の幅が行の 69%（UIKit の Anchor 0.155〜0.845）から左右 12px を引いた幅。字は 28px。
// 使い方: node tools/menu-rows.mjs
import { createRequire } from 'module'; import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url';
const { chromium } = createRequire(import.meta.url)('playwright');
const here = path.dirname(fileURLToPath(import.meta.url));
const font = fs.readFileSync(path.join(here, '../unity/SkywardRuins/Assets/SkywardRuins/Fonts/SkywardUI.ttf')).toString('base64');
const stage = fs.readFileSync(path.join(here, '../unity/SkywardRuins/Assets/SkywardRuins/Core/Stage.cs'), 'utf8');
const names = [...stage.matchAll(/P\("[^"]+",\s*"([^"]+)"/g)].map(m => m[1]);
const longArea = names.reduce((x, y) => (y.length > x.length ? y : x), '');
const title = fs.readFileSync(path.join(here, '../unity/SkywardRuins/Assets/SkywardRuins/Runtime/Game/TitleController.cs'), 'utf8');
const diffs = JSON.parse('[' + title.match(/DiffNames = \{([^}]*)\}/)[1] + ']');
const longDiff = diffs.reduce((x, y) => (y.length > x.length ? y : x), '');
const rows = [   // [文字, ◀▶ あり]
  ['全体の音量  100%', true], ['ミュート  OFF', true], ['対空の自動連射  OFF', true], ['長押しで自動爆撃  OFF', true],
  ['強い点滅を抑える  OFF', true], ['振動の強さ（対応機器のみ）  100%', true], ['3D の視点  斜め見下ろし', true],
  ['VR 盤面の大きさ  150%', true], ['VR 補助レーダー  OFF', true], ['利き手（VR）  右', true],
  ['パッド  対空 West・対地 South', true], ['難易度  ' + longDiff, true], [`練習エリア  16：${longArea}`, true],
  ['視点: 斜め見下ろし', true], ['視点リセット（今の向きを正面に）', false], ['VR を開始（Quest のブラウザ等）', false],
  ['同じエリア（16）に再挑戦', false], ['キー割当を初期値に戻す', false], ['一時停止: （キーを押してください…）', false],
];
const screens = [['横（幅 700 のメニュー）', 700], ['縦持ち（画面 600）', 584]];
const b = await chromium.launch(); const p = await b.newPage();
await p.setContent(`<style>@font-face{font-family:S;src:url(data:font/ttf;base64,${font})}span{font-family:S;font-size:28px;white-space:pre}div{font-family:S;line-height:1.05;word-break:break-all}</style><span id=s></span><div id=d></div>`);
let bad = 0;
for (const [sn, panelW] of screens) {
  const rowW = panelW - 40;
  for (const [t, adj] of rows) {
    const w = await p.evaluate(t => { const s = document.getElementById('s'); s.textContent = t; return s.getBoundingClientRect().width; }, t);
    const room = (adj ? rowW * 0.69 : rowW) - 24;
    // uGUI の Best Fit と同じ考え方：28px から縮めて、折り返しても高さ 56px に入る最大の字の大きさ
    let size = 28, h;
    for (; size >= 18; size--) { h = await p.evaluate(([t, w, s]) => { const d = document.getElementById('d'); d.style.width = w + 'px'; d.style.fontSize = s + 'px'; d.textContent = t; return d.getBoundingClientRect().height; }, [t, room, size]); if (h <= 56) break; }
    if (size < 18) { bad++; console.log(`NG  ${sn}: 「${t}」 18px でも入らない`); }
    else if (w > room) console.log(`縮小  ${sn}: 「${t}」 ${w.toFixed(0)}px > ${room.toFixed(0)}px → ${size}px${h > 30 ? '・2 行' : ''}`);
  }
}
// 縦持ちの見た目を撮る（◀▶ のある行）
const pic = rows.filter(r => r[1]).slice(-8).map(([t]) => `<div class=r><b>◀</b><i>${t}</i><b>▶</b></div>`).join('');
await p.setContent(`<style>@font-face{font-family:S;src:url(data:font/ttf;base64,${font})}body{margin:0;background:#152035;width:584px;padding:20px;box-sizing:border-box}
.r{display:flex;height:56px;margin-bottom:8px;font-family:S;color:#fff}.r b{width:14%;background:#2c3a55;display:flex;align-items:center;justify-content:center;font-size:30px;font-weight:normal}
.r i{font-style:normal;width:69%;margin:0 .5%;background:#34466a;display:flex;align-items:center;justify-content:center;text-align:center;padding:0 12px;box-sizing:border-box;line-height:1.05;font-size:var(--s);overflow:hidden}</style>${pic}`);
await p.evaluate(() => { for (const el of document.querySelectorAll('.r i')) { let s = 28; el.style.setProperty('--s', s + 'px'); while (s > 18 && el.scrollHeight > 56) { s--; el.style.setProperty('--s', s + 'px'); } } });
await p.setViewportSize({ width: 584, height: 560 }); await p.screenshot({ path: path.join(here, 'preview', 'menu-rows.png') });
console.log(bad ? `収まらない行 ${bad}` : 'すべての行がボタンの中に収まる（縮小は上のとおり）');
await b.close(); process.exit(bad ? 1 : 0);
