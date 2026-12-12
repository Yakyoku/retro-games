// 鉄骨レスキュー — VR の自動確認（WebXR エミュレーター Meta IWER・Quest 3 の設定。headless Chromium、サーバーなし）
// タイトル → 3D VR で遊ぶ → 一人称で開始 → 左スティックで移動 → 右 A でジャンプ → 右 B でポーズ → 右トリガーで再開
// → 最終面の救出 → エンディング（3 人を立体で台の上に）→ 結果、まで。例外 0 件と各段の結果を progress/vr-check.json に書く。
// IWER（MIT、Meta）は tools/vendor/ に同梱（リポジトリの依存には足さない）。
// 使い方（先に GAME=retro-climber VARIANT=all node tools/build-game.js）: node games/retro-climber/tools/vr-check.mjs
import { readFileSync, existsSync, statSync, writeFileSync } from 'node:fs';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const here = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(here, 'dist');
const shots = join(here, 'progress', 'shots');
const require = createRequire(import.meta.url);
const pw = require(existsSync('/opt/node-tools/node_modules/playwright') ? '/opt/node-tools/node_modules/playwright' : 'playwright');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png' };
const ORIGIN = 'https://retro-climber.test';
const iwer = readFileSync(join(here, 'tools', 'vendor', 'iwer-2.8.0.min.js'), 'utf8');

const browser = await pw.chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = []; page.on('pageerror', (e) => errors.push(e.message));
await page.addInitScript({ content: iwer + ';window.__xrdev = new IWER.XRDevice(IWER.metaQuest3); window.__xrdev.installRuntime({ forceInstall: true }); window.__xrdev.position.set(0, 1.6, 0);' });
await page.route(ORIGIN + '/**', (route) => {
  let p = decodeURIComponent(new URL(route.request().url()).pathname); if (p.endsWith('/')) p += 'index.html';
  const f = join(dist, p);
  if (!existsSync(f) || statSync(f).isDirectory()) return route.fulfill({ status: 404, body: 'not found' });
  route.fulfill({ status: 200, contentType: TYPES[extname(f)] || 'application/octet-stream', body: readFileSync(f) });
});
const ev = (fn, a) => page.evaluate(fn, a);
const until = async (fn, ms = 60000, a) => { const t = Date.now(); while (Date.now() - t < ms) { if (await ev(fn, a)) return true; await page.waitForTimeout(250); } return false; };
const press = async (hand, btn, ms = 350) => { await ev(([h, b]) => window.__xrdev.controllers[h].updateButtonValue(b, 1), [hand, btn]); await page.waitForTimeout(ms); await ev(([h, b]) => window.__xrdev.controllers[h].updateButtonValue(b, 0), [hand, btn]); };
const steps = {};
const step = (k, ok, info = {}) => { steps[k] = { ok: !!ok, ...info }; console.log(ok ? '○' : '×', k, JSON.stringify(info)); };

await page.goto(ORIGIN + '/?debug'); await page.waitForTimeout(4000);
await ev(() => window.__game.save.setSetting('vrView', 'first'));
// チュートリアルは済ませた扱い（済んでいないと難易度などの画面でチュートリアルが選ばれている）。ここでは第1面から確かめる
await ev(() => { const s = window.__game.save; s.data.tutorialDone = true; s.save(); });
// タイトル: 「3D VRで遊ぶ」を選んで決定 → 難易度などの次の画面で決定
await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter'); await page.waitForTimeout(3000); await page.keyboard.press('Enter');
const entered = await until(() => window.__game.vr.active, 20000);
// 面の始めの READY の間は、塔の正面の離れた所から面の全体（頭上の鉄骨・ゴンザ・ミナ）を見せる
const ovSeen = await until(() => window.__game.run && window.__game.run.g.phase === 'intro' && window.__game.vr.overview, 30000);
if (ovSeen) { await ev(() => window.__game.speed(0.05)); await page.waitForTimeout(500); }
const ovHead = await ev(() => { const v = window.__game.vr, h = new v.camera.position.constructor(); v.camera.getWorldPosition(h); return +h.z.toFixed(1); });
await page.screenshot({ path: join(shots, 'vr-overview.jpg'), type: 'jpeg', quality: 80 });
await ev(() => window.__game.speed(1));
const playing = await until(() => window.__game.run && window.__game.run.g.phase === 'play', 90000);
const playHead = await ev(() => { const v = window.__game.vr, h = new v.camera.position.constructor(); v.camera.getWorldPosition(h); return +h.z.toFixed(1); });
step('READY の間は塔の正面の離れた所から面の全体を見せ、GO で主人公の位置へ移る', ovSeen && ovHead > 8 && playHead < 2, { ovHead, playHead });
step('VR に入って一人称で開始', entered && playing, { view: await ev(() => window.__game.vr.view), session: await ev(() => !!window.__game.vr.session) });
// 行き先の目印（ミナの光の柱と札）が面の始めに見える。札が視界の中（正面 ±40°）か、柱がミナの位置か
await page.waitForTimeout(800);
const goal = await ev(() => { const v = window.__game.vr, g = window.__game.run.g; if (!v.goalG) return null; const head = new v.camera.position.constructor(); v.camera.getWorldPosition(head);
  const cap = g.stage.captive, wp = v.worldPos(cap.x, 0), b = v.goalBeam.position, lp = v.goalP.mesh.position;
  const fwd = new head.constructor(0, 0, -1).applyQuaternion(v.camera.getWorldQuaternion(new v.camera.quaternion.constructor())); const to = lp.clone().sub(head).normalize();
  return { visible: v.goalG.visible, label: v.goalP.mesh.visible, beamOff: +Math.hypot(b.x - wp[0], b.z - wp[2]).toFixed(2), text: v.goalP.key, map: v.mapP.mesh.visible && v.mapP.key.startsWith('map|'), labelDeg: Math.round(Math.acos(Math.max(-1, Math.min(1, fwd.dot(to)))) * 180 / Math.PI) }; });
