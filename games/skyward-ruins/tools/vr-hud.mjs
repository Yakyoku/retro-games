// VR の UI キャンバス（ProjectBuilder：幅 1000×高さ 760・倍率 0.0016・位置 (0, 1.45, 1.7)・-8° 傾け）のうち、
// 卓上盤面（View3D：TableScale・TableFrontY・TableFrontZ・TableTiltDeg）の陰になる部分を、座った目の高さ 1.15m から計算する。
// World Space の UI は奥行き判定で描かれるので、陰になる部分がある限り UI は「常に手前」の素材（UIF.OnTop）が必要。
// 使い方: node tools/vr-hud.mjs
import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url';
const here = path.dirname(fileURLToPath(import.meta.url)); const A = path.join(here, '../unity/SkywardRuins/Assets/SkywardRuins');
const v3d = fs.readFileSync(path.join(A, 'Runtime/Game/View3D.cs'), 'utf8'), kit = fs.readFileSync(path.join(A, 'Runtime/UI/UIKit.cs'), 'utf8');
const num = n => +v3d.match(new RegExp(n + '\\s*=\\s*([\\d.]+)f'))[1];
const k = num('TableScale'), y0 = num('TableFrontY'), z0 = num('TableFrontZ'), tilt = num('TableTiltDeg') * Math.PI / 180;
const eye = [0, 1.15, 0], W = 224, H = 288;
// 盤面の板（手前の端から奥へ tilt だけ起こした長方形）
const corner = (lx, ly) => [lx * k, y0 + ly * k * Math.sin(tilt), z0 + ly * k * Math.cos(tilt)];
const o = corner(-W / 2, 0), u = corner(W / 2, 0).map((x, i) => x - o[i]), v = corner(-W / 2, H).map((x, i) => x - o[i]);
const sub = (a, b) => a.map((x, i) => x - b[i]), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const n = cross(u, v);
function hidden(p) {   // 目から p への線が、p より手前で盤面の板を通るか
  const d = sub(p, eye), den = dot(n, d); if (Math.abs(den) < 1e-9) return false;
  const t = dot(n, sub(o, eye)) / den; if (t <= 0 || t >= 1) return false;
  const q = sub(eye.map((x, i) => x + d[i] * t), o);
  const a = dot(q, u) / dot(u, u), b = dot(q, v) / dot(v, v); return a >= 0 && a <= 1 && b >= 0 && b <= 1;
}
const cw = 1000 * 0.0016, ch = 760 * 0.0016, c = [0, 1.45, 1.7], rx = -8 * Math.PI / 180;
let hid = 0, all = 0; const rows = [];
for (let j = 0; j <= 20; j++) { let rowHid = 0; for (let i = 0; i <= 20; i++) {
  const lx = (i / 20 - 0.5) * cw, ly = (j / 20 - 0.5) * ch;
  const p = [c[0] + lx, c[1] + ly * Math.cos(rx), c[2] - ly * Math.sin(rx)];
  all++; if (hidden(p)) { hid++; rowHid++; } } rows.push(rowHid / 21); }
const firstVisibleRow = rows.findIndex(r => r === 0);
const onTop = /unity_GUIZTestMode",\s*\(int\)UnityEngine\.Rendering\.CompareFunction\.Always/.test(kit) && /UIF\.ApplyOnTop\(worldLayer\)/.test(kit);
console.log(`盤面の奥の端: 高さ ${corner(0, H)[1].toFixed(2)}m・奥行き ${corner(0, H)[2].toFixed(2)}m`);
console.log(`UI キャンバスのうち盤面の陰になる割合 ${(100 * hid / all).toFixed(0)}%（下から ${(100 * firstVisibleRow / 20).toFixed(0)}% の高さまで）`);
console.log(onTop ? 'OK  UI は常に手前に描く設定（UIF.OnTop）なので隠れない' : 'NG  UI が盤面に隠れる（UIF.OnTop が無い）');
process.exit(hid > 0 && !onTop ? 1 : 0);
