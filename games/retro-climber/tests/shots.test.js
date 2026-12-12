// 鉄骨レスキュー — 採点用の撮影（tools/shoot.mjs）の記録: すべてのシーンで、ページの例外・画面のエラー表示が 0 件
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('撮影したすべてのシーンで例外・エラー表示が 0 件、想定の画面にいる', () => {
  const shots = JSON.parse(readFileSync(new URL('../progress/shots/shots.json', import.meta.url), 'utf8'));
  const names = Object.keys(shots);
  assert.ok(names.length >= 15, `シーンが少ない: ${names.length}`);
  for (const [k, v] of Object.entries(shots)) {
    assert.deepEqual(v.errors || [], [], `${k} で例外`);
    assert.equal(v.overlay || 0, 0, `${k} でエラー表示`);
    assert.ok(['title', 'play', 'panel'].includes(v.screen), `${k}: 画面 ${v.screen}`);
  }
});

test('VR（Quest 3 想定）の 1 フレームの負荷が上限以内: 描画 220 回・三角形 20 万（両目ぶん、progress/vr-perf.json）', () => {
  const { stages } = JSON.parse(readFileSync(new URL('../progress/vr-perf.json', import.meta.url), 'utf8'));
  assert.equal(Object.keys(stages).length, 4);
  for (const [k, v] of Object.entries(stages)) { assert.ok(v.calls <= 220, `${k}: 描画 ${v.calls}`); assert.ok(v.tris <= 200000, `${k}: 三角形 ${v.tris}`); }
});

test('撮影の見た目の指紋: 同じ場面の撮り直しは小さな差、絵が壊れた（真っ黒）・別の場面は大きな差として検出できる', () => {
  const shots = JSON.parse(readFileSync(new URL('../progress/shots/shots.json', import.meta.url), 'utf8'));
  const d = (a, b) => Math.round(a.filter((v, i) => Math.abs(v - b[i]) >= 40).length / a.length * 100);
  const t = shots.title.sig, s1 = shots.stage1.sig;
  assert.ok(t && t.length === 576 && s1 && s1.length === 576, '指紋がある');
  assert.ok(d(t, t.map(() => 0)) > 25, `真っ黒との差 ${d(t, t.map(() => 0))}%`);
  assert.ok(d(t, s1) > 25, `タイトルと第1面の差 ${d(t, s1)}%`);
  assert.equal(shots.stage1.diffFromPrev, 0, '撮り直しで差 0%');
  for (const [k, v] of Object.entries(shots)) if (v.diffFromPrev != null) assert.equal(v.bigChange, v.diffFromPrev > 25, k);
});

test('VR の自動確認（tools/vr-check.mjs の記録）: エミュレーターで入場から結果まで全段 OK・例外 0 件、エンディングで 3 人が立体で見える', () => {
  const r = JSON.parse(readFileSync(new URL('../progress/vr-check.json', import.meta.url), 'utf8'));
  assert.equal(r.ok, true); assert.deepEqual(r.errors, []);
  assert.ok(Object.keys(r.steps).length >= 6);
  for (const [k, v] of Object.entries(r.steps)) assert.ok(v.ok, k);
});

test('HUD と人物の重なり: 主人公は HUD に 0%、ゴンザ・ミナは 30% 以上隠れるなら端の印が出ている（progress/shots/shots.json の hud）', () => {
  const shots = JSON.parse(readFileSync(new URL('../progress/shots/shots.json', import.meta.url), 'utf8'));
  const measured = Object.entries(shots).filter(([, v]) => v.hud);
  assert.ok(measured.length >= 4, `測った場面が少ない: ${measured.length}`);
  for (const [k, v] of measured) {
    assert.equal(v.hud.hero, 0, `${k}: 主人公が HUD に ${v.hud.hero}% 隠れる`);
    if (v.hud.boss != null && v.hud.boss >= 30) assert.ok(v.hud.bossMark, `${k}: ゴンザが HUD に ${v.hud.boss}% 隠れるのに印がない`);
    if (v.hud.cap != null && v.hud.cap >= 30) assert.ok(v.hud.capMark, `${k}: ミナが HUD に ${v.hud.cap}% 隠れるのに印がない`);
  }
});

test('「動き」の 32 項目: 進捗ページに全項目（点数か対象外）と根拠があり、根拠の測定（progress/motion-check.json）がある', () => {
  const p = JSON.parse(readFileSync(new URL('../progress/progress.json', import.meta.url), 'utf8'));
  const m = JSON.parse(readFileSync(new URL('../progress/motion-check.json', import.meta.url), 'utf8'));
  assert.equal(p.motion.items.length, 32);
  for (const it of p.motion.items) { assert.ok(it.score === null || (it.score >= 0 && it.score <= 10), `${it.no}`); assert.ok(it.evidence.length > 10, `${it.no} の根拠`); }
  const sc = p.motion.items.filter((i) => i.score != null).map((i) => i.score);
  assert.equal(p.items.find((i) => i.id === 'motion').score, Math.floor(sc.reduce((a, b) => a + b, 0) / sc.length), '観点の点数は項目の平均（切り捨て）');
  assert.ok(m.walk60 && m.turn && m.transitions && m.jump && m.idle, '測定の記録');
});

test('画面の点検（tools/ui-audit.mjs の記録）: 全画面 × PC 横・iPhone 縦横ではみ出し・12px 未満の文字・黒い帯・HUD の重なりがない', () => {
  const r = JSON.parse(readFileSync(new URL('../progress/ui-audit.json', import.meta.url), 'utf8'));
  assert.ok(r.cases.length >= 24, `点検の組 ${r.cases.length}`);
  for (const c of r.cases) assert.deepEqual(c.issues, [], `${c.view} ${c.screen}`);
  assert.equal(r.ok, true);
});

test('通しプレイ（tools/playthrough.mjs の記録）: 危険を動かしたまま第1〜5面を通り、エンディング・結果まで例外 0、結果の表 5 行の合計が総得点', () => {
  const r = JSON.parse(readFileSync(new URL('../progress/playthrough.json', import.meta.url), 'utf8'));
  assert.equal(r.ended, true); assert.deepEqual(r.errors, []); assert.deepEqual(r.issues, []);
  assert.equal(Object.keys(r.stages).length, 5);
  assert.equal(r.result.rows.length, 5);
  assert.equal(r.result.rows.reduce((a, q) => a + q.score, 0), r.result.score);
});