await page.screenshot({ path: join(shots, 'vr-first.jpg'), type: 'jpeg', quality: 80 });
step('入場直後に行き先の目印（ミナの光の柱と、正面に向きを示す札、面の全体図）が見える', goal && goal.visible && goal.label && goal.map && goal.beamOff < 0.05 && goal.labelDeg < 40, goal || {});
await ev(() => { const g = window.__game.run.g; g.player.invT = 1e9; if (g.boss) g.boss.timer = 1e9; g.barrels.length = 0; });

// 左スティックで右へ移動
const x0 = await ev(() => window.__game.run.g.player.x);
await ev(() => window.__xrdev.controllers.left.updateAxes('thumbstick', 1, 0)); await page.waitForTimeout(1500); await ev(() => window.__xrdev.controllers.left.updateAxes('thumbstick', 0, 0));
const x1 = await ev(() => window.__game.run.g.player.x);
step('左スティックで移動', x1 - x0 > 0.3, { dx: +(x1 - x0).toFixed(2) });

// 右 A でジャンプ（空中に上がったか）
await until(() => window.__game.run.g.player.state === 'ground', 5000);
await ev(() => { window.__air = false; const f = () => { const p = window.__game.run.g.player; if (p.state === 'air' && p.vy > 0) window.__air = true; if (!window.__air) requestAnimationFrame(f); }; requestAnimationFrame(f); });
const jumps0 = await ev(() => window.__game.run.g.stats.jumps);
await press('right', 'a-button', 300);
// 画面が重いと 1 フレームが長く、上昇中のフレームを見逃すことがあるので、跳んだ回数（論理の記録）でも確かめる
await until((j0) => window.__air || window.__game.run.g.stats.jumps > j0, 4000, jumps0);
// verify の中など機械が重いと、XR の 1 フレームが 0.3 秒を超えて押したのを取りこぼすことがある（単体では毎回跳ぶ）。跳んでいなければ 0.6 秒押してもう一度
if (!(await ev((j0) => window.__air || window.__game.run.g.stats.jumps > j0, jumps0))) { await until(() => window.__game.run.g.player.state === 'ground', 5000); await press('right', 'a-button', 600); await until((j0) => window.__air || window.__game.run.g.stats.jumps > j0, 4000, jumps0); }
step('右 A でジャンプ', await ev((j0) => window.__air || window.__game.run.g.stats.jumps > j0, jumps0));

// 面の始めの大きな札が消えたあと、視界の外のゴンザ・ミナの向きを視界の縁の小さな札で示す（正面 -z からは横と頭上にいる）
await ev(() => { window.__game.run.g.phaseT = 10; });
await until(() => !window.__game.vr.goalP.mesh.visible, 5000);
await page.waitForTimeout(400);
const marks = await ev(() => window.__game.vr.marksShown || []);
await page.screenshot({ path: join(shots, 'vr-marks.jpg'), type: 'jpeg', quality: 80 });
step('遊びの最中、視界の外のゴンザ・ミナの向きを縁の札で示す', marks.some((m) => m.startsWith('ゴンザ')) && marks.some((m) => m.startsWith('ミナ')), { marks });
// 同じ足場で自分に向かって転がってくる樽の通り道を、床の赤い矢羽根の帯で示す（4m 右から左へ。ゆっくりにして撮る）
await ev(() => { const G = window.__game, g = G.run.g, p = g.player, q = g.stage.byId[p.plat]; g.player.invT = 1e9; if (g.boss) g.boss.timer = 1e9; g.barrels.length = 0;
  const x = Math.min(q.x1 - 0.3, p.x + 4), dir = -1; g.barrels.push({ id: 'rV', x, y: q.y0 + (q.y1 - q.y0) * (x - q.x0) / (q.x1 - q.x0), vx: 0, vy: 0, plat: q.id, state: 'roll', dir, speed: g.diff.barrelSpeed, spin: 0, ladderSeen: {}, ladder: null, prevRel: 0, jumped: false, warn: 0 });
  G.speed(0.05); G.vr.yaw = -Math.PI / 2.6; });
