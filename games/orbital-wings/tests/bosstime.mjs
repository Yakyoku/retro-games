// ボス戦の長さを装備別に測る（無敵・避ける自動操縦）。目標は標準装備で 40〜90 秒
// 使い方: node tests/bosstime.mjs
import { Game } from '../shared/game.js';
import { makeSkillBot } from './skillbot.mjs';
export const LOADOUTS = {
  light:  { speed: 2, missile: true, weapon: 'normal', options: 1, shield: 0 },   // ミス直後に近い
  mid:    { speed: 2, missile: true, weapon: 'laser', options: 2, shield: 0 },    // 標準
  full:   { speed: 3, missile: true, weapon: 'laser', options: 4, shield: 5 },
};
export function bossTime(stage, loadout, difficulty = 'normal', maxSec = 400) {
  const g = new Game({ stage, invincible: true, difficulty, mode: 'practice', seed: 5 });
  g.debugSkipToBoss(); const bot = makeSkillBot(); let n = 0, start = -1;
  while (!g.bossDone && n < 60 * (maxSec + 30)) {
    if (g.player.alive && g.player.enter === 0 && g.power.speed !== loadout.speed) { Object.assign(g.power, loadout, { sel: -1 }); g.ensureHistory(); }
    if (g.boss && start < 0 && g.state === 'boss') start = n;
    g.tick(bot(g)); g.drainEvents(); n++;
  }
  return g.bossDone ? Math.round((n - Math.max(0, start)) / 60) : null;
}
if (import.meta.url === `file://${process.argv[1]}`) {
  for (let st = 1; st <= 7; st++) console.log('boss', st, Object.keys(LOADOUTS).map((k) => k + ' ' + (bossTime(st, LOADOUTS[k]) ?? '未') + 's').join('  '));
}
