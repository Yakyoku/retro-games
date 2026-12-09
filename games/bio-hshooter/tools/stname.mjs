// UI（自走 166）: 面の名前（LOOP 2 の最長）と HI の位置・隙間・切れを端末ごとに測る。OUT=<作業フォルダ> node tools/stname.mjs（DEVS= で端末を指定）
const pw = (await import('/opt/node-tools/node_modules/playwright/index.js')).default; const { chromium, devices } = pw;
import fs from 'fs'; import path from 'path';
const DIST = process.env.DIST || new URL('../../../dist', import.meta.url).pathname; const OUT = process.env.OUT || '.';
const types = { '.html':'text/html', '.js':'text/javascript', '.json':'application/json', '.css':'text/css', '.png':'image/png', '.webmanifest':'application/json', '.svg':'image/svg+xml' };
const b = await chromium.launch({ args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--autoplay-policy=no-user-gesture-required'] });
const DEVS = (process.env.DEVS||'iPhone SE landscape,Pixel 7 landscape,Galaxy S9+ landscape,iPad Mini landscape,desktop').split(',');
for (const dn of DEVS) {
  const opt = dn==='desktop' ? { viewport:{width:960,height:540} } : devices[dn];
  const ctx = await b.newContext(opt); const p = await ctx.newPage();
  await p.route('http://g/**', (r) => { const u = new URL(r.request().url()); let f = path.join(DIST, decodeURIComponent(u.pathname)); if (f.endsWith('/')) f += 'index.html';
    if (!fs.existsSync(f)) return r.fulfill({ status: 404 }); r.fulfill({ body: fs.readFileSync(f), contentType: types[path.extname(f)] || 'application/octet-stream' }); });
  const errs=[]; p.on('pageerror', e=>errs.push(e.message));
  await p.goto('http://g/experiments/01-bigscreen/?inv'); await p.waitForTimeout(4000);
  const vp = p.viewportSize();
  if (dn==='desktop') await p.mouse.click(vp.width/2, vp.height/2); else await p.touchscreen.tap(vp.width/2, vp.height/2);
  await p.waitForTimeout(3000);
  for (let k = 0; k < 4; k++) { await p.keyboard.press('Enter'); await p.waitForTimeout(2500); }
  await p.waitForFunction(() => window.__vb && window.__vb.game && window.__vb.game.tick > 10, null, { timeout: 90000 });
  if (dn!=='desktop') { await p.touchscreen.tap(vp.width*0.2, vp.height*0.5); } // タッチ表示へ
  for (const loop of [1,2]) {
    await p.evaluate(async (loop) => { const gc = await import('/shared/game-core.js'); const g = window.__vb.game; g.loop = loop; gc.startStage(g, 3, 0, true); g.chain=5; g.chainT=40; }, loop);
    await p.waitForTimeout(2500);
    const r = await p.evaluate(() => { const R = (id) => { const e = document.getElementById(id); if (!e) return null; const b = e.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), Math.round(b.right), Math.round(b.bottom), e.textContent.trim().slice(0,40)]; };
      return { gl: R('gl'), stname: R('stname'), hi: R('hi'), score: R('score'), chain: R('chain'), cls: document.body.className, tight: document.getElementById('stname').className, clip: document.getElementById('stname').scrollWidth - document.getElementById('stname').clientWidth, hiG: (()=>{const b=document.querySelector('#hud .top > div:nth-child(2)').getBoundingClientRect(); return [Math.round(b.left),Math.round(b.right)];})(), vw: innerWidth, fs: getComputedStyle(document.getElementById('stname')).fontSize }; });
    const s=r.stname, h=r.hi; const ov = h && s && s[0] < h[2] && s[2] > h[0] && s[1] < h[3] && s[3] > h[1];
    console.log(dn, 'loop', loop, JSON.stringify(r), '重なり', ov, 'はみ出し', s[2] > r.vw || s[0] < 0, 'errs', errs.length);
  }
  await p.screenshot({ path: `${OUT}/stn-${dn.replace(/\W+/g,'_')}.png` });
  await ctx.close();
}
await b.close();
