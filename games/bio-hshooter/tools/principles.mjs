// 動き 28 番（2026-12-10）: アニメの原則をコマで記録する。node tools/principles.mjs（作品フォルダで、約 1 秒）。FRAMES=1 で各場面のコマの表も出す
// 場面ごとに models.js の anim を 60fps で回し、体の大きさ（x·y·z＝体積）と高さの変化を記録して、
//   体積の保存（つぶれと伸び）: 体積が 1 から何 % ずれるか（±3% 以内を合格）
//   予備動作: 跳ぶ前に縦が縮む（しゃがむ）か、行き過ぎ（追従）: 着地のつぶれのあとで 1 を越えて戻るか
// を出す。被弾のつぶれ・柔らかい体の揺れは world.js が使う式（hitSquash / jiggle）を直接調べる
import { buildEnemy, buildPod, hitSquash, jiggle } from '../shared/render/models.js';
const FR = !!process.env.FRAMES, fps = 60, dt = 1 / fps, rows = [];
const vol = (s) => s.x * s.y * s.z;
function scene(name, frames, step, get) { const rec = []; for (let f = 0; f < frames; f++) { step(f); const s = get(); rec.push({ f, x: s.x, y: s.y, z: s.z, v: vol(s) }); }
  const dev = Math.max(...rec.map((r) => Math.abs(r.v - 1))), ys = rec.map((r) => r.y);
  rows.push({ name, frames, volDevPct: +(dev * 100).toFixed(2), minY: +Math.min(...ys).toFixed(3), maxY: +Math.max(...ys).toFixed(3) });
  if (FR) { console.log(`--- ${name}`); for (const r of rec.filter((_, i) => i % 3 === 0)) console.log(String(r.f).padStart(3), r.x.toFixed(3), r.y.toFixed(3), r.z.toFixed(3), '体積', r.v.toFixed(3)); }
  return rec; }
// 1) スティルター: しゃがむ（12 tick）→ 跳ぶ（空中 30 tick）→ 着地のつぶれ（12 tick）→ 落ち着く
{ const m = buildEnemy({ type: 'stilter', r: 0.9, t: 0, id: 1, x: 10, y: 5, vx: 0, vy: 0 });
  const e = { type: 'stilter', t: 0, id: 1, x: 10, y: 5, wv: 0, air: false, crouch: 0, land: 0, landV: 9, flip: false };
  const rec = scene('スティルター しゃがむ→跳ぶ→着地', 110, (f) => {
    e.crouch = f >= 10 && f < 22 ? 22 - f : 0; e.air = f >= 22 && f < 52; e.land = f >= 52 && f < 64 ? 64 - f : 0;
    m.anim(e, f * dt, 1, dt, { x: 10, y: 5, scroll: 0, floor: () => 5 - 0.88, ceil: () => 30 }); }, () => m.body.scale);
  const pre = Math.min(...rec.filter((r) => r.f >= 10 && r.f < 22).map((r) => r.y)), after = Math.max(...rec.filter((r) => r.f >= 64).map((r) => r.y));
  rows.at(-1).anticipation = +(1 - pre).toFixed(3); rows.at(-1).overshoot = +(after - 1).toFixed(3); }
// 2) SEED: 装着の弾み（state が front に変わった瞬間から）
{ const m = buildPod(); const pod = { x: 0, y: 0, state: 'free', level: 0, color: 'P', vx: 0, vy: 0 };
  const sway = m.obj.children.find((c) => c.isGroup) || m.obj; let sw = null; m.obj.traverse((o) => { if (!sw && o !== m.obj && o.scale && o.children.length > 3) sw = o; });
  scene('SEED 装着の弾み', 60, (f) => { pod.state = f < 5 ? 'free' : 'front'; m.anim(pod, f * dt, 1, dt, {}); }, () => (sw || sway).scale); }
// 3) ハッチャー: 産む前にふくらみ、産んだ瞬間に縮む
{ const m = buildEnemy({ type: 'hatcher', r: 1.1, t: 0, id: 2, x: 10, y: 5, vx: 0, vy: 0 }); const e = { type: 'hatcher', t: 0, id: 2, cd: 30, flip: false };
  scene('ハッチャー 産む', 80, (f) => { e.cd = f < 30 ? 30 - f : 75 - (f - 30); m.anim(e, f * dt, 1, dt, {}); }, () => m.body.scale); }
// 4) 被弾のつぶれ・柔らかい体の揺れ（world.js の式）
for (const [name, fn, xs] of [['被弾のつぶれ（雑魚 k=0.16）', (q) => hitSquash(0.16, q), [0, 0.25, 0.5, 0.75, 1]], ['柔らかい体の揺れ', jiggle, [-0.6, -0.3, 0, 0.3, 0.6]]]) {
  const dev = Math.max(...xs.map((q) => { const [x, y, z] = fn(q); return Math.abs(x * y * z - 1); }));
  rows.push({ name, frames: xs.length, volDevPct: +(dev * 100).toFixed(2) }); }
console.log('場面'.padEnd(26), '体積のずれ%', '縦の最小', '縦の最大', '予備動作', '行き過ぎ');
for (const r of rows) console.log(r.name.padEnd(24), String(r.volDevPct).padStart(8), String(r.minY ?? '').padStart(8), String(r.maxY ?? '').padStart(8), String(r.anticipation ?? '').padStart(8), String(r.overshoot ?? '').padStart(8));
const bad = rows.filter((r) => r.volDevPct > 3);
console.log(`体積のずれ 3% を超える場面: ${bad.length ? bad.map((r) => r.name).join(', ') : 'なし'}`);
if (process.env.JSON) console.log(JSON.stringify(rows));
