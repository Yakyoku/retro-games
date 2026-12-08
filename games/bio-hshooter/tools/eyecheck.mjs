// 自走 115: 目（gEye 系の材質）が手前（ゲームの視線 +z）から見えるかを、目の中心と周り 4 点へのレイで調べる。1=見える 0=形に埋まって隠れる（奥側の目は 0 で正常）
const pw = (await import(process.env.PW || '/opt/node-tools/node_modules/playwright/index.js')).default; const { chromium } = pw;
import fs from 'fs'; import path from 'path';
const DIST = process.env.DIST || new URL('../../../dist', import.meta.url).pathname;
const types = { '.html':'text/html', '.js':'text/javascript', '.json':'application/json', '.css':'text/css', '.png':'image/png', '.webmanifest':'application/json', '.svg':'image/svg+xml' };
const b = await chromium.launch({ args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--autoplay-policy=no-user-gesture-required'] });
const p = await b.newPage({ viewport: { width: 960, height: 540 } });
await p.route('http://g/**', (r) => { const u = new URL(r.request().url()); let f = path.join(DIST, decodeURIComponent(u.pathname)); if (f.endsWith('/')) f += 'index.html';
  if (!fs.existsSync(f)) return r.fulfill({ status: 404 }); r.fulfill({ body: fs.readFileSync(f), contentType: types[path.extname(f)] || 'application/octet-stream' }); });
const errs = []; p.on('pageerror', (e) => errs.push(e.message));
await p.waitForTimeout(4000); await p.mouse.click(480, 270); await p.waitForTimeout(3000);
await p.goto('http://g/gallery.html#player'); await p.waitForFunction(() => window.__gallery, null, { timeout: 60000 }); await p.waitForTimeout(2000);
const ids = await p.evaluate(() => [...document.querySelectorAll('#nav button')].map((b) => b.dataset.id));
for (const id of ids) {
  await p.evaluate((id) => window.__gallery.select(id), id); await p.waitForTimeout(800);
  const r = await p.evaluate(async () => {
    const THREE = await import('three'); const { materials } = await import('/shared/render/materials.js'); const M = materials();
    const eyeMats = new Set(Object.keys(M).filter((k) => /^gEye/.test(k)).map((k) => M[k]));
    const root = window.__gallery.model.obj; root.updateMatrixWorld(true);
    const eyes = [], others = [];
    root.traverse((o) => { if (!(o.isMesh) || !o.visible) return; if (eyeMats.has(o.material)) eyes.push(o); else if (!o.userData.noOutline && o.material && o.material.side !== THREE.BackSide && !o.material.transparent) others.push(o); });
    if (!eyes.length) return null;
    const q = new THREE.Quaternion(); root.getWorldQuaternion(q); const dir = new THREE.Vector3(0, 0, 1).applyQuaternion(q); // ゲームの視線（手前 +z）
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(q), up = new THREE.Vector3(0, 1, 0).applyQuaternion(q);
    const rc = new THREE.Raycaster(); const out = [];
    for (const e of eyes) {
      const c = new THREE.Vector3(); e.getWorldPosition(c); const s = new THREE.Vector3(); e.getWorldScale(s);
      e.geometry.computeBoundingSphere(); const rad = e.geometry.boundingSphere.radius * s.x;
      let seen = 0, tot = 0;
      for (const [dx, dy] of [[0, 0], [0.6, 0], [-0.6, 0], [0, 0.6], [0, -0.6]]) {
        const target = c.clone().addScaledVector(right, dx * rad).addScaledVector(up, dy * rad).addScaledVector(dir, rad * 0.8);
        const origin = target.clone().addScaledVector(dir, 20); rc.set(origin, dir.clone().negate()); rc.far = 20;
        const hit = rc.intersectObjects(others, false); tot++; if (!hit.length) seen++;
      }
      const lp = root.worldToLocal(c.clone());
      out.push([+(seen / tot).toFixed(2), [lp.x, lp.y, lp.z].map((v) => +v.toFixed(2))]);
    }
    return out;
  });
  if (r) console.log(id.padEnd(10), JSON.stringify(r));
}
console.error('errs', errs.length, errs[0] || ''); await b.close();
