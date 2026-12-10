// 起動の読み込みの段を平らにする（2026-12-10）。main.js から静的な import をたどって、読むモジュールすべての
// <link rel="modulepreload"> を作る。これが無いと、ブラウザは 1 つ読み終えてから次の import を知るので、
// 7 段の連なり（main → app → audio → synth → mml …、three.module → three.core）の分だけ往復の待ちが重なる。
// importMap: { 'three': 'URL', 'three/addons/': 'URL/' }（ページから見た相対の URL）
import { readFileSync, existsSync } from 'node:fs';
import { dirname, resolve, relative, sep } from 'node:path';

const IMPORT_RE = /(?:^|[\n;])\s*(?:import|export)\s*(?:[^'"`;]*?\sfrom\s*)?['"]([^'"]+)['"]/g;

export function staticImports(src) {
  const out = []; const s = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"])\/\/[^\n]*/g, '$1');
  for (const m of s.matchAll(IMPORT_RE)) out.push(m[1]);
  return out;
}

// pageDir: index.html のある所、entry: 'main.js'。返り値はページからの相対パス（読む順の近い物から）
export function modulePreloads(pageDir, entry, importMap = {}) {
  const seen = new Map(); const q = [[resolve(pageDir, entry), 0]];
  const map = (spec, from) => {
    if (spec.startsWith('.') || spec.startsWith('/')) return resolve(dirname(from), spec);
    if (importMap[spec]) return resolve(pageDir, importMap[spec]);
    for (const k of Object.keys(importMap)) if (k.endsWith('/') && spec.startsWith(k)) return resolve(pageDir, importMap[k] + spec.slice(k.length));
    return null;
  };
  while (q.length) {
    const [f, d] = q.shift(); if (seen.has(f) || !existsSync(f)) continue; seen.set(f, d);
    for (const spec of staticImports(readFileSync(f, 'utf8'))) { const t = map(spec, f); if (t) q.push([t, d + 1]); }
  }
  return [...seen.keys()].map((f) => relative(pageDir, f).split(sep).join('/'));
}

export function injectPreloads(html, hrefs) {
  const links = hrefs.map((h) => `<link rel="modulepreload" href="${h}">`).join('\n');
  // import map より後・最初のスクリプトより前（import map より先にモジュールを読み始めると import map が無視される）
  const at = html.indexOf('<script src=');
  return at < 0 ? html.replace('</head>', links + '\n</head>') : html.slice(0, at) + links + '\n' + html.slice(at);
}
