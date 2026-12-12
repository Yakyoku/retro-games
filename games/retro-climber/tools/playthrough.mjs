// 鉄骨レスキュー — 危険ありの通しプレイの確認（2026-12-12 追加）。
// 実際のページ（dist）を headless Chromium で開き、危険を止めずに自動プレイ（bot）で第1面から最上階の救出・エンディング・結果まで通す。
// bot は人より下手で、危険ありでは第1面でミスを繰り返して先へ進めなかった（12/12 の初回: 15 分で 131 回）。そこで危険（樽・ボルト・木箱・ロボ・蒸気）は
// 止めずに動かしたまま、主人公だけを無敵にして通す（全面の描画・当たり・得点の流れを、危険が動いている状態で確かめるため）。確かめること:
//   ① 例外 0 件・エラー表示 0 ② 5 面すべてを通ってエンディングに着く ③ 結果の表が 5 行で、各面の得点の合計＝総得点（画面の数字でも）
//   ④ 各面で ミス・時間切れ・止まり（同じ場所に 20 秒以上）を記録する
// 結果は progress/playthrough.json。問題があれば終了コード 1。
import { readFileSync, existsSync, statSync, writeFileSync } from 'node:fs';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const here = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(here, 'dist');
const require = createRequire(import.meta.url);
const pw = require(existsSync('/opt/node-tools/node_modules/playwright') ? '/opt/node-tools/node_modules/playwright' : 'playwright');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png' };
const ORIGIN = 'https://retro-climber.test';
const SPEED = +(process.env.PT_SPEED || 8), LIMIT = +(process.env.PT_LIMIT || 900) * 1000;

