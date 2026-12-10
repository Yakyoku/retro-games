// Skyward Ruins の公開物を dist/ に作る（ルートの tools/build-game.js から呼ばれる）。
// Netlify のビルド環境では Unity は動かない（ライセンスとエディタが無い）。そのため:
//  - webgl/ に「クラウドの Unity でビルドに成功した WebGL 成果物」があれば、それを配信する（Brotli 用の _headers 付き）
//  - 無ければ、制作状況ページ（トップページの制作注記・素材の確認画像・音の試聴・検証結果）を配信する
// three は使わない（Unity 作品のため）。
import { cpSync, rmSync, mkdirSync, existsSync, readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(here, 'dist');
rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });

const unityBuild = join(here, 'webgl');
const hasUnity = existsSync(join(unityBuild, 'index.html')) && existsSync(join(unityBuild, 'Build'));

// Unity WebGL（Brotli 圧縮）を正しく配信するためのヘッダー。データ取得に HTML を返さないよう、Build/ 配下はリダイレクトしない
const headers = `/Build/*.wasm.br
  Content-Type: application/wasm
  Content-Encoding: br
/Build/*.js.br
  Content-Type: application/javascript
  Content-Encoding: br
/Build/*.data.br
  Content-Type: application/octet-stream
  Content-Encoding: br
/Build/*.symbols.json.br
  Content-Type: application/json
  Content-Encoding: br
/Build/*
  Cache-Control: public, max-age=31536000, immutable
/index.html
  Cache-Control: no-cache
/
  Cache-Control: no-cache
/status/*
  Cache-Control: no-cache
`;

if (hasUnity) {
  // 関数名の別ファイル（*.symbols.json*、調査用）は公開しない。CI は成果物 skyward-ruins-webgl-symbols として別に残す
  cpSync(unityBuild, dist, { recursive: true, filter: src => !/\.symbols\.json(\.br|\.gz)?$/.test(src) });
  console.log('[skyward-ruins] Unity WebGL 成果物を配信します: webgl/');
}

// 制作状況ページ（Unity 版があっても /status/ に置く。無ければトップに置く）
const statusDir = hasUnity ? join(dist, 'status') : dist;
mkdirSync(statusDir, { recursive: true });
cpSync(join(here, 'web', 'status.html'), join(statusDir, 'index.html'));
cpSync(join(here, 'web', 'status.css'), join(statusDir, 'status.css'));
const prev = join(here, 'tools', 'preview');
const outPrev = join(statusDir, 'preview'); mkdirSync(outPrev, { recursive: true });
for (const f of ['sprites-sheet.png', 'models-gallery.png', 'spec-compare.png']) if (existsSync(join(prev, f))) cpSync(join(prev, f), join(outPrev, f));
for (const f of existsSync(join(prev, 'sim')) ? readdirSync(join(prev, 'sim')) : []) if (/^(frame-|areas-overview|scene3d-)/.test(f) || f === 'scene3d-3.png') cpSync(join(prev, 'sim', f), join(outPrev, f));
for (const f of readdirSync(prev)) if (/^scene3d-\d\.png$/.test(f)) cpSync(join(prev, f), join(outPrev, f));
const audioSrc = join(here, 'unity', 'SkywardRuins', 'Assets', 'SkywardRuins', 'Audio');
const outAudio = join(statusDir, 'audio'); mkdirSync(outAudio, { recursive: true });
for (const f of readdirSync(audioSrc)) if (f.endsWith('.wav')) cpSync(join(audioSrc, f), join(outAudio, f));
const audioMeta = JSON.parse(readFileSync(join(here, 'unity', 'SkywardRuins', 'Assets', 'SkywardRuins', 'Data', 'audio.json'), 'utf8'));
writeFileSync(join(statusDir, 'audio.json'), JSON.stringify(audioMeta));
cpSync(join(here, 'web', 'bestiary.json'), join(statusDir, 'bestiary.json'));
const spr = join(here, 'unity', 'SkywardRuins', 'Assets', 'SkywardRuins', 'Art', 'Sprites'), outSpr = join(statusDir, 'sprites'); mkdirSync(outSpr, { recursive: true });
for (const f of readdirSync(spr)) if (f.endsWith('_0.png')) cpSync(join(spr, f), join(outSpr, f));
writeFileSync(join(statusDir, 'build-info.json'), JSON.stringify({
  unityBuild: hasUnity,
  commit: process.env.COMMIT_REF || process.env.GIT_COMMIT || 'local',
  builtAt: new Date().toISOString(),
}, null, 1));
// 進捗ページ（観点別の自己採点）。JSON をページに埋め込み、file:// でも表示できるようにする
const progDir = join(dist, 'progress'); mkdirSync(progDir, { recursive: true });
const progJson = readFileSync(join(here, 'web', 'progress.json'), 'utf8');
JSON.parse(progJson);   // 壊れた JSON を公開しない
writeFileSync(join(progDir, 'index.html'), readFileSync(join(here, 'web', 'progress.html'), 'utf8').replace('/*PROGRESS_JSON*/', progJson.replace(/</g, '\\u003c')));
// Netlify の _headers の * は「その後ろ全部」に一致する書き方で、/Build/*.wasm.br のような拡張子での指定は効かない恐れがある。
// Unity はファイル名をハッシュにする（nameFilesAsHashes）ので、ビルド時に実在するファイルを 1 つずつ正確なパスで書く（上の拡張子の行は予備）
function exactHeaders() {
  if (!hasUnity) return '';
  const types = [[/\.wasm\.br$/, 'application/wasm'], [/\.js\.br$/, 'application/javascript'], [/\.data\.br$/, 'application/octet-stream'], [/\.json\.br$/, 'application/json']];
  let out = '';
  for (const f of readdirSync(join(unityBuild, 'Build'))) {
    if (/\.symbols\.json/.test(f)) continue;   // 公開しない調査用のファイル
    const t = types.find(([re]) => re.test(f));
    if (t) out += `/Build/${f}\n  Content-Type: ${t[1]}\n  Content-Encoding: br\n`;
  }
  return out;
}
writeFileSync(join(dist, '_headers'), exactHeaders() + headers);
console.log(`[skyward-ruins] dist/ を作成（Unity WebGL: ${hasUnity ? 'あり' : 'なし → 制作状況ページをトップに配置'}）`);
