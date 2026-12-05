// 初心者モデル（2）で難易度ごとのクリア数・ミス数を測る。使い方: HOLD=9 EDGE=25 node tests/difficulty-beginner.mjs normal
import { runStage } from './skillbot.mjs';
import { DIFFICULTY } from '../shared/config.js';
const diff = process.argv[2], tag = process.argv[3] || ''; if (tag === 'new') Object.assign(DIFFICULTY.arcade, { bulletSpeed: 1.3, fireInterval: 0.75 });
const seeds = [11, 18, 25, 32, 39, 46]; let clr = 0, tot = 0, deaths = 0; const per = [];
for (let st = 1; st <= 7; st++) { let d = 0; for (const s of seeds) { const r = runStage(st, diff, s, 9); clr += r.done; tot++; deaths += r.deaths; d += r.deaths; } per.push(st + ':' + d); }
console.log(diff, tag, 'clear', clr + '/' + tot, 'deaths', deaths, per.join(' '));
