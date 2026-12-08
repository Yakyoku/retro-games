// 読み込みページのスクリプトを、Unity のローダーの代わりの偽物で動かして流れを確かめる（Unity のビルドなしで確認できる範囲）。
// ①進み具合 → 完了で「はじめる」が出てフォーカス ②押すとトップが消える ③開始後のエラーでトップが出直し、もう一度読み込むが出る
// ④ローダーが取れない ⑤読み込み失敗 ⑥VR 対応の通知で VR ボタンが出る。使い方: node tools/template-flow.mjs
import { createRequire } from 'module'; import fs from 'fs'; import os from 'os'; import path from 'path'; import { fileURLToPath } from 'url';
const { chromium } = createRequire(import.meta.url)('playwright');
const here = path.dirname(fileURLToPath(import.meta.url));
const src = path.join(here, '../unity/SkywardRuins/Assets/WebGLTemplates/SkywardRuins');
function page(loaderJs) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tplf-')); fs.cpSync(src, tmp, { recursive: true });
  const html = fs.readFileSync(path.join(tmp, 'index.html'), 'utf8').replace(/^\s*#(if|endif|else).*\n/gm, '').replace(/\{\{\{\s*(\w+)\s*\}\}\}/g, (_, k) => (k === 'LOADER_FILENAME' ? 'loader.js' : 'x'));
  fs.writeFileSync(path.join(tmp, 'index.html'), html);
  if (loaderJs) { fs.mkdirSync(path.join(tmp, 'Build')); fs.writeFileSync(path.join(tmp, 'Build', 'loader.js'), loaderJs); }
  return tmp;
}
const okLoader = `window.createUnityInstance = function (c, cfg, prog) { window.__cfg = cfg; return new Promise(function (res) { var p = 0; var t = setInterval(function () { p += 0.25; prog(Math.min(p, 1)); if (p >= 1) { clearInterval(t); res({ Module: { WebXR: { toggleVR: function () { window.__vr = true; } } } }); } }, 50); }); };`;
const badLoader = `window.createUnityInstance = function () { return Promise.reject('メモリ不足'); };`;
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] }); let bad = 0;
const check = (name, ok, info = '') => { if (!ok) bad++; console.log(`${ok ? 'OK' : 'NG'}  ${name}${info ? '（' + info + '）' : ''}`); };
{
  const dir = page(okLoader); const p = await b.newPage(); await p.goto('file://' + path.join(dir, 'index.html'));
  const gl2 = await p.evaluate(() => !!document.createElement('canvas').getContext('webgl2'));
  if (!gl2) console.log('参考: この Chromium では WebGL2 が無効（WebGL2 なしの案内のみ確認）');
  await p.waitForTimeout(600);
  const st = await p.evaluate(() => ({ start: !document.getElementById('start').hidden, focus: document.activeElement && document.activeElement.id, bar: document.getElementById('bar').style.width, status: document.getElementById('status').textContent }));
  if (gl2) {
    check('①進み具合 100% で「はじめる」が出てフォーカス', st.start && st.focus === 'start' && st.bar === '100%', st.status);
    await p.click('#start'); await p.waitForTimeout(500);
    check('②押すとトップが消える', await p.evaluate(() => document.getElementById('top').classList.contains('hide')));
    await p.evaluate(() => window.__cfg.showBanner('テストの異常', 'error'));
    const e = await p.evaluate(() => ({ shown: !document.getElementById('top').classList.contains('hide'), retry: !document.getElementById('retry').hidden, start: !document.getElementById('start').hidden, status: document.getElementById('status').textContent }));
    check('③開始後のエラーでトップが出直し、再読み込みボタンが出る', e.shown && e.retry && !e.start, e.status);
    await p.evaluate(() => document.dispatchEvent(new CustomEvent('onVRSupportedCheck', { detail: { supported: true } })));
    check('⑥VR 対応の通知で VR ボタンが出る', await p.evaluate(() => !document.getElementById('entervr').hidden));
  } else check('WebGL2 なしの案内', st.status.includes('WebGL2'), st.status);
  await p.close(); fs.rmSync(dir, { recursive: true, force: true });
}
for (const [name, loader, want] of [['④ローダーが取れない', null, 'ローダー'], ['⑤読み込み失敗', badLoader, '読み込みに失敗']]) {
  const dir = page(loader); const p = await b.newPage(); await p.goto('file://' + path.join(dir, 'index.html')); await p.waitForTimeout(500);
  const r = await p.evaluate(() => ({ status: document.getElementById('status').textContent, retry: !document.getElementById('retry').hidden }));
  check(name, (r.status.includes(want) || r.status.includes('WebGL2')) && r.retry, r.status);
  await p.close(); fs.rmSync(dir, { recursive: true, force: true });
}
await b.close(); process.exit(bad ? 1 : 0);
