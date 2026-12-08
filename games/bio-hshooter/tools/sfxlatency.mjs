// 自走 125: 効果音ごとに playSfx から最初の音（|振幅| ≥ 1e-4）までの時間（ms）。node tools/sfxlatency.mjs
const B = new URL('../shared/audio/', import.meta.url).href;
const { FMSynth } = await import(B + 'fm-core.js'); const { PATCHES } = await import(B + 'patches.js'); const { makeSamples } = await import(B + 'pcm.js'); const { SFX } = await import(B + 'sfx.js');
const SR = 48000, samples = makeSamples(SR); const out = [];
for (const id of Object.keys(SFX)) {
  const sy = new FMSynth(SR); sy.setPatches(PATCHES); sy.setSamples(samples); sy.sfxVol = 0.9; sy.musicVol = 0;
  sy.playSfx(SFX[id]); const n = 4800, L = new Float32Array(n), R = new Float32Array(n); sy.render(L, R, n);
  let i = 0; while (i < n && Math.abs(L[i]) < 1e-4) i++; out.push([id, +(i / SR * 1000).toFixed(1)]);
}
out.sort((a, b) => b[1] - a[1]); console.log(out.slice(0, 6).map((x) => x.join(' ')).join(' / '), ' 最小', Math.min(...out.map((x) => x[1])), 'ms  shot', out.find((x) => x[0] === 'shot')[1], 'hit', out.find((x) => x[0] === 'hit')[1]);
