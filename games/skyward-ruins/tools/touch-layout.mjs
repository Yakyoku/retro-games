// タッチ操作のボタン配置を、代表的なスマホ・タブレットの画面で計算して確かめる（Unity の TouchLayout と Hud.Layout と同じ式）。
// ・ボタンがゲーム画面（224×288）にどれだけ重なるか、特に自機がいる下の帯（下から 30%）を指で隠さないか
// ・対空と爆弾のボタンの当たり範囲どうしが重ならないか／画面の安全領域（ノッチ・ホームバー）の中にあるか
// 使い方: node tools/touch-layout.mjs [old]   （old で変更前の式）
const OLD = process.argv[2] === 'old';
const devices = [
  // 名前, CSS ピクセルの幅・高さ, 安全領域の上・下・左・右
  // 最後は端末の画素比（テンプレートが最大 2 に抑える）。Unity は画素で計算するので、ボタンの上下限は画素比を掛けて CSS ピクセルに揃える
  ['iPhone SE 縦', 375, 667, 20, 0, 0, 0, 2], ['iPhone 15 縦', 393, 852, 59, 34, 0, 0, 2], ['Pixel 8 縦', 412, 915, 24, 16, 0, 0, 2],
  ['iPhone 15 横', 852, 393, 0, 21, 59, 59, 2], ['Pixel 8 横', 915, 412, 0, 16, 24, 0, 2], ['iPad 縦', 820, 1180, 24, 20, 0, 0, 2], ['iPad 横', 1180, 820, 24, 20, 0, 0, 2],
  ['PC タッチ 横', 1366, 768, 0, 0, 0, 0, 1],
  // 背の低い横画面（Safari のツールバーが出ている横持ちなど）。ボタン半径の下限 56 が効き、一時停止と対空ボタンが近づく
  ['iPhone SE 横', 667, 375, 0, 0, 0, 0, 2], ['Safari 横 低', 844, 320, 0, 21, 47, 47, 3],
];
const aspect = 224 / 288;
let bad = 0;
for (const [name, W, H, st, sb, sl, sr, dpr] of devices) {
  // Unity の座標は左下原点
  const safe = { xMin: sl, yMin: sb, w: W - sl - sr, h: H - st - sb }; safe.xMax = safe.xMin + safe.w; safe.yMax = safe.yMin + safe.h;
  // 旧式（12/10 まで）は上下限が画素のままで、画素比 2 では CSS で 28〜75 になっていた
  const k = OLD ? 1 : dpr, U = Math.min(Math.max(Math.min(safe.w, safe.h) * dpr / 6.5, 56 * k), 150 * k) / dpr, R = U * 0.95, hitR = R * 1.15;
  const air = [safe.xMax - U * 1.25, safe.yMin + U * 2.75], gnd = [safe.xMax - U * 2.65, safe.yMin + U * 1.35];
  const portrait = safe.w < safe.h;
  let reserve = portrait ? (OLD ? safe.h * 0.22 : Math.max(safe.h * 0.22, air[1] + R + 8 - safe.yMin)) : 0;
  // 12/11：一時停止のボタン（対空の 1.62U 上）が入るよう帯を高くする。ゲーム画面が縮まない時だけ（Hud.Layout2D と同じ）
  if (portrait && !OLD) { const pTop = air[1] + U * 1.62 + U * 0.42 + 8 - safe.yMin; if (pTop > reserve && safe.h - pTop >= Math.min(safe.w / aspect, safe.h - reserve)) reserve = pTop; }
  let gh = safe.h - reserve, gw = gh * aspect; if (gw > safe.w) { gw = safe.w; gh = gw / aspect; }
  let gx0 = safe.xMin + safe.w / 2 - gw / 2; const gy0 = safe.yMin + reserve + (safe.h - reserve) / 2 - gh / 2;
  // 横持ちでは、ゲーム画面の右端がボタン（左端の爆弾ボタン）にかかるなら左へ寄せ、それでもかかるなら縮める
  if (!portrait && !OLD) { const right = gnd[0] - R - 8; if (gx0 + gw > right) { gx0 = Math.max(safe.xMin, right - gw); if (gx0 + gw > right) { gw = right - gx0; gh = gw / aspect; } } }
  // 円と長方形の重なり（面積をグリッドで数える）
  const cover = (c, r, x0, y0, x1, y1) => { let n = 0, m = 0; for (let y = y0; y < y1; y += 2) for (let x = x0; x < x1; x += 2) { m++; if ((x - c[0]) ** 2 + (y - c[1]) ** 2 < r * r) n++; } return m ? n / m : 0; };
  const shipBand = [gx0, gy0, gx0 + gw, gy0 + gh * 0.30];
  const covShip = Math.max(cover(air, R, ...shipBand), cover(gnd, R, ...shipBand));
  const covGame = cover(air, R, gx0, gy0, gx0 + gw, gy0 + gh) + cover(gnd, R, gx0, gy0, gx0 + gw, gy0 + gh);
  const between = Math.hypot(air[0] - gnd[0], air[1] - gnd[1]);
  const hitOverlap = between < hitR * 2;
  const inSafe = [air, gnd].every(c => c[0] + R <= safe.xMax && c[1] - R >= safe.yMin);
  const scale = gh / 288;
  // 一時停止のボタン（TouchLayout.PauseButton）：対空・爆弾の当たり範囲と重ならない／安全領域の中／HUD の上段（ゲーム画面の上から 64 単位、AREA と名前）にかからない
  // 12/11：2D の縦持ちでは、対空のすぐ上（1.62U）がゲーム画面より下に収まるならそこへ（右上だとゲーム画面にかかり、上から来る敵と AREA 名を隠した）
  const pr = U * 0.42, phit = U * 0.65, s600 = Math.min(W / 600, H / 600), low = air[1] + U * 1.62;
  const P = !OLD && portrait && low + pr + 4 <= gy0 ? [safe.xMax - U * 0.6, low] : [safe.xMax - U * 0.6, Math.max(safe.yMax - U * 2.1, low)];
  const pauseOnGame = P[0] + pr > gx0 && P[0] - pr < gx0 + gw && P[1] + pr > gy0 && P[1] - pr < gy0 + gh;
  const pauseClear = Math.hypot(P[0] - air[0], P[1] - air[1]) > phit + hitR && Math.hypot(P[0] - gnd[0], P[1] - gnd[1]) > phit + hitR;
  const pauseSafe = P[0] + pr <= safe.xMax && P[1] + pr <= safe.yMax;
  const pauseHud = P[0] - pr > gx0 + gw || P[1] + pr <= gy0 + gh - 64 * s600;
  // 倍率は 1.2 以上。ただし画面の高さそのものが足りない端末（Safari 横 低：安全領域 299px）は入るだけの 95% 以上
  const ok = covShip < 0.02 && inSafe && scale >= Math.min(1.2, safe.h / 288 * 0.95) && (OLD || (pauseClear && pauseSafe && pauseHud));
  if (!ok) bad++;
  console.log(`${ok ? 'OK ' : 'NG '} ${name.padEnd(12)} ボタン半径 ${R.toFixed(0)}px  画面の倍率 ${scale.toFixed(2)}  自機の帯を隠す ${(covShip * 100).toFixed(1)}%  画面に重なる ${(covGame * 100).toFixed(1)}%  当たり範囲の重なり ${hitOverlap ? 'あり（近い方を採用）' : 'なし'}  安全領域内 ${inSafe ? 'はい' : 'いいえ'}  一時停止 ${OLD ? '-' : (pauseClear ? '' : 'ボタンと重なる ') + (pauseSafe ? '' : '安全領域の外 ') + (pauseHud ? '' : 'HUD 上段にかかる ') || 'OK'}${OLD ? '' : pauseOnGame ? '（ゲーム画面の上）' : '（ゲーム画面の外）'}`);
}
console.log(bad ? `NG ${bad} 件` : 'すべて OK'); process.exit(bad ? 1 : 0);