const browser = await pw.chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
const errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.route(ORIGIN + '/**', (route) => {
  let q = decodeURIComponent(new URL(route.request().url()).pathname); if (q.endsWith('/')) q += 'index.html';
  const f = join(dist, q);
  if (!existsSync(f) || statSync(f).isDirectory()) return route.fulfill({ status: 404, body: 'not found' });
  route.fulfill({ status: 200, contentType: TYPES[extname(f)] || 'application/octet-stream', body: readFileSync(f) });
});
// PT_REAL=1: 無敵にせず本当に当たる（残機が 1 になったら 3 に戻してミスを数える）。よける自動プレイの腕を見る
if (process.env.PT_REAL) await page.addInitScript(() => { window.__ptReal = true; });
await page.goto(`${ORIGIN}/?start=1&debug&autoplay&speed=${SPEED}`);
const t0 = Date.now(), stages = {}; let refills = 0, ended = false, last = null;
while (Date.now() - t0 < LIMIT) {
  await page.waitForTimeout(1000);
  const s = await page.evaluate(() => {
    const G = window.__game, r = G && G.run; if (!r) return { screen: G && G.screen };
    const g = r.g; let refill = false;
    if (window.__ptReal) { if (g.lives <= 1 && g.phase === 'play') { g.lives = 3; refill = true; }
      // 各面で 1 回、2.5m より上の足場（昇降機の上は除く。樽は昇降機に乗らない）に立ったところで主人公の真上に樽を落としてわざとミスさせ、復帰点からの自動プレイの続き（Bot.resume）を通す
      window.__ptForced = window.__ptForced || {}; const p = g.player;
      if (!window.__ptForced[g.stage.id] && g.phase === 'play' && p.state === 'ground' && g.stage.byId[p.plat] && p.y > 2.5 && p.invT <= 0) { window.__ptForced[g.stage.id] = true; g.barrels.push({ id: 'rF', x: p.x, y: p.y, vx: 0, vy: 0, plat: p.plat, state: 'roll', dir: p.facing || 1, speed: g.diff.barrelSpeed, spin: 0, ladderSeen: {}, ladder: null, prevRel: 0, jumped: false, warn: 0 }); } } else if (g.player.invT < 1e8) { g.player.invT = 1e9; refill = true; }
    const panelTitle = G.screen === 'panel' ? document.getElementById('panel-title').textContent : '';
    return { screen: G.screen, panelTitle, stage: g.stage.id, name: g.stage.name, phase: g.phase, misses: g.stats.misses, x: +g.player.x.toFixed(1), y: +g.player.y.toFixed(1), time: Math.round(g.time), refill, overlay: (window.__errors || []).length };
  });
  if (s.refill) refills++;
  if (s.stage) {
    const st = stages[s.stage] || (stages[s.stage] = { name: s.name, sec: 0, missesAtStart: s.misses, misses: 0, stuck: 0, minTime: 999 });
    st.sec++; st.misses = s.misses - st.missesAtStart; st.minTime = Math.min(st.minTime, s.time);
    if (last && last.stage === s.stage && s.phase === 'play' && Math.hypot(s.x - last.x, s.y - last.y) < 0.2) { st.still = (st.still || 0) + 1; st.stuck = Math.max(st.stuck, st.still); } else st.still = 0;
  }
  last = s;
  if (s.screen === 'panel' && s.panelTitle === 'エンディング') { ended = true; break; }
  if (s.screen === 'panel' && /ゲームオーバー/.test(s.panelTitle)) break;
}
let result = null;
if (ended) {
  await page.waitForTimeout(800);
  await page.evaluate(() => { const m = window.__game.menu(); m.items.find((i) => i.label === '結果へ').act(); });
  await page.waitForTimeout(1500);
  result = await page.evaluate(() => {
    const G = window.__game, r = G.run, rows = [...document.querySelectorAll('#panel-body table tr')].slice(1).map((tr) => [...tr.children].map((td) => td.textContent));
    const num = (t) => +String(t).replace(/[^\d]/g, '');
    const big = num(document.querySelector('#panel-body .big').textContent);
    return { title: document.getElementById('panel-title').textContent, score: r.g.score, big, rows: rows.map((c) => ({ name: c[0], score: num(c[1]), bonus: num(c[2]), misses: num(c[3]) })),
      stageScores: (r.stageScores || []).map((q) => q.score) };
  });
  await page.screenshot({ path: join(here, 'progress', 'shots', 'playthrough-results.jpg'), type: 'jpeg', quality: 80 });
}
await browser.close();
const issues = [];
if (errors.length) issues.push('例外: ' + errors.slice(0, 3).join(' / '));
if (last && last.overlay) issues.push('エラー表示あり');
if (!ended) issues.push(`エンディングに着かない（${Math.round((Date.now() - t0) / 1000)} 秒、最後: ${last && (last.name || last.screen)} ${last && last.panelTitle || ''}）`);
if (ended) {
  if (Object.keys(stages).length < 5) issues.push(`通った面が ${Object.keys(stages).length}`);
  if (!result || result.rows.length !== 5) issues.push(`結果の表が ${result && result.rows.length} 行`);
  else {
    const sum = result.rows.reduce((a, q) => a + q.score, 0);
    if (sum !== result.score) issues.push(`結果の表の合計 ${sum} ≠ 総得点 ${result.score}`);
    if (result.big !== result.score) issues.push(`画面の総得点 ${result.big} ≠ ${result.score}`);
    for (const q of result.rows) if (q.bonus > q.score) issues.push(`${q.name}: クリアボーナス ${q.bonus} が面の得点 ${q.score} より大きい`);
  }
}
for (const [id, st] of Object.entries(stages)) { delete st.still; delete st.missesAtStart; if (st.stuck >= 20 / 1) issues.push(`${st.name}: 同じ場所に ${st.stuck} 秒止まった`); void id; }
const out = { at: new Date().toISOString(), speed: SPEED, seconds: Math.round((Date.now() - t0) / 1000), ended, refills, stages, result, errors: errors.slice(0, 10), issues, ok: !issues.length };
writeFileSync(join(here, 'progress', 'playthrough.json'), JSON.stringify(out, null, 1) + '\n');
for (const [, st] of Object.entries(stages)) console.log(`${st.name}: ${st.sec} 秒（実時間）・ミス ${st.misses}・残り時間の最小 ${st.minTime}・止まり最大 ${st.stuck} 秒`);
if (result) console.log('結果:', result.score, result.rows.map((q) => `${q.name} ${q.score}`).join(' / '));
console.log(out.ok ? `通しプレイ OK（${out.seconds} 秒）` : '通しプレイ NG: ' + issues.join(' ／ '));
process.exit(out.ok ? 0 : 1);
