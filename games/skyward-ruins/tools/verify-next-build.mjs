// 次の Unity ビルドが出来たら 1 回で、ビルド待ちの直しを実画面で確かめる（12/10〜12/11 に直した分）。
// 使い方: node tools/verify-next-build.mjs <dist> <出力フォルダ>
// 中で tools/webgl-record.mjs を場面ごとに呼び、画像から判定できるものは自動で 合格/不合格 を出す。
// 自動判定：①2D の一時停止のメニューがゲーム画面の上に見える ②右上の一時停止のボタンで止まる ③マウスで自機がカーソルの方へ動く
// 目で見るもの（画像を保存）：操作練習の文・コックピット視点・3D の一時停止の見出し
import { spawnSync } from 'node:child_process';
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url));
const [dist, out] = process.argv.slice(2);
if (!dist || !out) { console.log('使い方: node tools/verify-next-build.mjs <dist> <出力フォルダ>'); process.exit(2); }
mkdirSync(out, { recursive: true });

function rec(name, menu, { sec = 1, idle = true, wait = 1500, post = '' } = {}) {
  const dir = join(out, name);
  const r = spawnSync('node', [join(here, 'webgl-record.mjs'), dist, dir], { env: { ...process.env, MENU: menu, SEC: String(sec), IDLE: idle ? '1' : '', WAIT: String(wait), POST: post }, encoding: 'utf8', timeout: 600000 });
  const last = (r.stdout || '').trim().split('\n').pop();
  try { return { dir, ...JSON.parse(last) }; } catch { return { dir, error: (r.stderr || '').slice(-400) }; }
}
// 画像の判定は Python（PIL）で：ゲーム画面の中央の帯にメニューの選択行の黄色があるか・自機（白い画素の塊）の横位置
function py(code, ...args) { const r = spawnSync('python3', ['-c', code, ...args], { encoding: 'utf8' }); return (r.stdout || r.stderr).trim(); }
// 文字のコントラスト（tools/text-contrast.py）：[背景の中央での比, 明るい所での比]
const contrast = (f, rect, color) => { const r = spawnSync('python3', [join(dirname(fileURLToPath(import.meta.url)), 'text-contrast.py'), f, '960x600', rect, color], { encoding: 'utf8' }); const m = (r.stdout || '').match(/中央で ([0-9.]+):1.*明るい所で ([0-9.]+):1/); return m ? [+m[1], +m[2]] : [0, 0]; };
const yellowInCenter = f => +py(`
import sys
from PIL import Image
im=Image.open(sys.argv[1]).convert('RGB'); w,h=im.size; n=0
for y in range(int(h*0.2),int(h*0.9),2):
  for x in range(int(w*0.36),int(w*0.64),2):
    r,g,b=im.getpixel((x,y))
    if r>190 and 150<g<200 and b<110: n+=1
print(n)`, f);
const shipX = f => +py(`
import sys
from PIL import Image
im=Image.open(sys.argv[1]).convert('RGB'); w,h=im.size; xs=[]
for y in range(int(h*0.45),int(h*0.95),2):
  for x in range(0,w,2):
    r,g,b=im.getpixel((x,y))
    if r>225 and g>225 and b>225: xs.append(x)
print(sum(xs)/len(xs) if len(xs)>20 else -1)`, f);

const res = [];
const check = (name, ok, note) => { res.push({ name, ok, note }); console.log(`${ok === null ? '目視' : ok ? '合格' : '不合格'}  ${name}  ${note}`); };

// ① 2D の一時停止：以前はメニューが 2D のゲーム画面の後ろに隠れ、左右の端しか見えなかった
{ const r = rec('pause2d', 'Shift,Enter,Escape,shot:pause2d', { wait: 3500 }); const n = yellowInCenter(join(r.dir, 'pause2d.png')); check('2D の一時停止メニューが見える', n > 200, `中央の黄色 ${n} 画素（隠れていた旧ビルドは 0）`); }
// ② 一時停止のボタン（960×600 では右上 905,194 付近）。押して一時停止のメニューが出るか
{ const r = rec('pausebtn', 'Shift,Enter,click:905:194,shot:pausebtn', { wait: 3500 }); const n = yellowInCenter(join(r.dir, 'pausebtn.png')); check('一時停止のボタンで止まる', n > 200, `中央の黄色 ${n} 画素`); }
// ③ マウス：遊び始めて左をクリック → カーソルを左右に動かして自機の横位置が付いてくるか
{ const r = rec('mouse', 'Shift,Enter,click:480:450,move:330:460,shot:m-left,move:630:460,shot:m-right', { wait: 2500 }); const a = shipX(join(r.dir, 'm-left.png')), b = shipX(join(r.dir, 'm-right.png'));
  check('マウスで自機がカーソルへ動く', a > 0 && b > 0 && b - a > 60, `左にカーソル→自機 x=${a.toFixed?.(0)}、右に→ x=${b.toFixed?.(0)}`); }
