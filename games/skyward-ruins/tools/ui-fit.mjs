// Unity の画面 UI（CanvasScaler: ScaleWithScreenSize・Expand）の文字が各端末で何 CSS ピクセルになるか、
// 設定メニュー（最大 17 行）が画面に収まるかを計算する。「タイトルから」はタイトルで開いた設定（上端を吊るす。横長の 2 段組は 0.985〜0.07、
// ほかは 0.645〜0.07 の間）で 1 度に見える行数。送りが要り、CSS で 44px 以上を保てる画面では行 48・間 6 に詰める（MenuView と同じ式）。使い方: node tools/ui-fit.mjs [基準解像度]
const REF = +(process.argv[2] || 600);
const devices = [['iPhone SE 縦', 375, 667], ['iPad 横', 1180, 820], ['PC 4:3', 1024, 768], ['iPhone 15 縦', 393, 852], ['Pixel 8 縦', 412, 915], ['iPhone 15 横', 852, 393], ['iPad 縦', 820, 1180], ['PC 1280×800', 1280, 800], ['PC 1920×1080', 1920, 1080]];
const SMALLEST = 18, ROW = 28, RowH = 56, RowHCompact = 48, MenuW = 700, Width = 660, settingsRows = 17, headH = 70, footH = 20;
let bad = 0;
for (const [n, w, h] of devices) {
  const cssPerUnit = Math.min(w, h) / REF;                       // Expand：短い辺が REF 単位になる
  const cw = w / cssPerUnit, ch = h / cssPerUnit;               // キャンバスの大きさ（単位）
  const maxRows = Math.max(3, Math.floor((ch - 24 - headH - footH) / (RowH + 8)));
  const shown = Math.min(settingsRows, maxRows), menuH = headH + shown * (RowH + 8) + footH;
  const fit = (avail, rh, gap) => Math.max(3, Math.floor((avail - 24 - headH - footH) / (rh + gap)));
  const wideMW = Math.min(MenuW, Math.max(584, cw - 24 - 352)), wide = cw >= ch * 1.45 && cw - wideMW - 24 >= 330, availT = ch * ((wide ? 0.985 : cw >= ch * 1.05 ? 0.725 : 0.645) - 0.07);
  const oldT = Math.min(settingsRows, fit(availT, RowH, 8));
  let newT = oldT; if (settingsRows > oldT && RowHCompact * cssPerUnit >= 44) newT = Math.min(settingsRows, Math.max(oldT, fit(availT, RowHCompact, 6)));
  const k = 1, menuW = Math.min(Width + 40, cw - 16);   // 幅だけ画面に合わせ、文字は縮めない
  const small = SMALLEST * cssPerUnit, row = ROW * cssPerUnit * k, tap = RowH * cssPerUnit * k;
  const ok = small >= 11 && row >= 14 && tap >= 32 && menuH <= ch && menuW >= 480;
  if (!ok) bad++;
  console.log(`${ok ? 'OK' : 'NG'} ${n.padEnd(13)} 最小の文字 ${small.toFixed(1)}px  メニューの文字 ${row.toFixed(1)}px  行の高さ ${tap.toFixed(0)}px  設定 ${shown}/${settingsRows} 行表示  タイトルから ${oldT}→${newT} 行  メニュー幅 ${menuW.toFixed(0)}/${Width + 40}`);
}
console.log(`基準 ${REF}: ` + (bad ? `NG ${bad} 件` : 'すべて OK')); process.exit(bad ? 1 : 0);
