// 3D の部品の数（描画の呼び出しの数）の上限。改善 159・160 で結合した部品が、うっかり 1 つずつの部品に戻らないように。
// models.js はブラウザー用（'three' と /shared/ の絶対パス、canvas）なので、読み込み先を書き換えた写しを一時フォルダーに置き、
// document は何もしない canvas の偽物にして読み込む。ブラウザーでの実測は tools/drawcall-audit.mjs（全 12 面で 400/フレーム以下）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = join(dirname(fileURLToPath(import.meta.url)), '..');
const threeDir = process.env.THREE_DIR || join(here, '../../node_modules/three');
const fakeCtx = () => new Proxy({}, { get: (o, k) => (k in o ? o[k] : () => ({ addColorStop() {}, width: 10 })), set: (o, k, v) => ((o[k] = v), true) });
globalThis.document = { createElement: () => ({ width: 0, height: 0, style: {}, getContext: fakeCtx, addEventListener() {} }) };

async function loadModels() {
  const dir = mkdtempSync(join(tmpdir(), 'tg-models-'));
  const src = readFileSync(join(here, 'experiments/02-vr/models.js'), 'utf8')
    .replace("from 'three'", `from '${pathToFileURL(join(threeDir, 'build/three.module.js')).href}'`)
    .replace(/from '\/shared\//g, `from '${pathToFileURL(join(here, 'shared')).href}/`);
  const f = join(dir, 'models.mjs'); writeFileSync(f, src);
  return import(pathToFileURL(f).href);
}
const M = await loadModels();

// 見えている部品（Mesh・Sprite）の数。目に見えない部品（表情の切り替え用など）は数えない
function drawn(obj) {
  let n = 0;
  const walk = (o) => { if (!o.visible) return; if (o.isMesh || o.isSprite || o.isPoints) n++; for (const c of o.children) walk(c); };
  walk(obj);
  return n;
}

// 改善 158 の時点の models.js ではキノコの子 16 部品でこの試験が落ちる。杭の光の輪は掛かっていない間 scene が隠す
const LIMITS = { mush: 5, beetle: 12, burr: 10, peg: 6 }; // イガ火は改善 216 で芯の黄色い縁どり（色覚の見分け）を 1 つ足した

test('キノコの子・敵・杭の見えている部品の数が上限以内（結合が戻っていない）', () => {
  const got = { mush: drawn(M.makeMush(5)), beetle: drawn(M.makeBeetle()), burr: drawn(M.makeBurr()), peg: drawn(M.makePeg()) };
  for (const k in LIMITS) assert.ok(got[k] <= LIMITS[k], `${k} ${got[k]} 部品（上限 ${LIMITS[k]}）`);
});

test('キノコの子の体・目・とげ・杭の飾りは全員で同じジオメトリを使い回す', () => {
  const geos = (o) => { const s = new Set(); o.traverse((m) => { if (m.isMesh) s.add(m.geometry); }); return s; };
  const a = geos(M.makeMush(3)), b = geos(M.makeMush(27)); // 27 % 24 = 3 で同じ形
  assert.deepEqual([...a].filter((g) => !b.has(g)), [], 'キノコの子');
  const e1 = geos(M.makeBurr()), e2 = geos(M.makeBurr());
  assert.deepEqual([...e1].filter((g) => !e2.has(g)), [], 'イガ火');
  const p1 = geos(M.makePeg()), p2 = geos(M.makePeg());
  assert.ok([...p1].filter((g) => p2.has(g)).length >= 2, '杭の縄と苔');
});

test('自機以外の丸い影は目印だけ（InstancedMesh でまとめて描く）、自機の影は自前', () => {
  const s = M.blob(0.3, 0.8);
  assert.ok(!s.isMesh && s.userData.blobOp === 0.8);
  let marks = 0; M.makeMush(0).traverse((o) => { if (o.userData.blobOp !== undefined) marks++; });
  assert.equal(marks, 1);
  for (const mk of [M.makeRed, M.makeBlue]) { const p = mk(); assert.ok(p.userData.blob.isMesh, '自機の影は跳ねると大きさと濃さを変える'); }
  const im = M.makeBlobBatch(0.8, 16);
  assert.ok(im.isInstancedMesh && im.count === 0 && im.frustumCulled === false);
});

test('頂点色の結合は色を頂点ごとに持ち、目はこの材質で描く', () => {
  const m = M.makeMush(1);
  let vc = 0; m.traverse((o) => { if (o.isMesh && o.material.vertexColors) { vc++; assert.ok(o.geometry.attributes.color, '色の属性'); assert.equal(o.geometry.attributes.color.count, o.geometry.attributes.position.count); } });
  assert.ok(vc >= 3, `頂点色の部品 ${vc}（体と目 2 つ）`);
});