// ④ 設定の ◀：以前は ◀ の幅が 0 で、マウス・タッチでは値を下げられなかった。全体の音量の行の ◀ を押して数字の部分が変わるか
// 960×600 の新しいビルドは 16:10 の 2 段組（12/11）：設定は右の段（x 368〜952、上 9、見出し 70、行 48・間 6）で、1 行目は y 79〜127、◀ は x 約 426、
// 値の文字は x 472〜848。旧ビルド（1 段組・中央、1 行目 y 283〜339・◀ 196）とは位置が違うので、両方を試して変化の大きい方を採る
const sameCrop = (f1, f2, box) => +py(`
import sys
from PIL import Image, ImageChops
a=Image.open(sys.argv[1]).convert('L').crop(tuple(map(int,sys.argv[3].split(',')))); b=Image.open(sys.argv[2]).convert('L').crop(tuple(map(int,sys.argv[3].split(','))))
print(sum(1 for v in ImageChops.difference(a,b).getdata() if v>60))`, f1, f2, box);
{ const r = rec('settings-left', 'Shift,ArrowDown,ArrowDown,ArrowDown,ArrowDown,ArrowDown,Enter,shot:before,click:426:103,shot:after,click:196:311,shot:after-old', { wait: 900 });
  const d = Math.max(sameCrop(join(r.dir, 'before.png'), join(r.dir, 'after.png'), '480,82,840,124'), sameCrop(join(r.dir, 'after.png'), join(r.dir, 'after-old.png'), '250,285,700,340'));
  check('設定の ◀ で値が下がる', d > 30, `全体の音量の文字の変化 ${d} 画素（押せなかった旧ビルドは 0）`); }
// ⑤ 結果の画面：撃つキー（Z）を叩きながらゲームオーバーになっても、GAME OVER のメニューを読めるか。以前は Z が決定も兼ねるため、
// 結果が出て約 0.15 秒で「リトライ」が選ばれ、得点も記録更新も読めなかった（旧ビルドの 3D 録画：結果が写ったのは 2 コマ・0.05 秒の間だけ）
// 結果のメニュー（中央の黄色の選択行が 300 画素超。AREA の知らせの黄色は約 50）が続いた時間の最長を測る。直したビルドは 1.0 秒は操作を受け付けない
{ const r = rec('result3d', 'Shift,ArrowDown,Enter', { sec: 240, idle: false, wait: 1200 });
  const ms = +py(`
import sys, glob
from PIL import Image
fs=sorted(glob.glob(sys.argv[1]+'/[0-9]*_*.png')); best=0; start=None
for f in fs:
  im=Image.open(f).convert('RGB').resize((240,150)); w,h=im.size; c=0
  for y in range(int(h*0.3),int(h*0.9)):
    for x in range(int(w*0.36),int(w*0.64)):
      r,g,b=im.getpixel((x,y))
      if r>190 and 150<g<200 and b<110: c+=1
  t=int(f.rsplit('_',1)[1][:-4])
  if c>300:
    if start is None: start=t
    best=max(best,t-start)
  else: start=None
print(best)`, r.dir);
  check('撃ちながらゲームオーバーでも結果を読める', ms >= 800, `結果のメニューが続いた最長 ${ms}ms（旧ビルドは約 50ms。0 ならゲームオーバーにならなかったので画像で確認）`); }
// ⑥ タブが隠れたら止まる：visibilitychange だけ（blur なし）で隠して戻すと、一時停止のメニューが出ているか（旧ビルドは遊びが続き残機が減った）
{ const r = rec('tab-hidden', 'Shift,ArrowDown,Enter', { sec: 4, idle: true, wait: 900, post: 'hide,wait:2000,show,wait:1500,shot:hidden' }); const n = yellowInCenter(join(r.dir, 'hidden.png'));
  check('タブが隠れたら一時停止する', n > 200, `中央の黄色 ${n} 画素（旧ビルドは 0 に近い）`); }
// 目視：動かずに 0 点でゲームオーバー → 結果に「記録更新！」が出ないこと、タイトルのハイスコアに 0 点の行が無いこと（旧ビルドは「ハイスコア 0 記録更新！」）
{ rec('zero-score', 'Shift,ArrowDown,Enter', { sec: 200, idle: true, wait: 1200, post: 'wait:1500,shot:result,ArrowDown,Enter,wait:3000,ArrowDown,ArrowDown,ArrowDown,ArrowDown,ArrowDown,ArrowDown,Enter,shot:highscore' });
  check('0 点は記録にしない', null, `${join(out, 'zero-score', 'result.png')} に「記録更新！」が無く、highscore.png が「まだ記録がありません」か`); }
