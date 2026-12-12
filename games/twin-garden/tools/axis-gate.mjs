// 観点ごとの 10 点の条件（12/12 の 3 回ルールで立て直し）: 人の確認ではなく、Claude が毎回測れる合格基準をまとめて判定する。
// 使い方（作品フォルダで。先にルートで GAME=twin-garden VARIANT=all node tools/build-game.js）:
//   node tools/axis-gate.mjs <ui|feedback|controls|visual2d|visual3d|character|motion|sound>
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

// 色の見分け: 本体か縁のどちらかで背景（と敵ならキノコの子）から ΔE 12 以上、赤と青は 20 以上（ふつう・1 型・2 型・3 型 × 3 テーマ）
const seenJudge = (d) => { const seen = d.filter((x) => x.seen), rb = d.filter((x) => x.pair === '赤と青'); const worst = seen.reduce((m, x) => (x.minDE < m.minDE ? x : m), { minDE: 999 }); const rbMin = Math.min(...rb.map((x) => x.minDE)); return { pass: seen.length >= 60 && worst.minDE >= 12 && rbMin >= 20, detail: `見分けの最小 ${worst.minDE}（${worst.pair}・${worst.theme}・${worst.sim}）・赤と青 ${rbMin}` }; };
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
  visual2d: [
    audit('色の見分け（2D の画素、色覚 3 型を含む）', 'tools/color-audit.mjs', 'color-audit.json', seenJudge),
    audit('自機が跳ねても・ミスしても画面と HUD の外に出ない（5 つの画面の大きさ）', 'tools/frame-audit.mjs', 'motion/frame-audit.json', (d) => ({ pass: cnt(d.problems) === 0 && d.errs.length === 0 && d.summary.cases >= 50, detail: `${d.summary.cases} 場面・問題 ${cnt(d.problems)}・最小の余り ${d.summary.minMarginPx}px` })),
    audit('キャラクターの大きさの順が 2D・3D で同じ', 'tools/size-audit-2d.mjs', 'motion/sizes-2d.json', (d) => { const r = d.rows.filter((x) => x.ratioToRed2d != null && x.ratioToRed3d != null); const o2 = r.slice().sort((a, b) => a.ratioToRed2d - b.ratioToRed2d).map((x) => x.name).join(), o3 = r.slice().sort((a, b) => a.ratioToRed3d - b.ratioToRed3d).map((x) => x.name).join(); return { pass: o2 === o3, detail: o2 }; }),
    audit('2D の画面の文字（85 場面）', 'tools/ui-audit.mjs', 'ui-audit.json', (d) => ({ pass: issuesOf(d) === 0, detail: `${d.length} 場面・問題 ${issuesOf(d)}` })),
    tests(['frame', 'compat', 'title-face']),
  ],
  visual3d: [
    audit('色の見分け（3D の画素、色覚 3 型を含む）', 'tools/color-audit-3d.mjs', 'color-audit-3d.json', seenJudge),
    audit('描画の呼び出し 全 12 面で 400／フレーム以下', 'tools/drawcall-audit.mjs', 'drawcall-audit.json', (d) => ({ pass: d.worst <= d.limits.calls && d.errors.length === 0, detail: `最大 ${d.worst}` })),
    audit('遊ぶカメラで表情 8 種が見分けられる（3D）', 'tools/face-audit-3d.mjs', 'face-audit-3d.json', (d) => ({ pass: d.issues.length === 0 && d.errs.length === 0, detail: `問題 ${d.issues.length}` })),
    audit('画面を回しても庭の四隅が画面に収まる', 'tools/rotate-audit.mjs', 'rotate-audit.json', (d) => ({ pass: d.problems === 0, detail: `${d.cases.length} 通り・問題 ${d.problems}` })),
    audit('VR の浮かぶ文字・板が読める大きさ', 'tools/vr-text-audit.mjs', 'vr-text-audit.json', (d) => ({ pass: cnt(d.issues) === 0, detail: `${d.cases} 通り・問題 ${cnt(d.issues)}` })),
    tests(['parts-budget', 'canvas-face']),
  ],
  character: [
    audit('2D: 表情 8 種がスマホ（1 単位 15px）と PC（37px）で見分けられる', 'tools/face-audit.mjs', 'face-audit.json', (d) => ({ pass: d.issues.length === 0 && d.errs.length === 0, detail: `${d.pairs.length} 組・問題 ${d.issues.length}` })),
    audit('3D: 表情 8 種が遊ぶカメラで見分けられる', 'tools/face-audit-3d.mjs', 'face-audit-3d.json', (d) => ({ pass: d.issues.length === 0 && d.errs.length === 0, detail: `問題 ${d.issues.length}` })),
    tests(['title-face', 'canvas-face', 'new-best', 'mouth', 'blink', 'idle', 'fright', 'gaze', 'hop', 'persona']),
  ],
  motion: [
    audit('2D: CPU 1・4・8 倍遅くしても速さ・揺れ・傾きの時間が同じ（差 50ms 以内）', 'tools/lowspec-audit.mjs', 'lowspec-audit.json', (d) => { const r = d.runs, base = r[0]; const ok = r.every((x) => x.errors.length === 0 && x.wobbleSettleMs != null && x.leanSettleMs != null && Math.abs(x.speedUnitsPerSec - base.speedUnitsPerSec) < 0.05 && Math.abs(x.wobbleSettleMs - base.wobbleSettleMs) <= 50 && Math.abs(x.leanSettleMs - base.leanSettleMs) <= 50); return { pass: ok, detail: r.map((x) => `${x.cpuSlowdown}倍 ${x.fps}fps 揺れ ${x.wobbleSettleMs}ms 傾き ${x.leanSettleMs}ms`).join('・') }; }),
    audit('3D: CPU 1・4 倍でも前傾が同じ（差 0.02rad 以内）・静まる', 'tools/lowspec-audit-3d.mjs', 'lowspec-audit-3d.json', (d) => { const r = d.runs; const ok = r.every((x) => Math.abs(x.leanMoving - r[0].leanMoving) <= 0.02 && x.settleMs < 1500); return { pass: ok, detail: r.map((x) => `${x.cpuSlowdown}倍 前傾 ${x.leanMoving}・静まる ${x.settleMs}ms`).join('・') }; }),
    audit('跳ね・ミスで画面の外に出ない', 'tools/frame-audit.mjs', 'motion/frame-audit.json', (d) => ({ pass: cnt(d.problems) === 0 && d.summary.cases >= 50, detail: `${d.summary.cases} 場面・問題 ${cnt(d.problems)}` })),
    tests(['continuity', 'turn', 'wobble', 'gait', 'hop', 'hurt', 'bump', 'idle', 'react', 'persona', 'gaze', 'mouth', 'crowd', 'fright', 'audio-events', 'feedback']),
  ],
  // 音: 耳の代わりに数で測る（聞こえ方は weekend）。メニューの音は曲より小さくてよいので基準を分ける
  sound: [
    audit('曲と効果音に音割れ 0・繰り返す曲の大きさの差 1dB 以内', 'tools/audio-measure.mjs', 'audio-levels.json', (d) => { const loops = Object.values(d.songs).filter((v) => v.loop).map((v) => v.trimmed.rmsDb); const clip = Object.values(d.songs).reduce((s, v) => s + v.trimmed.clip, 0) + Object.values(d.sfx).reduce((s, v) => s + v.clip, 0); const spread = Math.max(...loops) - Math.min(...loops); return { pass: clip === 0 && spread <= 1, detail: `音割れ ${clip}・曲の大きさの差 ${spread.toFixed(2)}dB` }; }),
    audit('繰り返す曲のつなぎ目の無音 50ms 以内・ゲームの合図が曲に 6dB 以上埋もれない（メニューの音は 12dB）', 'tools/audio-analyze.mjs', 'audio-analysis.json', (d) => { const MENU = ['move', 'ok', 'empty', 'back', 'edge']; const seam = Math.max(...Object.values(d.songs).filter((v) => v.loop).map((v) => v.seamGapMs)); const bad = Object.entries(d.sfx).filter(([k, v]) => v.withDuckDb < (MENU.includes(k) ? -12 : -6)).map(([k, v]) => `${k} ${v.withDuckDb}`); const worst = Object.entries(d.sfx).filter(([k]) => !MENU.includes(k)).sort((a, b) => a[1].withDuckDb - b[1].withDuckDb)[0]; return { pass: seam <= 50 && bad.length === 0, detail: `つなぎ目 最大 ${seam}ms・合図のいちばん小さい ${worst[0]} ${worst[1].withDuckDb}dB` + (bad.length ? `・不足 ${bad.join('、')}` : '') }; }, 15),
    audit('効果音が曲の調からはずれない（keyClash 0）・旋律との重なり 0.17 以下・同時に鳴る効果音どうしがぶつからない', 'tools/pitch-overlap.mjs', 'pitch-overlap.json', (d) => { const v = Object.values(d.sfx); const kc = v.filter((x) => x.keyClash > 0).length, mx = Math.max(...v.map((x) => x.max)); return { pass: kc === 0 && mx <= 0.17 && d.comboClashes === 0, detail: `調からはずれる効果音 ${kc}・重なり最大 ${mx}・同時のぶつかり ${d.comboClashes}` }; }),
    tests(['audio', 'audio-events', 'miss-song', 'song-handoff', 'song-resume', 'volume-start', 'pageshow', 'new-best', 'compat']),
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
