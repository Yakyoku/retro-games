// タイトルの「守り手紹介カード」の配置を、Unity の CanvasScaler（基準 600×600・Expand）の座標で再現して撮る。
// 縦横比ごとに、カードが出るか・メニューや作品名と重ならないかを確認する。使い方: node tools/title-card.mjs
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url';
const here = path.dirname(fileURLToPath(import.meta.url));
const spr = path.join(here, '../unity/SkywardRuins/Assets/SkywardRuins/Art/Sprites');
const cast = JSON.parse(fs.readFileSync(path.join(here, '../web/bestiary.json'), 'utf8'));
const CardW = 300, CardH = 330, MenuW = 700, RowH = 56;
const aspects = [['16:9', 16 / 9], ['21:9', 21 / 9], ['4:3', 4 / 3], ['iPad 縦', 3 / 4], ['スマホ縦', 9 / 19.5]];
const data = f => 'data:image/png;base64,' + fs.readFileSync(path.join(spr, f)).toString('base64');
let cells = '', report = [];
aspects.forEach(([label, a], i) => {
  const w = a >= 1 ? 600 * a : 600, h = a >= 1 ? 600 : 600 / a;   // Expand：短い辺が 600
  const menuW = Math.min(MenuW, w - 16), room = (w - menuW) / 2;
  const MenuTop = 0.645, MenuBottom = 0.07, avail = h * (MenuTop - MenuBottom);   // TitleController と同じ（上端を吊るす）
  let rows = Math.min(8, Math.max(3, Math.floor((avail - 24 - 40) / (RowH + 8)))), head = 20;
  if (rows < 8) { head = 60; rows = Math.min(8, Math.max(3, Math.floor((avail - 24 - 80) / (RowH + 8)))); }   // 送るときは ▲▼ の見出しを確保（UIKit と同じ）
  const menuH = head + rows * (RowH + 8) + 20;
  const menuTop = h * (1 - MenuTop), menuBottomUp = h * MenuTop - menuH, freeBelow = menuBottomUp - h * MenuBottom;
  const midTop = menuTop + Math.min(menuH, avail) / 2;
  const mode = room >= 324 && avail >= 330 ? 'full' : room >= 150 && avail >= 210 ? 'side' : freeBelow >= 110 ? 'strip' : 'none';
  const c = cast[(i * 3) % cast.length];
  let cw, ch, cx, cy;
  if (mode === 'full') { cw = 300; ch = 330; cx = (room - cw) / 2; cy = menuTop; }
  else if (mode === 'side') { cw = Math.min(170, room - 12); ch = 200; cx = (room - cw) / 2; cy = menuTop; }
  else if (mode === 'strip') { cw = Math.min(660, w - 32); ch = Math.min(150, freeBelow - 12); cx = (w - cw) / 2; cy = h - menuBottomUp + 6; }
  const hitsMenu = mode !== 'none' && (mode === 'strip' ? cy < menuTop + menuH : cx + cw > (w - menuW) / 2);
  const hitsHeader = mode !== 'none' && cy < h * 0.34 && cx + cw > w * 0.2;
  const menuHitsHeader = menuTop < h * 0.34;
  const name = { full: '左に縦長カード', side: '左に小カード', strip: 'メニュー下に帯', none: 'なし' }[mode];
  report.push(`${label}: 画面 ${w.toFixed(0)}×${h.toFixed(0)}、左の空き ${room.toFixed(0)}、下の空き ${freeBelow.toFixed(0)} → ${name}${hitsMenu ? '（メニューと重なる！）' : ''}${hitsHeader ? '（作品名と重なる！）' : ''}、メニュー ${rows}/8 行${rows < 8 ? '（▲▼ で送る）' : ''}${menuHitsHeader ? '（メニューが作品名に重なる！）' : ''}`);
  const show = mode !== 'none';
  const cardX = cx, cardTop = cy, CardW_ = cw, CardH_ = ch;
  cells += `<figure><div class="scr" style="width:${w}px;height:${h}px">
    <div class="hdr" style="height:${h * 0.34}px"><b>SKYWARD RUINS</b><i>空の遺跡</i></div>
    <div class="note" style="top:${h * 0.34 * 0.8}px;height:${h * 0.34 * 0.2}px">このゲームは Claude Code のクラウドセッションで制作しました。</div>
    <div class="menu" style="left:${(w - menuW) / 2}px;width:${menuW}px;top:${menuTop}px;height:${menuH}px">${rows < 8 ? '<div class="arw">▼</div>' : ''}${Array.from({ length: rows }, (_, k) => `<div class="row">メニュー ${k + 1}</div>`).join('')}</div>
    ${show ? `<div class="card ${mode}" style="left:${cardX}px;top:${cardTop}px;width:${CardW_}px;height:${CardH_}px">
      <img src="${data(c.sprite + '_0.png')}"><div class="tx"><div class="nm">${c.name}</div><div class="rl">${c.role}</div>${mode === 'side' ? '' : `<div class="lr">${c.lore}</div>`}</div></div>` : ''}
  </div><figcaption>${label}：${name}</figcaption></figure>`;
});
const html = `<meta charset="utf-8"><style>
body{margin:0;padding:16px;background:#222;font-family:"Noto Sans CJK JP",sans-serif;display:flex;flex-wrap:wrap;gap:16px;align-items:flex-start}
figure{margin:0;color:#ddd;font-size:22px;zoom:.5} .scr{position:relative;background:linear-gradient(#5d8fb8,#3e6a4a);overflow:hidden}
.hdr{position:absolute;top:0;left:0;right:0;display:flex;flex-direction:column;align-items:center;justify-content:flex-start;padding-top:2%;color:#f2f5ff}
.note{position:absolute;left:3%;right:3%;background:rgba(0,0,0,.62);color:#fff;font-size:22px;display:flex;align-items:center;justify-content:center;text-align:center}
.hdr b{font-size:72px} .hdr i{font-size:24px;color:#ffd040;font-style:normal}
.menu{position:absolute;background:rgba(10,16,30,.8);padding:20px 20px;box-sizing:border-box} .arw{height:40px;margin-top:-10px;color:#ffd040;font-size:40px;text-align:center;line-height:40px}
.row{height:${RowH}px;margin-bottom:8px;background:rgba(255,255,255,.12);color:#fff;font-size:28px;display:flex;align-items:center;padding-left:16px}
.card{position:absolute;background:rgba(8,15,30,.72);box-sizing:border-box;text-align:center;color:#eef}
.card{overflow:hidden} .card img{width:96px;height:96px;object-fit:contain;image-rendering:pixelated;margin-top:12px}
.card.side img{width:88px;height:88px} .card.strip{display:flex;text-align:left;align-items:center;gap:14px;padding:0 12px 0 14px}
.card.strip img{margin:0;flex:none} .card.strip .tx{display:grid;grid-template-columns:1fr 1fr;align-self:stretch;padding-top:10px}
.card.strip .lr{grid-column:1/3;padding:4px 0}
.nm{font-size:28px;color:#ffd040;margin-top:2px} .rl{font-size:18px;color:#9ab} .lr{font-size:19px;text-align:left;padding:6px 16px;line-height:1.05}
</style>${cells}`;
const out = path.join(here, 'preview');
const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1500, height: 900 } });
await p.setContent(html); await p.screenshot({ path: path.join(out, 'title-card.png'), fullPage: true }); await b.close();
console.log(report.join('\n'));