// 一時停止中にもう一度 Esc で再開できる（旧ビルドは「戻る＝再開」の直後に同じ Esc で一時停止し直し、メニューが残った）
{ const r = rec('esc-resume', 'Shift,ArrowDown,Enter,Shift,Shift,Escape,shot:paused,Escape,shot:resumed', { wait: 1500 }); const a = yellowInCenter(join(r.dir, 'paused.png')), b = yellowInCenter(join(r.dir, 'resumed.png')); const [sm] = contrast(join(r.dir, 'resumed.png'), '0,0,130,28', '#f2f5fa'); check('3D の SCORE が読める（コントラスト）', sm >= 4.5, `背景の中央で ${sm}:1（旧ビルドは 3.6。影から縁取りへ）`); check('Esc で一時停止を解く', a > 200 && b < 200, `中央の黄色 一時停止 ${a} → 2 回目の Esc の後 ${b} 画素`); }
// 目視：ミュートのまま音のプレビューを開くと、下に「ミュート中のため鳴りません」が出る（旧ビルドは何も鳴らず理由も出なかった）
{ rec('mute-preview', 'Shift,ArrowDown,Enter,Shift,Shift,Escape,ArrowDown,Enter,ArrowDown,ArrowDown,ArrowDown,Enter,ArrowDown,Enter,shot:preview,Escape,ArrowUp,Enter', { wait: 900 }); check('ミュート中の音のプレビュー', null, `${join(out, 'mute-preview', 'preview.png')}：下に黄色で「ミュート中のため鳴りません」`); }
// 目視：16:10 の 2 段組タイトルで副題が切れず 2 行、制作注記も 2 行（旧ビルドは副題が「…シュー」で切れ、注記の 3 行目に「た。」だけ）。0 点の結果に「ハイスコア 0」の行が無いこと（zero-score/result.png）
{ const r = rec('title-1610', 'Shift,shot:title', { wait: 1500 }); const [cm, cw] = contrast(join(r.dir, 'title.png'), '22,133,338,180', '#ffd159'); check('タイトルの副題が読める（コントラスト）', cm >= 4.5 && cw >= 3, `背景の中央で ${cm}:1・明るい所で ${cw}:1（旧ビルドは 2.9・1.9。副題の下に黒 0.72 の帯）`); check('16:10 のタイトルの副題・注記', null, `${join(out, 'title-1610', 'title.png')}：左上の副題が「…縦スクロール・シューティング」まで 2 行で読め、注記が 2 行（tools/preview/ci/title-sub-clipped-run48803104600.png が旧ビルド）`); }
// 目視：キーの再割当。「上」に Z を割り当てた直後に ↓ を押す → 「上 Z」のまま・カーソルが 1 行下がる（旧ビルドは Z が決定も兼ねて割当がやり直しになり「上 ↓」、上下とも ↓ でメニューが動かなくなった）
{ rec('rebind', 'Shift,ArrowDown,ArrowDown,ArrowDown,ArrowDown,ArrowDown,Enter,ArrowUp,ArrowUp,Enter,shot:controls,Enter,z,ArrowDown,shot:after-z,Enter,ArrowUp,shot:after-dup', { wait: 900 }); check('キーの再割当', null, `${join(out, 'rebind')}：after-z で「上 Z」・カーソルが「下」の行／after-dup で「下 ↑」「上 Z」が入れ替わり重なりなし（tools/preview/ci/rebind-confirm-loop-run48433810254.png が旧ビルド）`); }
// 目視：操作練習（文の折り返し・知らせの後に出し直すか）、コックピット視点、3D の一時停止の見出し
{ rec('tutorial', 'Shift,ArrowDown,ArrowDown,ArrowDown,Enter', { sec: 40, idle: false, wait: 900 }); check('操作練習の文', null, `${join(out, 'tutorial')} の連続画像で「X」だけの行が無いこと・AREA の知らせの後に文が戻ること`); }
{ rec('cockpit', 'Shift,ArrowDown,Enter,Escape,ArrowDown,ArrowDown,ArrowRight,Escape', { sec: 15, idle: false, wait: 2500 }); check('コックピット視点', null, `${join(out, 'cockpit')}：自機が画面の幅の約 2 割・下寄りか（tools/preview/cockpit-compare.png の新と比べる）`); }
{ rec('pause3d', 'Shift,ArrowDown,Enter,Escape,shot:pause3d', { wait: 3500 }); check('3D の一時停止の見出し', null, `${join(out, 'pause3d', 'pause3d.png')}：操作説明が「…WASD」「対空 Z・対地 X・一時停止 Esc」の 2 行か`); }
writeFileSync(join(out, 'verify.json'), JSON.stringify(res, null, 1));
const bad = res.filter(r => r.ok === false).length;
console.log(bad ? `不合格 ${bad} 件` : '自動判定はすべて合格（目視の項目は画像を見る）');
