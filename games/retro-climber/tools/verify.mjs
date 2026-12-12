// 鉄骨レスキュー — まとめて点検（リポジトリのルートで実行）: 静的点検 → ビルド → 撮影（全シーン）→ 音の測定 → 足滑りの測定 → テスト。
// どれかで例外・失敗があれば終了コード 1。自走の毎回の確認と、公開前の最終確認に使う。
//   node games/retro-climber/tools/verify.mjs [--quick]   （--quick は撮影を主要 5 シーンに絞る）
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const game = join(dirname(fileURLToPath(import.meta.url)), '..'), root = join(game, '..', '..');
const quick = process.argv.includes('--quick');
const run = (label, cmd, args, opts = {}) => {
  const t = Date.now(); process.stdout.write(`▶ ${label} … `);
  try { execFileSync(cmd, args, { stdio: 'pipe', timeout: 2400000 /* 全シーンの撮影は 15 分ほどかかる（SwiftShader） */, ...opts }); console.log(`OK（${((Date.now() - t) / 1000).toFixed(0)} 秒）`); return true; }
  catch (e) { console.log('失敗'); console.log(String(e.stdout || '').slice(-2000), String(e.stderr || '').slice(-2000)); return false; }
};
const node = process.execPath;
let ok = true;
ok = run('静的点検', node, [join(game, 'tools/check.js')]) && ok;
ok = run('ビルド', node, [join(root, 'tools/build-game.js')], { cwd: root, env: { ...process.env, GAME: 'retro-climber', VARIANT: 'all' } }) && ok;
const scenes = quick ? ['title', 'stage1', 'stage2', 'stage3', 'stage4', 'stage5'] : [];
ok = run(`撮影（${quick ? scenes.join(' ') : '全シーン'}）`, node, [join(game, 'tools/shoot.mjs'), ...scenes], { cwd: root }) && ok;
ok = run('音の測定', node, [join(game, 'tools/sound-levels.mjs')], { cwd: root }) && ok;
ok = run('最初の操作で音が出るか（自動再生の制限を再現）', node, [join(game, 'tools/audio-unlock.mjs')], { cwd: root }) && ok;
ok = run('操作の数値（キーの遅れ・タッチのボタンの大きさ）', node, [join(game, 'tools/input-check.mjs')], { cwd: root }) && ok;
ok = run('画面の点検（全画面 × PC 横・iPhone 縦横: はみ出し・文字 12px・黒い帯・HUD の重なり・選んだ行が見えるか）', node, [join(game, 'tools/ui-audit.mjs')], { cwd: root }) && ok;
// 自動プレイがまれにはしごの昇り降りを繰り返して時間切れになる（12/12 その78。bot の腕の問題で調査中）ので、エンディングに着かなければ 1 回だけやり直す。例外・表の食い違いはやり直しても残る
ok = (run('通しプレイ（危険を動かしたまま自動プレイで第1〜5面・エンディング・結果。例外 0・結果の表の合計＝総得点）', node, [join(game, 'tools/playthrough.mjs')], { cwd: root }) || run('通しプレイ（やり直し）', node, [join(game, 'tools/playthrough.mjs')], { cwd: root })) && ok;
ok = run('VR（エミュレーター IWER・Quest 3）: 入場・移動・ジャンプ・ポーズ・エンディング', node, [join(game, 'tools/vr-check.mjs')], { cwd: root }) && ok;
ok = run('足滑りの測定', node, [join(game, 'tools/walk-check.mjs')], { cwd: root }) && ok;
ok = run('動きの測定（足滑り・腕と脚・向き変え・姿勢の飛び・放物線・まばたき・足音）', node, [join(game, 'tools/motion-check.mjs')], { cwd: root }) && ok;
ok = run('テスト', node, ['--test', ...['core', 'save-input', 'audio', 'shots'].map((n) => join(game, 'tests', `${n}.test.js`))], { cwd: game }) && ok;
const shots = JSON.parse(readFileSync(join(game, 'progress/shots/shots.json'), 'utf8'));
const bad = Object.entries(shots).filter(([, v]) => (v.errors && v.errors.length) || v.overlay);
if (bad.length) { ok = false; console.log('撮影で例外:', bad.map(([k, v]) => `${k}: ${(v.errors || []).join(' / ')}`).join('\n')); }
const changed = Object.entries(shots).filter(([, v]) => v.bigChange);
if (changed.length) console.log('⚠ 前回から大きく変わったシーン（意図した変更か画像で確認）:', changed.map(([k, v]) => `${k} ${v.diffFromPrev}%`).join('、'));
console.log(ok ? '\n✔ すべて OK' : '\n✘ 失敗あり');
process.exit(ok ? 0 : 1);