await page.waitForTimeout(1200);
const floorN = await ev(() => window.__game.vr.floorShown || 0);
await page.screenshot({ path: join(shots, 'vr-floor.jpg'), type: 'jpeg', quality: 80 });
await ev(() => { const G = window.__game; G.run.g.barrels.length = 0; G.speed(1); G.vr.yaw = 0; });
step('同じ足場で向かってくる樽の通り道を床の矢羽根で示す', floorN >= 1, { floorN });

// 右 B でポーズ → 右トリガーで再開
await until(() => window.__game.run.g.player.state === 'ground', 5000);
await press('right', 'b-button'); await page.waitForTimeout(1500);
const pm = await ev(() => { const v = window.__game.vr, head = new v.camera.position.constructor(); v.camera.getWorldPosition(head);
  return { title: v.menuModel && v.menuModel.title, hover: v.hoverIdx >= 0 && v.menu ? v.menu.items[v.hoverIdx].label : null, hud: v.hudP.mesh.visible, dist: +head.distanceTo(v.menuP.mesh.position).toFixed(2) }; });
await page.screenshot({ path: join(shots, 'vr-pause.jpg'), type: 'jpeg', quality: 80 });
await press('right', 'b-button'); await page.waitForTimeout(1500);   // もう一度 B＝もどる（再開）
const resumed = await ev(() => window.__game.screen === 'play' && window.__game.vr.active);
step('右 B でポーズ（コントローラーの光線がメニューに当たる・HUD を隠す・板は 1.2m 以内）、もう一度 B で再開', pm.title === 'ポーズ' && !!pm.hover && !pm.hud && pm.dist < 1.2 && resumed, pm);
const hudBack = await ev(() => window.__game.vr.hudP.mesh.visible);
step('再開すると HUD が戻る', hudBack);

// 最終面の救出 → エンディング（3 人を立体で）
await ev(() => window.__game.start({ mode: 'vr', stage: 4, practice: true }));
await until(() => window.__game.run && window.__game.run.g.stage.id === 'summit' && window.__game.run.g.phase === 'play', 90000);
await ev(() => { const g = window.__game.run.g; g.player.invT = 1e9; if (g.boss) g.boss.timer = 1e9; g.barrels.length = 0; for (const d of g.devices) if (d.order < 4) d.done = true; g.nextDevice = 4;
  const d = g.devices.find((q) => q.order === 4), pl = g.player; pl.x = d.x - 0.3; pl.y = d.y; pl.plat = d.plat; pl.state = 'ground'; pl.vx = pl.vy = 0; pl.facing = 1; });
await page.waitForTimeout(500);
await press('right', 'trigger', 300);   // 右トリガー＝道具・装置
const rescued = await until(() => ['rescue', 'ending'].includes(window.__game.run.g.phase), 8000);
const ending = await until(() => window.__game.vr.menuModel && window.__game.vr.menuModel.title === 'エンディング', 120000);
await page.waitForTimeout(2500);
const ch = await ev(() => { const v = window.__game.vr, g = v.charsG; if (!g) return null; const head = new window.__game.vr.camera.position.constructor(); v.camera.getWorldPosition(head);
  const c = g.getWorldPosition(new head.constructor()); return { visible: g.visible, mode: v.charsMode, dist: +Math.hypot(c.x - head.x, c.z - head.z).toFixed(2), below: +(head.y - c.y).toFixed(2), menuBelow: +(head.y - v.menuP.mesh.position.y).toFixed(2) }; });
await page.screenshot({ path: join(shots, 'vr-ending.jpg'), type: 'jpeg', quality: 80 });
step('救出 → エンディングで 3 人が立体で見える', rescued && ending && ch && ch.visible && ch.mode === 'ending', ch || {});

// 結果へ（キーの決定でも、右トリガーでも進める）
await page.keyboard.press('Enter'); await page.waitForTimeout(1500);
const results = await ev(() => { const v = window.__game.vr; return v.menuModel && v.menuModel.title; });
const hidden = await ev(() => !window.__game.vr.charsG.visible);
step('結果の画面では 3 人を片づける', results && results !== 'エンディング' && hidden, { title: results });

await browser.close();
const out = { at: new Date().toISOString(), emulator: 'IWER 2.8.0 metaQuest3', steps, errors, ok: Object.values(steps).every((s) => s.ok) && !errors.length };
writeFileSync(join(here, 'progress', 'vr-check.json'), JSON.stringify(out, null, 1) + '\n');
console.log(errors.length ? '例外: ' + errors.join(' / ') : '例外 0 件', out.ok ? 'OK' : 'NG');
process.exit(out.ok ? 0 : 1);
