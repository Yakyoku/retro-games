// 使い方: node tools/sfxvoices.mjs（作品フォルダで）。効果音の「声」の取り合いを数える道具
// 曲は FM 0〜5・PCM 0〜1、効果音は FM 6・7・PCM 2・3 に分けてあるので、効果音が曲の声を奪うことは起きない（設計）。
// 起きうるのは効果音どうしの取り合い: 枠（FM 2・PCM 2）が埋まっていると、優先度が同じか低い一番古い音を止めて鳴らし、
// 鳴っている音が全部より高い優先度なら新しい音は鳴らない。各面を無敵の自動操作で流し、実際のイベント列を音源に流して
//   途中で止められた回数（cut）と鳴らなかった回数（drop）を効果音ごとに数える。大事な合図（溜めの段階・弱点・装備・警告など）が 0 なら合格
import { FMSynth } from '../shared/audio/fm-core.js';
import { PATCHES } from '../shared/audio/patches.js';
import { makeSamples } from '../shared/audio/pcm.js';
import { SFX } from '../shared/audio/sfx.js';
import { createGame, step } from '../shared/game-core.js';
import { STAGES } from '../shared/stages.js';
export const IMPORTANT = ['chargeStep3', 'chargeStep4', 'chargeStep5', 'chargeFull', 'burst', 'podGet', 'powerUp', 'speedUp', 'bitGet', 'extend', 'warning', 'warnBeam', 'weakOpen', 'bossRoar', 'bossDown', 'death', 'deathFm'];
export function measure(stages = [0, 1, 2, 3], sec = 150) {
  const SR = 48000, sy = new FMSynth(SR); sy.setPatches(PATCHES); sy.setSamples(makeSamples());
  const cnt = {}, add = (id, k) => { (cnt[id] ||= { play: 0, cut: 0, drop: 0 })[k]++; };
  const idOf = new Map(Object.entries(SFX).map(([id, p]) => [p, id]));
  const orig = sy.playSfx.bind(sy);
  sy.playSfx = (prog) => {
    const before = sy.sfx.slice(); orig(prog); const id = idOf.get(prog); add(id, 'play');
    if (!sy.sfx.some((v) => v.prog === prog && !before.includes(v))) add(id, 'drop');
    for (const v of before) if (!sy.sfx.includes(v)) add(idOf.get(v.prog), 'cut');
  };
  const L = new Float32Array(800), R = new Float32Array(800);
  for (const st of stages) {
    const s = createGame({ stage: st, seed: 1234 + st, invincible: true });
    for (let t = 0; t < sec * 60 && s.mode !== 'clear'; t++) {
      const c = t % 150; // 溜めて撃つ（70 tick 押す）→ 連射、ときどき SEED を切り離す・呼び戻す
      step(s, { x: 0.3 * Math.sin(t / 90), y: Math.sin(t / 70), fire: c < 70, rapid: c >= 80, pod: t % 420 === 0 });
      let n = 0;
      for (const ev of s.events) if (ev.t === 'sfx' && SFX[ev.id]) { if (n++ < 10) sy.playSfx(SFX[ev.id]); if (ev.id === 'death') sy.playSfx(SFX.deathFm); }
      s.events.length = 0; sy.render(L, R, 800);
    }
  }
  return cnt;
}
if (import.meta.url === `file://${process.argv[1]}`) {
  const cnt = measure();
  console.log('効果音        鳴らした / 途中で止められた / 鳴らなかった');
  for (const [id, c] of Object.entries(cnt).sort((a, b) => b[1].cut + b[1].drop - a[1].cut - a[1].drop))
    console.log(`  ${id.padEnd(12)} ${String(c.play).padStart(5)} / ${String(c.cut).padStart(4)} / ${String(c.drop).padStart(4)}${IMPORTANT.includes(id) && (c.cut || c.drop) ? '  ← 大事な合図' : ''}`);
}
