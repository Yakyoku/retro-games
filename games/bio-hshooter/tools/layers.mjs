// 自走 128: 背景の奥・中・手前の明るさを「描く深さ」で正確に分けて測る（カメラの near/far で切り出す。形の箱の中心で分けないので、長い地形や柱がまたがっても正しい）。
// 大画面版（ブルーム OFF）と Quest 3 版（平面プレビュー #flat、同じ World）の両方。OUT=<作業フォルダ> node tools/layers.mjs → 各面・各層の平均と上位 5% の明るさを JSON と画像で出す。
// 層の境目は盤面（z=0）から u で: 手前 z>-6 ／ 中 -30<z<-6 ／ 奥 z<-30。盤面の上の自機・敵・弾（field）は隠す。
const pw = (await import(process.env.PW || '/opt/node-tools/node_modules/playwright/index.js')).default; const { chromium } = pw;
import fs from 'fs'; import path from 'path';
const DIST = process.env.DIST || new URL('../../../dist', import.meta.url).pathname;
const OUT = process.env.OUT || '.';
const types = { '.html':'text/html', '.js':'text/javascript', '.json':'application/json', '.css':'text/css', '.png':'image/png', '.webmanifest':'application/json', '.svg':'image/svg+xml' };
const STS = (process.env.ST || '0,1,2,3').split(',').map(Number);
const MODES = (process.env.MODE || 'big,vr').split(',');
// 自走 131: 奥を「物の層（−400〜−30）」と「空（−400 より奥: 星雲の球・死んだ惑星・星）」に分けた。空が画面いっぱいに入ると奥の平均が空の明るさで決まってしまうため
const BANDS = [['near', -6, 1e9], ['mid', -30, -6], ['far', -400, -30], ['sky', -1e9, -400], ['all', -1e9, 1e9]];
const b = await chromium.launch({ args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--autoplay-policy=no-user-gesture-required'] });
const res = {};
for (const mode of MODES) {
  const p = await b.newPage({ viewport: { width: 960, height: 540 } });
  await p.route('http://g/**', (r) => { const u = new URL(r.request().url()); let f = path.join(DIST, decodeURIComponent(u.pathname)); if (f.endsWith('/')) f += 'index.html';
    if (!fs.existsSync(f)) return r.fulfill({ status: 404 }); r.fulfill({ body: fs.readFileSync(f), contentType: types[path.extname(f)] || 'application/octet-stream' }); });
  // 自走 131: SEED=n で Math.random を固定（背景の配置が毎回変わり、比べると平均が ±0.4 ぶれていた）
  if (process.env.SEED) await p.addInitScript((sd) => { let a = sd >>> 0; Math.random = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }, Number(process.env.SEED));
  await p.addInitScript(() => { try { localStorage.setItem('voidbloom:opts', JSON.stringify({ bloom: false })); } catch {} });
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  if (mode === 'vr') { await p.goto('http://g/experiments/02-vr-quest3/?debug=1&inv'); await p.waitForTimeout(4000); await p.click('#flat'); await p.waitForTimeout(3000); }
  else { await p.goto('http://g/experiments/01-bigscreen/?debug=1&inv'); await p.waitForTimeout(3000); await p.mouse.click(480, 270); }
  for (let k = 0; k < 4; k++) { await p.keyboard.press('Enter'); await p.waitForTimeout(2500); }
  await p.waitForFunction(() => window.__vb && window.__vb.game && window.__vb.game.tick > 10, null, { timeout: 90000 });
  res[mode] = {};
  for (const st of STS) {
    await p.evaluate(async (st) => { const gc = await import('/shared/game-core.js'); gc.startStage(window.__vb.game, st, 0, true); }, st);
    await p.waitForTimeout(Number(process.env.WAIT || 14000)); // 面の冒頭から少し進んだところ
    await p.evaluate(() => { const g = window.__vb.game; g.scrollSpeed = 0; g.enemies = []; g.ebullets = []; window.__vb.world.field.visible = false; });
    // 自走 131: HUD を隠す（大画面は DOM、VR は World の外の板）。HUD の明るい文字が「描かれた画素」の平均に入っていた。光源は消さない
    await p.evaluate(() => { const gl = document.getElementById('gl'); for (const el of document.querySelectorAll('body *')) if (el !== gl && !el.contains(gl)) el.style.visibility = 'hidden';
      const W = window.__vb.world, sc = W.root.parent; if (sc) for (const o of sc.children) if (o !== W.root && !o.isLight) o.visible = false; });
    if (process.env.HOOK) await p.evaluate(process.env.HOOK); // 調査用: 撮る前に任意の式を評価（例: 材質を消して原因を探す）
    await p.waitForTimeout(800);
    res[mode][st] = {};
    for (const [name, z0, z1] of BANDS) {
      // 盤面の点の視点からの深さ d0 と、u→描画単位の倍率 S から near/far を決める
      await p.evaluate(([z0, z1]) => { const { world: W, camera: C } = window.__vb; const T = W.root.matrixWorld;
        const o = W.root.localToWorld(new (C.position.constructor)(0, 0, 0)), q = W.root.localToWorld(new (C.position.constructor)(0, 0, -1));
        C.updateMatrixWorld(); const v0 = o.clone().applyMatrix4(C.matrixWorldInverse), v1 = q.clone().applyMatrix4(C.matrixWorldInverse);
        const d0 = -v0.z, S = -(v1.z - v0.z); // 盤面の奥へ 1u 進むと深さが S 増える
        if (!window.__nf) window.__nf = [C.near, C.far];
        const [n0, f0] = window.__nf; C.near = Math.max(n0, d0 - z1 * S); C.far = Math.min(f0, d0 - z0 * S); C.updateProjectionMatrix(); void T; }, [z0, z1]);
      await p.waitForTimeout(600);
      const r = await p.evaluate(() => { const r = document.getElementById('gl').getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; });
      const f = `${OUT}/ly-${mode}${st}-${name}.png`;
      await p.screenshot({ path: f, clip: { x: r[0], y: r[1], width: r[2], height: r[3] } });
      res[mode][st][name] = f;
    }
    await p.evaluate(() => { const C = window.__vb.camera; [C.near, C.far] = window.__nf; C.updateProjectionMatrix(); window.__vb.world.field.visible = true; });
    console.error(mode, 'stage', st + 1);
  }
  console.error(mode, 'errs', errs.length, errs[0] || ''); await p.close();
}
fs.writeFileSync(OUT + '/ly.json', JSON.stringify(res)); await b.close();
