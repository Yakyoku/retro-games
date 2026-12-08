// 一時停止・操作の割当・ハイスコアの見出し（長さがまちまちの文）が、UIKit.MenuView の新しい計算（文の高さに合わせ、
// 行を 3 行残せる高さまで、入らなければ 24→16 に縮める）で収まるかを、同梱フォントで折り返して確かめる。
// 使い方: node tools/menu-header.mjs
import { createRequire } from 'module'; import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url';
const { chromium } = createRequire(import.meta.url)('playwright');
const here = path.dirname(fileURLToPath(import.meta.url));
const font = fs.readFileSync(path.join(here, '../unity/SkywardRuins/Assets/SkywardRuins/Fonts/SkywardUI.ttf')).toString('base64');
const RowH = 56, Width = 660;
const bind = 'キーボード: 移動 ↑↓←→・WASD・対空 Z・対地 X・一時停止 Esc\nゲームパッド: スティック/十字キーで移動・South(×/A)で対空・West(□/X)で対地・Start で一時停止\nタッチ: 画面左で移動・右下の大きなボタン（上=対空 / 下=対地）\nQuest: 左スティックで移動・右トリガーで対空・左トリガーで対地（左: oculus-touch-v3 / 右: oculus-touch-v3）';
const pages = [
  { name: '一時停止', title: true, rows: 4, header: '一時停止\nキーボード: 移動 ↑↓←→・WASD・対空 Z・対地 X・一時停止 Esc\nほかの操作方法は「設定 → 操作の割当」' },
  { name: '一時停止（VR 3D）', title: true, rows: 7, header: 'VR が中断されました\nQuest: 左スティックで移動・右トリガーで対空・左トリガーで対地（左: oculus-touch-v3 / 右: oculus-touch-v3）\nほかの操作方法は「設定 → 操作の割当」' },
  { name: '操作の割当', title: true, rows: 13, header: bind },
  { name: 'ハイスコア（8 件）', title: true, rows: 1, header: Array.from({ length: 8 }, (_, i) => `${i % 2 ? '3D' : '2D'} ${i % 3 ? '標準' : 'やさしい'}（支援 自動連射）  ${(123456 - i * 9000).toLocaleString()}`).join('\n') },
  { name: 'GAME OVER', title: true, rows: 2, header: 'SCORE 1,234,560\n到達: AREA 12（2 周目）\nハイスコア 1,500,000  記録更新！' },
];
const screens = [['横 16:9', 1067, 600], ['スマホ縦', 600, 1300], ['iPad 縦', 600, 800], ['4:3', 800, 600]];
const b = await chromium.launch(); const p = await b.newPage();
await p.setContent(`<style>@font-face{font-family:S;src:url(data:font/ttf;base64,${font})}div{font-family:S;line-height:1.05;white-space:pre-wrap;word-break:break-all}</style><div id=d></div>`);
const measure = (t, w, size) => p.evaluate(([t, w, size]) => { const d = document.getElementById('d'); d.style.width = w + 'px'; d.style.fontSize = size + 'px'; d.textContent = t; return d.getBoundingClientRect().height; }, [t, w, size]);
let bad = 0;
for (const [sn, pw, ph] of screens) for (const pg of pages) {
  const headH = 70, footH = 20, availH = ph, textW = Math.min(Width + 40, pw - 16) - 48;
  const cap = Math.max(120, availH - 24 - headH - footH - 3 * (RowH + 8));
  let size = 24, need = await measure(pg.header, textW, size);
  while (need > cap - 10 && size > 16) { size -= 2; need = await measure(pg.header, textW, size); }
  const headerH = Math.min(Math.max(need + 10, 60), cap), fits = need <= headerH;
  const maxRows = Math.max(3, Math.floor((availH - 24 - headH - headerH - footH) / (RowH + 8)));
  const old = await measure(pg.header, textW, 24);
  if (!fits) bad++;
  console.log(`${sn} ${pg.name}: 文の高さ ${need.toFixed(0)}px（${size}px 字）→ 見出し ${headerH.toFixed(0)}px${fits ? '' : ' はみ出す！'}、行 ${Math.min(pg.rows, maxRows)}/${pg.rows}${old > 120 ? `（旧: 120px 固定で ${old.toFixed(0)}px がはみ出していた）` : ''}`);
}
await b.close(); process.exit(bad ? 1 : 0);
