import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { staticImports, modulePreloads, injectPreloads } from '../tools/preload.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

test('起動の読み込み: main.js から静的に読むモジュールをすべて modulepreload にし、import map の後に置く', () => {
  assert.deepEqual(staticImports("import a from './a.js';\nimport { b } from \"../b.js\";\nexport { c } from './c.js';\nimport './d.js';\n// import x from './no.js'\nconst y = import('./dyn.js');"), ['./a.js', '../b.js', './c.js', './d.js']);
  const p2 = modulePreloads(join(root, 'play2d'), 'main.js');
  assert.equal(p2[0], 'main.js');
  for (const f of ['../shared/app.js', '../shared/core.js', '../shared/audio/synth.js', '../shared/audio/mml.js']) assert.ok(p2.includes(f), `2D に ${f}`);
  // 作業の木には vendor が無いので、同じ形の import map で node_modules の three を指す
  const im = { three: '../../../node_modules/three/build/three.module.js', 'three/addons/': '../../../node_modules/three/examples/jsm/' };
  const p3 = modulePreloads(join(root, 'play3d'), 'main.js', im);
  for (const f of ['render3d.js', 'models.js', '../shared/app.js']) assert.ok(p3.includes(f), `3D に ${f}`);
  assert.ok(p3.includes(im.three) && p3.includes('../../../node_modules/three/build/three.core.js') && p3.some((f) => f.startsWith(im['three/addons/'])), 'three と addons も import map で解いて入れる');
  const html = readFileSync(join(root, 'play3d', 'index.html'), 'utf8');
  const out = injectPreloads(html, p3);
  const i = out.indexOf('<link rel="modulepreload"');
  assert.ok(i > out.indexOf('<script type="importmap">') && i < out.indexOf('<script src='), 'import map より後・最初のスクリプトより前');
  assert.equal((out.match(/rel="modulepreload"/g) || []).length, p3.length);
  assert.match(readFileSync(join(root, 'tools', 'build.js'), 'utf8'), /injectPreloads\(html, modulePreloads\(/, 'build.js が遊ぶページに入れる');
});
