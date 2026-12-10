// 動き 16 番（自走 181）: カメラの揺れの量を測る。4 面を無敵で通し（ボス戦も 10 秒ごとに体力を削って撃破まで）、60fps で camStep を回し、
// 揺れている時間の割合（ずれ>0.05u）・一番長い揺れ・ずれの最大と 99% 値・カメラの最大の速さを出す。使い方: 作品フォルダで node tools/camstat.mjs
import { createGame, step, FIELD_W, FIELD_H } from '../shared/game-core.js';
import { STAGES } from '../shared/stages.js';
import { createCam, camStep } from '../shared/camera.js';
const out = [];
for (let i = 0; i < STAGES.length; i++) {
  const s = createGame({ stage: i, seed: 1, invincible: true }); s.lives = 99; const c = createCam(); let g = 0, prev = null;
  let n = 0, shakeT = 0, maxOff = 0, maxV = 0, longest = 0, run = 0, bossT = 0, sumOff = 0; const offs = [];
  while (g++ < 60 * 200 && s.mode !== 'clear' && !(s.boss && s.boss.dead) ) { const ty = 9 + 6 * Math.sin(g / 140), p = s.player;
    if (s.boss && g % 600 === 0) s.boss.hp = Math.max(0.5, s.boss.hp - s.boss.maxHp * 0.15);
    step(s, { x: p.x < 6 ? 1 : p.x > 8 ? -1 : 0, y: p.y < ty - 0.5 ? 1 : p.y > ty + 0.5 ? -1 : 0, fire: g % 8 < 4, rapid: true }); s.events.length = 0;
    const v = camStep(c, p.alive ? p.y : FIELD_H / 2, s.shake, 1 / 60); n++;
    const off = Math.hypot(v.x - FIELD_W / 2, v.y - c.y); offs.push(off); sumOff += off; maxOff = Math.max(maxOff, off);
    if (off > 0.05) { shakeT++; run++; longest = Math.max(longest, run); } else run = 0;
    if (prev) maxV = Math.max(maxV, Math.hypot(v.x - prev.x, v.y - prev.y) * 60); prev = v; if (s.boss) bossT++; }
  offs.sort((a, b) => a - b);
  out.push({ stage: i + 1, sec: +(n / 60).toFixed(0), shakePct: +(100 * shakeT / n).toFixed(1), longestShakeSec: +(longest / 60).toFixed(2), maxOffU: +maxOff.toFixed(3), p99OffU: +offs[Math.floor(offs.length * 0.99)].toFixed(3), maxCamSpeedUps: +maxV.toFixed(1), bossSec: +(bossT / 60).toFixed(0) });
}
console.log(JSON.stringify(out, null, 0));
