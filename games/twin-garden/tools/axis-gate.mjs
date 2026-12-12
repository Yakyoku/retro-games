// 観点ごとの 10 点の条件（12/12 の 3 回ルールで立て直し）: 人の確認ではなく、Claude が毎回測れる合格基準をまとめて判定する。
// 使い方（作品フォルダで。先にルートで GAME=twin-garden VARIANT=all node tools/build-game.js）:
//   node tools/axis-gate.mjs <ui|feedback|controls>
// 結果 docs/<観点>-gate.json。どれか 1 つでも不合格なら終了コード 1。
// 安定性は tools/stability-gate.mjs、遊びの核は tools/core-gate.mjs、ステージは tools/stages-gate.mjs。
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = join(dirname(fileURLToPath(import.meta.url)), '..');
const axis = process.argv[2];
const start = Date.now();

// 試験ファイルを走らせる（合格なら true）
const tests = (files) => ({ name: `試験 ${files.join('・')}`, run: () => { try { execFileSync(process.execPath, ['--test', ...files.map((f) => `tests/${f}.test.js`)], { cwd: here, timeout: 600000, stdio: 'ignore' }); return { pass: true, detail: '合格' }; } catch { return { pass: false, detail: '不合格' }; } } });
// 点検のスクリプトを走らせ、書き出した JSON を judge で判定する（書き出しが今回のものでなければ不合格）
const audit = (name, script, file, judge, min = 12) => ({ name, run: () => {
  try { execFileSync(process.execPath, [script], { cwd: here, timeout: min * 60000, stdio: 'ignore' }); } catch { /* 不合格でも JSON は書くので判定に任せる */ }
  const p = join(here, 'docs', file);
  if (statSync(p).mtimeMs < start - 1000) return { pass: false, detail: '結果が書き出されていない' };
  return judge(JSON.parse(readFileSync(p, 'utf8')));
} });
const issuesOf = (rows) => rows.reduce((s, r) => s + (r.issues ? r.issues.length : 0), 0);
const cnt = (x) => (Array.isArray(x) ? x.length : x);

const AXES = {
  ui: [
    audit('文字の大きさ・はみ出し・重なり・1 字だけの行（5 つの画面の大きさ×メニュー・遊ぶ画面・帯）', 'tools/ui-audit.mjs', 'ui-audit.json', (d) => ({ pass: d.length >= 80 && issuesOf(d) === 0, detail: `${d.length} 場面・問題 ${issuesOf(d)}` })),
    audit('漢字にすべて読みがな（2D・3D の画面と VR の板）', 'tools/ruby-audit.mjs', 'ruby-audit.json', (d) => ({ pass: d.issues === 0 && d.errors.length === 0, detail: `${d.scenes} 場面・問題 ${d.issues}` })),
    audit('文字と背景のコントラスト（WCAG）', 'tools/contrast-audit.mjs', 'contrast-audit.json', (d) => ({ pass: d.length >= 20 && issuesOf(d) === 0, detail: `${d.length} 場面・問題 ${issuesOf(d)}` })),
    audit('読み上げ（役割・名前・選択の位置）', 'tools/a11y-audit.mjs', 'a11y-audit.json', (d) => ({ pass: d.issues === 0 && d.errs.length === 0, detail: `${d.report.length} 場面・問題 ${d.issues}` })),
    audit('VR の板・ポップ・案内の文字が目から 1.0 度以上・板が視野に収まる', 'tools/vr-text-audit.mjs', 'vr-text-audit.json', (d) => ({ pass: d.cases >= 250 && cnt(d.issues) === 0 && d.errs.length === 0, detail: `${d.cases} 通り・問題 ${cnt(d.issues)}` })),
    tests(['text', 'text-constants', 'menu-ruby', 'banner', 'first-time', 'pause-device', 'menu-hint', 'howto-device', 'par', 'practice-desc']),
  ],
  feedback: [
    audit('2D: 共通コアのイベント 21 種すべてに画面の反応（盤の 0.15% 以上・雑音の 4 倍）', 'tools/feedback-audit.mjs', 'feedback-audit.json', (d) => ({ pass: d.cases.length >= 21 && d.issues === 0 && d.errors.length === 0, detail: `${d.cases.length} 種・問題 ${d.issues}` })),
    audit('3D: 同じ 21 種すべてに画面の反応（0.15% 以上・雑音の 3 倍）', 'tools/feedback-audit-3d.mjs', 'feedback-audit-3d.json', (d) => ({ pass: d.cases.length >= 21 && d.issues === 0 && d.errors.length === 0, detail: `${d.cases.length} 種・問題 ${d.issues}` }), 20),
    tests(['feedback', 'audio-events', 'haptics', 'new-best', 'hop', 'hurt']),
  ],
  controls: [
    audit('指: 左右の指で赤・青が別々に動く・離すと止まる・一時停止のボタン（3 つの画面）', 'tools/touch-audit.mjs', 'touch-audit.json', (d) => ({ pass: d.cases.length >= 3 && d.issues === 0, detail: `${d.cases.length} 画面・問題 ${d.issues}` })),
    audit('画面を回しても盤・HUD・指の割り当てが合う（2D・3D）', 'tools/rotate-audit.mjs', 'rotate-audit.json', (d) => ({ pass: d.cases.length >= 6 && d.problems === 0, detail: `${d.cases.length} 通り・問題 ${d.problems}` })),
    audit('メニューの全項目を指で押した後・戻った後の食い違い 0', 'tools/menu-flow-audit.mjs', 'menu-flow-audit.json', (d) => ({ pass: d.problems === 0, detail: `問題 ${d.problems}` })),
    audit('VR のメニューの行・送りの帯が 2.0 度以上（レーザーで狙える）', 'tools/vr-text-audit.mjs', 'vr-text-audit.json', (d) => ({ pass: cnt(d.issues) === 0, detail: `${d.cases} 通り・問題 ${cnt(d.issues)}` })),
    tests(['core', 'key-capture', 'key-name', 'key-help', 'keys-sub', 'pad-disconnect', 'slider-edge', 'haptics', 'turn', 'menu-refresh']),
  ],
};

if (!AXES[axis]) { console.error('観点: ' + Object.keys(AXES).join('|')); process.exit(2); }
const results = AXES[axis].map((g) => {
  let r; try { r = g.run(); } catch (e) { r = { pass: false, detail: String(e.message).slice(0, 200) }; }
  console.log(`${r.pass ? '合格' : '不合格'}  ${g.name}  ${r.detail}`);
  return { name: g.name, ...r };
});
const pass = results.every((r) => r.pass);
writeFileSync(join(here, `docs/${axis}-gate.json`), JSON.stringify({ at: new Date().toISOString(), axis, pass, results }, null, 1) + '\n');
console.log(pass ? 'ゲート合格' : 'ゲート不合格');
process.exit(pass ? 0 : 1);
