// ボス戦の経過を見る診断: 道中から通して到達した時の装備と、10 秒ごとのボス体力
// 使い方: node tests/bossdiag.mjs 3 normal 11
import { Game } from '../shared/game.js';
import { BOSS } from '../shared/bosses.js';
import { makeSkillBot } from './skillbot.mjs';
const [st = 3, diff = 'normal', seed = 11] = process.argv.slice(2);
const g = new Game({ stage: +st, difficulty: diff, lives: 99, mode: 'practice', seed: +seed });
const bot = makeSkillBot(); let n = 0, b0 = -1; const line = [];
while (!g.bossDone && n < 3600 * 9) {
  g.tick(bot(g)); n++; g.drainEvents();
  if (g.boss && b0 < 0) { b0 = n; const p = g.power; console.log('到達時の装備', JSON.stringify({ speed: p.speed, missile: p.missile, weapon: p.weapon, options: p.options, shield: p.shield }), 'ミス', g.stats.deaths); }
  if (g.boss && (n - b0) % 600 === 0) { const [c, m] = BOSS[g.boss.type].bossHp(g.boss); line.push(`${(n - b0) / 60}s:${c}/${m}`); }
}
console.log('stage', st, diff, 'boss', Math.round((n - b0) / 60) + 's', 'ミス', g.stats.deaths, '\n', line.join('  '));
